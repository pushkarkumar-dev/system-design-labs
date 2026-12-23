// Command server puts the broker behind a few HTTP calls:
//
//	POST /produce                       {"topic", "partition", "message"}
//	GET  /consume                       ?topic= &partition= &offset= &limit=
//	POST /groups/{group}/join           {"clientId"}
//	POST /groups/{group}/heartbeat      ?memberId=
//	GET  /groups/{group}/assignment     ?memberId=
//	POST /groups/{group}/commit         {"memberId", "topic", "partition", "offset"}
//	GET  /groups/{group}/offset         ?topic= &partition=
//	GET  /health
//
// There is no login, so it listens on this computer only.
package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"

	"dev.pushkar/kafka-lite/pkg/broker"
)

const (
	maxBody  = 2 << 20 // bytes
	maxLimit = 1000    // messages in one answer
)

func main() {
	cfg := broker.DefaultConfig()
	port := flag.Int("port", 8080, "port to listen on")
	data := flag.String("data", filepath.Join(os.TempDir(), "kafka-lite"), "folder for the logs")
	flag.Int64Var(&cfg.FlushEvery, "flush-every", cfg.FlushEvery, "messages that may wait for one flush")
	flag.Int64Var(&cfg.SegmentBytes, "segment-bytes", cfg.SegmentBytes, "size of one file")
	flag.DurationVar(&cfg.MemberTimeout, "member-timeout", cfg.MemberTimeout, "a member that is silent for longer is out")
	flag.Parse()
	if cfg.FlushEvery < 1 || cfg.SegmentBytes < 1 {
		log.Fatal("-flush-every and -segment-bytes must be 1 or more")
	}

	b, err := broker.OpenBroker(*data, cfg)
	if err != nil {
		log.Fatal(err)
	}
	addr := fmt.Sprintf("127.0.0.1:%d", *port)
	log.Printf("kafka-lite listens on http://%s and keeps its logs in %s", addr, *data)
	log.Fatal(http.ListenAndServe(addr, routes(b)))
}

type server struct{ b *broker.Broker }

func routes(b *broker.Broker) http.Handler {
	s := server{b}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /produce", answer(http.StatusCreated, s.produce))
	mux.HandleFunc("GET /consume", answer(http.StatusOK, s.consume))
	mux.HandleFunc("POST /groups/{group}/join", answer(http.StatusCreated, s.join))
	mux.HandleFunc("POST /groups/{group}/heartbeat", answer(http.StatusOK, s.heartbeat))
	mux.HandleFunc("GET /groups/{group}/assignment", answer(http.StatusOK, s.assignment))
	mux.HandleFunc("POST /groups/{group}/commit", answer(http.StatusOK, s.commit))
	mux.HandleFunc("GET /groups/{group}/offset", answer(http.StatusOK, s.offset))
	mux.HandleFunc("GET /health", answer(http.StatusOK, s.health))
	return mux
}

// ── Calls ───────────────────────────────────────────────────────────────────

type produced struct {
	Topic     string `json:"topic"`
	Partition int    `json:"partition"`
	Offset    int64  `json:"offset"`
}

func (s server) produce(r *http.Request) (any, error) {
	var in struct {
		Topic     string `json:"topic"`
		Partition int    `json:"partition"`
		Message   string `json:"message"`
	}
	if err := body(r, &in); err != nil {
		return nil, err
	}
	offset, err := s.b.Produce(in.Topic, in.Partition, []byte(in.Message))
	return produced{in.Topic, in.Partition, offset}, err
}

type message struct {
	Offset  int64  `json:"offset"`
	Payload string `json:"payload"`
}

func (s server) consume(r *http.Request) (any, error) {
	partition, err1 := number(r, "partition", 0)
	offset, err2 := number(r, "offset", 0)
	limit, err3 := number(r, "limit", 100)
	if err := errors.Join(err1, err2, err3); err != nil {
		return nil, err
	}
	msgs, err := s.b.Consume(r.FormValue("topic"), int(partition), offset, int(min(limit, maxLimit)))
	out := make([]message, 0, len(msgs))
	for _, m := range msgs {
		out = append(out, message{m.Offset, string(m.Payload)})
	}
	return map[string]any{"messages": out}, err
}

func (s server) join(r *http.Request) (any, error) {
	in := struct {
		ClientID string `json:"clientId"`
	}{"reader"}
	if err := body(r, &in); err != nil {
		return nil, err
	}
	id, err := s.b.JoinGroup(r.PathValue("group"), in.ClientID)
	return map[string]string{"groupId": r.PathValue("group"), "memberId": id}, err
}

func (s server) heartbeat(r *http.Request) (any, error) {
	err := s.b.Heartbeat(r.PathValue("group"), r.FormValue("memberId"))
	return map[string]string{"status": "ok"}, err
}

func (s server) assignment(r *http.Request) (any, error) {
	partitions, err := s.b.Assignment(r.PathValue("group"), r.FormValue("memberId"))
	return map[string][]int{"partitions": partitions}, err
}

func (s server) commit(r *http.Request) (any, error) {
	var in struct {
		MemberID string `json:"memberId"`
		broker.Place
	}
	if err := body(r, &in); err != nil {
		return nil, err
	}
	in.Group = r.PathValue("group")
	return in.Place, s.b.CommitOffset(in.MemberID, in.Place)
}

func (s server) offset(r *http.Request) (any, error) {
	partition, err := number(r, "partition", 0)
	if err != nil {
		return nil, err
	}
	place := broker.Place{Group: r.PathValue("group"), Topic: r.FormValue("topic"), Partition: int(partition)}
	place.Offset, err = s.b.FetchOffset(place.Group, place.Topic, place.Partition)
	return place, err
}

func (s server) health(*http.Request) (any, error) {
	return map[string]string{"status": "ok"}, nil
}

// ── Questions and answers ───────────────────────────────────────────────────

type badRequest struct{ error }

func (e badRequest) Unwrap() error { return e.error }

func body(r *http.Request, into any) error {
	if err := json.NewDecoder(r.Body).Decode(into); err != nil {
		return badRequest{fmt.Errorf("the body is not the JSON I expect: %w", err)}
	}
	return nil
}

func number(r *http.Request, name string, otherwise int64) (int64, error) {
	text := r.FormValue(name)
	if text == "" {
		return otherwise, nil
	}
	n, err := strconv.ParseInt(text, 10, 64)
	if err != nil {
		return 0, badRequest{fmt.Errorf("%s is not a number", name)}
	}
	return n, nil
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
	case errors.As(err, &tooBig), errors.Is(err, broker.ErrTooBig):
		return http.StatusRequestEntityTooLarge
	case errors.As(err, &badRequest{}), errors.Is(err, broker.ErrTopic), errors.Is(err, broker.ErrPartition):
		return http.StatusBadRequest
	case errors.Is(err, broker.ErrOffset):
		return http.StatusRequestedRangeNotSatisfiable
	case errors.Is(err, broker.ErrNotMember), errors.Is(err, broker.ErrNotOwner):
		return http.StatusConflict
	}
	return http.StatusInternalServerError
}
