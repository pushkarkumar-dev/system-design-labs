// Command server puts the broker (v3) behind a few HTTP calls:
//
//	POST   /topics/{topic}/messages        {"body", "attributes", "key"}
//	POST   /subscriptions                  {"name", "topic", "filter", "limit", "whenFull", "pushTo"}
//	DELETE /subscriptions/{name}
//	GET    /subscriptions/{name}/messages  ?waitSeconds=0    the next message, if there is one
//	POST   /subscriptions/{name}/ack       {"id", "try"}     it is done
//	POST   /subscriptions/{name}/retry     {"id", "try"}     it failed, try again later
//	DELETE /subscriptions/{name}/dead      empties the box with the dead letters
//	GET    /subscriptions/{name}/stats
//	GET    /health
//
// A subscription with "pushTo" gets its messages as POST calls to that address.
// There is no login, so the server listens on this computer only.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"reflect"
	"strconv"
	"sync"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/pubsub/pkg/pubsub"
)

const (
	maxBody = 1 << 20 // bytes
	maxWait = 20      // seconds
)

func main() {
	port := flag.Int("port", 8080, "port to listen on")
	flag.Parse()

	addr := fmt.Sprintf("127.0.0.1:%d", *port)
	log.Printf("pubsub listens on http://%s", addr)
	log.Fatal(http.ListenAndServe(addr, routes(newServer())))
}

type server struct {
	broker *pubsub.InboxBroker
	mu     sync.Mutex
	subs   map[string]*subscription
}

type subscription struct {
	settings
	inbox    *pubsub.Inbox
	stopPush func()
}

// settings are what a subscriber sends.
type settings struct {
	Name     string            `json:"name"`
	Topic    string            `json:"topic"`
	Filter   map[string]string `json:"filter"` // attributes that a message must have
	Limit    int               `json:"limit"`
	WhenFull string            `json:"whenFull"` // "drop" or "block"
	PushTo   string            `json:"pushTo"`
}

func newServer() *server {
	return &server{
		broker: pubsub.NewKeyBroker(pubsub.RealClock{}),
		subs:   map[string]*subscription{},
	}
}

func routes(s *server) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /topics/{topic}/messages", answer(http.StatusCreated, s.publish))
	mux.HandleFunc("POST /subscriptions", answer(http.StatusCreated, s.subscribe))
	mux.HandleFunc("DELETE /subscriptions/{name}", answer(http.StatusOK, s.unsubscribe))
	mux.HandleFunc("GET /subscriptions/{name}/messages", answer(http.StatusOK, s.pull))
	mux.HandleFunc("POST /subscriptions/{name}/ack", answer(http.StatusOK, s.ack))
	mux.HandleFunc("POST /subscriptions/{name}/retry", answer(http.StatusOK, s.retry))
	mux.HandleFunc("DELETE /subscriptions/{name}/dead", answer(http.StatusOK, s.dead))
	mux.HandleFunc("GET /subscriptions/{name}/stats", answer(http.StatusOK, s.stats))
	mux.HandleFunc("GET /health", answer(http.StatusOK, s.health))
	return mux
}

// ── Calls ───────────────────────────────────────────────────────────────────

func (s *server) publish(r *http.Request) (any, error) {
	var m pubsub.Message
	if err := body(r, &m); err != nil {
		return nil, err
	}
	m.Topic = r.PathValue("topic")
	return map[string]string{"id": s.broker.Publish(m)}, nil
}

