// Command server puts the queues behind a few HTTP calls:
//
//	POST   /queues                                      {"name", "visibilitySeconds", "maxReceives", "deadLetters"}
//	POST   /queues/{queue}/messages                     {"body", "group", "key", "delaySeconds"}
//	GET    /queues/{queue}/messages                     ?max=1 &waitSeconds=0
//	DELETE /queues/{queue}/messages/{receipt}
//	POST   /queues/{queue}/messages/{receipt}/visibility  {"seconds"}
//	GET    /queues/{queue}/counts
//	GET    /health
//
// There is one queue at the start, "default". The messages are in memory: when
// the server ends, they are gone. There is no login, so it listens on this
// computer only.
package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/message-queue/pkg/queue"
)

const (
	maxBody    = 1 << 20 // bytes
	maxReceive = 10      // messages in one answer, as in SQS
)

func main() {
	port := flag.Int("port", 8080, "port to listen on")
	flag.Parse()

	m := queue.NewManager(queue.RealClock{})
	if _, err := m.Create("default", queue.Config{Hide: 30 * time.Second}); err != nil {
		log.Fatal(err)
	}
	addr := fmt.Sprintf("127.0.0.1:%d", *port)
	log.Printf("message-queue listens on http://%s", addr)
	log.Fatal(http.ListenAndServe(addr, routes(m)))
}

type server struct{ m *queue.Manager }

func routes(m *queue.Manager) http.Handler {
	s := server{m}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /queues", answer(http.StatusCreated, s.create))
	mux.HandleFunc("POST /queues/{queue}/messages", answer(http.StatusCreated, s.send))
	mux.HandleFunc("GET /queues/{queue}/messages", answer(http.StatusOK, s.receive))
	mux.HandleFunc("DELETE /queues/{queue}/messages/{receipt}", answer(http.StatusOK, s.delete))
	mux.HandleFunc("POST /queues/{queue}/messages/{receipt}/visibility", answer(http.StatusOK, s.visibility))
	mux.HandleFunc("GET /queues/{queue}/counts", answer(http.StatusOK, s.counts))
	mux.HandleFunc("GET /health", answer(http.StatusOK, s.health))
	return mux
}

// ── Calls ───────────────────────────────────────────────────────────────────

func (s server) create(r *http.Request) (any, error) {
	in := struct {
		Name              string  `json:"name"`
		VisibilitySeconds float64 `json:"visibilitySeconds"`
		MaxReceives       int     `json:"maxReceives"`
		DeadLetters       string  `json:"deadLetters"`
	}{VisibilitySeconds: 30, MaxReceives: 3}
	if err := body(r, &in); err != nil {
		return nil, err
	}
	_, err := s.m.Create(in.Name, queue.Config{
		Hide:        seconds(in.VisibilitySeconds),
		MaxReceives: in.MaxReceives,
		DeadLetters: in.DeadLetters,
	})
	if err != nil {
		return nil, badRequest{err}
	}
	return map[string]string{"name": in.Name}, nil
}

func (s server) send(r *http.Request) (any, error) {
	q, err := s.queue(r)
	if err != nil {
		return nil, err
	}
	var in struct {
		Body         string  `json:"body"`
		Group        string  `json:"group"`
		Key          string  `json:"key"`
		DelaySeconds float64 `json:"delaySeconds"`
	}
	if err := body(r, &in); err != nil {
		return nil, err
	}
	id := q.SendWith(in.Body, queue.Options{
		Group: in.Group,
		Key:   in.Key,
		Delay: seconds(in.DelaySeconds),
	})
	return map[string]string{"id": id}, nil
}

type message struct {
	ID       string `json:"id"`
	Body     string `json:"body"`
	Group    string `json:"group"`
	Receipt  string `json:"receipt"`
	Receives int    `json:"receives"`
}

func (s server) receive(r *http.Request) (any, error) {
	q, err := s.queue(r)
	if err != nil {
		return nil, err
	}
	max, err1 := number(r, "max", 1)
	wait, err2 := number(r, "waitSeconds", 0)
	if err := errors.Join(err1, err2); err != nil {
		return nil, err
	}
	if max < 1 || max > maxReceive {
		return nil, badRequest{fmt.Errorf("max must be 1 to %d", maxReceive)}
	}
	out := []message{}
	for _, m := range queue.ReceiveWait(r.Context(), q, int(max), seconds(wait)) {
		out = append(out, message(m))
	}
	return map[string]any{"messages": out}, nil
}

func (s server) delete(r *http.Request) (any, error) {
	q, err := s.queue(r)
	if err != nil {
		return nil, err
	}
	if !q.Delete(r.PathValue("receipt")) {
		return nil, errTooLate
	}
	return map[string]bool{"deleted": true}, nil
}

func (s server) visibility(r *http.Request) (any, error) {
	q, err := s.queue(r)
	if err != nil {
		return nil, err
	}
	var in struct {
		Seconds float64 `json:"seconds"`
	}
	if err := body(r, &in); err != nil {
		return nil, err
	}
	if !q.ChangeVisibility(r.PathValue("receipt"), seconds(in.Seconds)) {
		return nil, errTooLate
	}
	return in, nil
}

func (s server) counts(r *http.Request) (any, error) {
	q, err := s.queue(r)
	if err != nil {
		return nil, err
	}
	return q.Counts(), nil
}

func (s server) health(*http.Request) (any, error) {
	return map[string]string{"status": "ok"}, nil
}

// ── Questions and answers ───────────────────────────────────────────────────

type badRequest struct{ error }

func (e badRequest) Unwrap() error { return e.error }

var (
	errNoQueue = errors.New("there is no queue with this name")
	errTooLate = errors.New("this receipt is not valid: the message is deleted, or somebody else has it")
)

func (s server) queue(r *http.Request) (*queue.GroupQueue, error) {
	if q := s.m.Queue(r.PathValue("queue")); q != nil {
		return q, nil
	}
	return nil, errNoQueue
}

func body(r *http.Request, into any) error {
	if err := json.NewDecoder(r.Body).Decode(into); err != nil {
		return badRequest{fmt.Errorf("the body is not the JSON I expect: %w", err)}
	}
	return nil
}

func number(r *http.Request, name string, otherwise float64) (float64, error) {
	text := r.FormValue(name)
	if text == "" {
		return otherwise, nil
	}
	n, err := strconv.ParseFloat(text, 64)
	if err != nil {
		return 0, badRequest{fmt.Errorf("%s is not a number", name)}
	}
	return n, nil
}

func seconds(n float64) time.Duration {
	return time.Duration(n * float64(time.Second))
}

// answer sends what a call returns. The header has to be set before the
// status: what comes after WriteHeader is not sent.
func answer(status int, call func(*http.Request) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, maxBody)
		out, err := call(r)
		if err != nil {
			http.Error(w, err.Error(), statusOf(err))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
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
	case err == errNoQueue:
		return http.StatusNotFound
	case err == errTooLate:
		return http.StatusGone
	}
	return http.StatusInternalServerError
}
