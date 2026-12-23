package shops

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// ServeHTTP puts a shop on the network:
//
//	POST /do      {"id":"order-1","price":40}   200 {"receipt":"card-1"}, or 409
//	POST /undo    {"receipt":"card-1"}          200
//	POST /cancel                                200
//	POST /trouble {"do":["lost answer"]}        200
//
// The key of a call is in the header Idempotency-Key.
func (s *Shop) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Order
		Receipt string    `json:"receipt"`
		OnDo    []Trouble `json:"do"`
		OnUndo  []Trouble `json:"undo"`
	}
	if r.Method != http.MethodPost || json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&body) != nil {
		http.Error(w, "send a POST with JSON", http.StatusBadRequest)
		return
	}
	key := r.Header.Get("Idempotency-Key")
	var receipt string
	var err error
	switch r.URL.Path {
	case "/do":
		receipt, err = s.Do(r.Context(), body.Order, key)
	case "/undo":
		err = s.Undo(r.Context(), body.Receipt)
	case "/cancel":
		err = s.Cancel(r.Context(), key)
	case "/trouble":
		s.OnDo(body.OnDo...)
		s.OnUndo(body.OnUndo...)
	default:
		http.NotFound(w, r)
		return
	}
	if errors.Is(err, ErrNoAnswer) {
		panic(http.ErrAbortHandler) // hangs up without a word
	}
	if err != nil {
		http.Error(w, err.Error(), http.StatusConflict)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"receipt": receipt})
}

// Remote is a shop at the other end of a network.
type Remote struct {
	name   string
	url    string
	client *http.Client
}

// NewRemote waits at most this long for one answer.
func NewRemote(name, url string, wait time.Duration) *Remote {
	// When Go sees an Idempotency-Key, it tries again by itself if an old
	// connection breaks. New connections turn that off, so that every try is one
	// that you can see.
	return &Remote{name, url, &http.Client{Timeout: wait, Transport: &http.Transport{DisableKeepAlives: true}}}
}

func (r *Remote) Name() string { return r.name }

func (r *Remote) Do(ctx context.Context, order Order, key string) (receipt string, err error) {
	return r.post(ctx, "/do", key, order)
}

func (r *Remote) Undo(ctx context.Context, receipt string) error {
	_, err := r.post(ctx, "/undo", "", map[string]string{"receipt": receipt})
	return err
}

func (r *Remote) Cancel(ctx context.Context, key string) error {
	_, err := r.post(ctx, "/cancel", key, struct{}{})
	return err
}

// post makes one of three things out of everything that can happen: a clear yes,
// a clear no, or no answer.
func (r *Remote) post(ctx context.Context, path, key string, body any) (receipt string, err error) {
	data, err := json.Marshal(body)
	if err != nil {
		return "", err
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, r.url+path, bytes.NewReader(data))
	if err != nil {
		return "", err
	}
	if key != "" {
		request.Header.Set("Idempotency-Key", key)
	}
	response, err := r.client.Do(request)
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrNoAnswer, err)
	}
	defer response.Body.Close()
	if response.StatusCode == http.StatusConflict {
		why, _ := io.ReadAll(response.Body)
		return "", no(strings.TrimSpace(string(why)))
	}
	var answer struct{ Receipt string }
	if response.StatusCode != http.StatusOK || json.NewDecoder(response.Body).Decode(&answer) != nil {
		return "", fmt.Errorf("%w: %s", ErrNoAnswer, response.Status)
	}
	return answer.Receipt, nil
}

// no is an ErrNo in the words of the shop.
type no string

func (n no) Error() string        { return string(n) }
func (n no) Is(target error) bool { return target == ErrNo }