// subscribe can be called again with the same settings. A subscriber that
// starts again finds what has come in the meantime.
func (s *server) subscribe(r *http.Request) (any, error) {
	in := settings{Limit: 1000, WhenFull: "drop"}
	if err := body(r, &in); err != nil {
		return nil, err
	}
	policies := map[string]pubsub.Policy{"drop": pubsub.Drop, "block": pubsub.Block}
	policy, known := policies[in.WhenFull]
	if in.Name == "" || in.Topic == "" || in.Limit < 1 || !known {
		return nil, badRequest{errors.New(`"name" and "topic" are needed, "limit" is 1 or more, "whenFull" is drop or block`)}
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if old := s.subs[in.Name]; old != nil {
		if reflect.DeepEqual(old.settings, in) {
			return in, nil
		}
		return nil, errOtherSettings
	}
	ctx, stop := context.WithCancel(context.Background())
	sub := &subscription{in, s.broker.Subscribe(in.Topic, pubsub.Options{
		Filter: matching(in.Filter),
		Limit:  in.Limit,
		Full:   policy,
	}), stop}
	if in.PushTo != "" {
		go pubsub.Push(ctx, sub.inbox, pubsub.Webhook(in.PushTo))
	}
	s.subs[in.Name] = sub
	return in, nil
}

func matching(attributes map[string]string) pubsub.Filter {
	return func(m pubsub.Message) bool {
		for name, value := range attributes {
			if m.Attributes[name] != value {
				return false
			}
		}
		return true
	}
}

func (s *server) unsubscribe(r *http.Request) (any, error) {
	sub, err := s.find(r)
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	delete(s.subs, sub.Name)
	s.mu.Unlock()
	sub.inbox.Leave()
	sub.stopPush()
	return sub.inbox.Stats(), nil
}

func (s *server) pull(r *http.Request) (any, error) {
	sub, err := s.find(r)
	if err != nil {
		return nil, err
	}
	if sub.PushTo != "" {
		return nil, errPushed
	}
	wait, err := waitTime(r)
	if err != nil {
		return nil, err
	}
	ctx, stop := context.WithTimeout(r.Context(), wait)
	defer stop()
	messages := []pubsub.Message{}
	if m, ok := sub.inbox.Wait(ctx); ok {
		messages = append(messages, m)
	}
	return map[string]any{"messages": messages}, nil
}

func (s *server) ack(r *http.Request) (any, error) {
	return s.reply(r, (*pubsub.Inbox).Ack)
}

func (s *server) retry(r *http.Request) (any, error) {
	return s.reply(r, (*pubsub.Inbox).Retry)
}

func (s *server) reply(r *http.Request, do func(*pubsub.Inbox, pubsub.Message) bool) (any, error) {
	sub, err := s.find(r)
	if err != nil {
		return nil, err
	}
	var m pubsub.Message
	if err := body(r, &m); err != nil {
		return nil, err
	}
	if !do(sub.inbox, m) {
		return nil, errTooLate
	}
	return map[string]string{"status": "ok"}, nil
}

func (s *server) dead(r *http.Request) (any, error) {
	sub, err := s.find(r)
	if err != nil {
		return nil, err
	}
	return map[string]any{"messages": append([]pubsub.Message{}, sub.inbox.TakeDead()...)}, nil
}

func (s *server) stats(r *http.Request) (any, error) {
	sub, err := s.find(r)
	if err != nil {
		return nil, err
	}
	return sub.inbox.Stats(), nil
}

func (s *server) health(*http.Request) (any, error) {
	return map[string]string{"status": "ok"}, nil
}

// ── Questions and answers ───────────────────────────────────────────────────

type badRequest struct{ error }

func (e badRequest) Unwrap() error { return e.error }

var (
	errNobody        = errors.New("there is no subscription with this name")
	errOtherSettings = errors.New("this subscription exists already, with other settings")
	errPushed        = errors.New("the messages of this subscription are pushed: a pull would take some of them away")
	errTooLate       = errors.New("too late: this message is done, or it was given out again")
)

func (s *server) find(r *http.Request) (*subscription, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if sub := s.subs[r.PathValue("name")]; sub != nil {
		return sub, nil
	}
	return nil, errNobody
}

func body(r *http.Request, into any) error {
	if err := json.NewDecoder(r.Body).Decode(into); err != nil {
		return badRequest{fmt.Errorf("the body is not the JSON I expect: %w", err)}
	}
	return nil
}

func waitTime(r *http.Request) (time.Duration, error) {
	text := r.FormValue("waitSeconds")
	if text == "" {
		return 0, nil
	}
	seconds, err := strconv.ParseFloat(text, 64)
	if err != nil || seconds < 0 || seconds > maxWait {
		return 0, badRequest{fmt.Errorf("waitSeconds is a number from 0 to %d", maxWait)}
	}
	return time.Duration(seconds * float64(time.Second)), nil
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
	case err == errNobody:
		return http.StatusNotFound
	case err == errOtherSettings, err == errPushed:
		return http.StatusConflict
	case err == errTooLate:
		return http.StatusGone
	}
	return http.StatusInternalServerError
}
