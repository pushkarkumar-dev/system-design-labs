package obs

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"net/http"
	"slices"
	"strings"
	"sync"
)

// Tracing is v3: the bars of v1 and the lines of v2, with an ID on them.
//
// The first service makes up a trace ID. It travels in a header from service
// to service, so all lines of one request can be found, and every line knows
// who called. That shows where the time went. And every bar remembers the last
// trace that raised it, so the way goes from a bar to a trace to its lines.
type Tracing struct {
	Bars *Histogram
	Log  *Log

	newID   func(bytes int) string
	mu      sync.Mutex
	example map[Bar]Request
}

func NewTracing(bars *Histogram, log *Log, newID func(bytes int) string) *Tracing {
	return &Tracing{Bars: bars, Log: log, newID: newID, example: map[Bar]Request{}}
}

// Begin reads the header of the caller. Without a good one, a new trace starts.
func (t *Tracing) Begin(r *Request, h http.Header) {
	header := h.Get("traceparent")
	trace, parent, ok := parse(header)
	if !ok {
		trace = t.newID(16)
	}
	r.Trace = trace
	r.Parent = parent
	r.Span = t.newID(8)
}

// Pass writes the header for the next service. A service that forgets this
// cuts the trace in two.
func Pass(ctx context.Context, h http.Header) {
	r, ok := ctx.Value(key{}).(*Request)
	if !ok || r.Trace == "" {
		return // v0, v1 and v2 have nothing to pass on
	}
	id := r.Trace + "-" + r.Span
	h.Set("traceparent", "00-"+id+"-01")
}

// Done leaves a bar, a line, and a link from the bar to the trace.
func (t *Tracing) Done(r Request) {
	bar := t.Bars.Count(r)
	t.Log.Done(r)
	t.mu.Lock()
	defer t.mu.Unlock()
	t.example[bar] = r
}

// Take accepts a finished piece from a program that runs somewhere else, for
// example a service in Java.
func (t *Tracing) Take(r Request) error {
	switch {
	case !isID(r.Trace, 32) || !isID(r.Span, 16) || (r.Parent != "" && !isID(r.Parent, 16)):
		return errors.New("trace, span and parent must be IDs in hex, of 32, 16 and 16 digits")
	case r.Service == "" || r.Status < 100 || r.Status > 599 || r.Ms < 0 || r.Time.IsZero():
		return errors.New("service, status, ms or time is missing or wrong")
	}
	t.Done(r)
	return nil
}

// Example is the last request that raised one of the bars of a service.
func (t *Tracing) Example(service string, index int) (last Request, ok bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	for bar, r := range t.example {
		if bar.Service == service && bar.Index == index && !r.Time.Before(last.Time) {
			last, ok = r, true
		}
	}
	return last, ok
}

// Trace finds the pieces of one request: the lines with the same ID.
func (t *Tracing) Trace(id string) []Request {
	same := func(r Request) bool { return r.Trace == id }
	spans := t.Log.Find(same)
	slices.SortStableFunc(spans, byTime)
	return spans
}

func byTime(a, b Request) int { return a.Time.Compare(b.Time) }

// Own is the time that a service spent itself, and not waiting for the ones it
// called. It is right when a service calls one after the other, as the shop does.
func Own(spans []Request, r Request) float64 {
	own := r.Ms
	for _, other := range spans {
		if other.Parent == r.Span {
			own -= other.Ms
		}
	}
	return own
}

// Slowest is the piece with the most time of its own: the place to look at.
func Slowest(spans []Request) (slowest Request) {
	for i, r := range spans {
		if i == 0 || Own(spans, r) > Own(spans, slowest) {
			slowest = r
		}
	}
	return slowest
}

// parse reads "00-<trace, 32 hex>-<span, 16 hex>-<flags>", the header of the W3C.
func parse(header string) (trace, parent string, ok bool) {
	part := strings.Split(header, "-")
	if len(part) != 4 || part[0] != "00" || !isID(part[1], 32) || !isID(part[2], 16) {
		return "", "", false
	}
	return part[1], part[2], true
}

// isID wants small hex digits, the right number of them, and not only zeros.
func isID(s string, length int) bool {
	return len(s) == length && strings.Trim(s, "0123456789abcdef") == "" && strings.Trim(s, "0") != ""
}

// RandomID is what a real service uses.
func RandomID(bytes int) string {
	b := make([]byte, bytes)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b)
}
