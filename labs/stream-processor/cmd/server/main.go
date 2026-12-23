// Command server adds up events that come in over HTTP, with v2:
//
//	PUT  /streams/{name}          {"sizeSeconds", "stepSeconds", "lagSeconds"}
//	POST /streams/{name}/events   {"events": [{"time", "key", "value"}]}
//	GET  /streams/{name}/results
//	GET  /health
//
// PUT makes a stream, or starts it again with nothing in it. POST answers with
// the windows that have ended, and with the events that came too late. The sums
// are in memory. There is no login, so the server listens on this computer only.
package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"sync"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/stream-processor/pkg/stream"
)

const (
	maxBody    = 1 << 20   // bytes
	maxWindows = 1000      // windows that one event may count in
	maxSeconds = 86400 * 7 // a week
)

func main() {
	port := flag.Int("port", 8080, "port to listen on")
	flag.Parse()

	addr := fmt.Sprintf("127.0.0.1:%d", *port)
	log.Printf("stream-processor listens on http://%s", addr)
	log.Fatal(http.ListenAndServe(addr, routes()))
}

type server struct {
	mu      sync.Mutex // one event after the other
	streams map[string]*running
}

type running struct {
	windows *stream.Windows
	ended   []stream.Result
}

func routes() http.Handler {
	s := &server{streams: map[string]*running{}}
	mux := http.NewServeMux()
	mux.HandleFunc("PUT /streams/{name}", s.answer(s.start))
	mux.HandleFunc("POST /streams/{name}/events", s.answer(s.add))
	mux.HandleFunc("GET /streams/{name}/results", s.answer(s.results))
	mux.HandleFunc("GET /health", s.answer(s.health))
	return mux
}

// ── Calls ───────────────────────────────────────────────────────────────────

func (s *server) start(r *http.Request) (any, error) {
	in := struct {
		SizeSeconds int64 `json:"sizeSeconds"`
		StepSeconds int64 `json:"stepSeconds"`
		LagSeconds  int64 `json:"lagSeconds"`
	}{60, 0, 5}
	if err := body(r, &in); err != nil {
		return nil, err
	}
	if in.StepSeconds == 0 {
		in.StepSeconds = in.SizeSeconds
	}
	if max(in.SizeSeconds, in.StepSeconds, in.LagSeconds) > maxSeconds {
		return nil, badRequest{errors.New("a week is the limit for all three")}
	}
	settings := stream.Settings{
		Size: time.Duration(in.SizeSeconds) * time.Second,
		Step: time.Duration(in.StepSeconds) * time.Second,
		Lag:  time.Duration(in.LagSeconds) * time.Second,
	}
	if err := settings.Check(); err != nil {
		return nil, badRequest{err}
	}
	if in.SizeSeconds/in.StepSeconds > maxWindows {
		return nil, badRequest{errors.New("the step is too short: an event would count in more than 1000 windows")}
	}
	s.streams[r.PathValue("name")] = &running{windows: stream.NewWindows(settings)}
	return in, nil
}

type added struct {
	Ended     []stream.Result `json:"ended"`
	Late      []stream.Event  `json:"late"`
	Watermark time.Time       `json:"watermark"`
}

func (s *server) add(r *http.Request) (any, error) {
	run, err := s.find(r)
	if err != nil {
		return nil, err
	}
	var in struct {
		Events []stream.Event `json:"events"`
	}
	if err := body(r, &in); err != nil {
		return nil, err
	}
	out := added{Ended: []stream.Result{}, Late: []stream.Event{}}
	for _, e := range in.Events {
		ended, late := run.windows.Add(e)
		out.Ended = append(out.Ended, ended...)
		if late {
			out.Late = append(out.Late, e)
		}
	}
	run.ended = append(run.ended, out.Ended...)
	out.Watermark = run.windows.Watermark()
	return out, nil
}

func (s *server) results(r *http.Request) (any, error) {
	run, err := s.find(r)
	if err != nil {
		return nil, err
	}
	return map[string]any{"results": append([]stream.Result{}, run.ended...)}, nil
}

func (s *server) health(*http.Request) (any, error) {
	return map[string]string{"status": "ok"}, nil
}

// ── Questions and answers ───────────────────────────────────────────────────

type badRequest struct{ error }

func (e badRequest) Unwrap() error { return e.error }

var errNoStream = errors.New("there is no stream with this name: make it with PUT")

func (s *server) find(r *http.Request) (*running, error) {
	if run := s.streams[r.PathValue("name")]; run != nil {
		return run, nil
	}
	return nil, errNoStream
}

func body(r *http.Request, into any) error {
	if err := json.NewDecoder(r.Body).Decode(into); err != nil {
		return badRequest{fmt.Errorf("the body is not the JSON I expect: %w", err)}
	}
	return nil
}

// answer sends what a call returns. The header has to be set before the
// status: what comes after WriteHeader is not sent.
func (s *server) answer(call func(*http.Request) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, maxBody)
		s.mu.Lock()
		out, err := call(r)
		s.mu.Unlock()
		if err != nil {
			http.Error(w, err.Error(), statusOf(err))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		if err := json.NewEncoder(w).Encode(out); err != nil {
			log.Print(err)
		}
	}
}

func statusOf(err error) int {
	var tooBig *http.MaxBytesError
	switch {
	case errors.As(err, &tooBig):
		return http.StatusRequestEntityTooLarge
	case errors.As(err, &badRequest{}):
		return http.StatusBadRequest
	case err == errNoStream:
		return http.StatusNotFound
	}
	return http.StatusInternalServerError
}
