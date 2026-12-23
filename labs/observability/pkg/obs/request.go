package obs

import (
	"context"
	"net/http"
	"time"
)

// Request is what a service knows about a request after it has answered. The
// versions all get the same one, and each keeps another part of it.
type Request struct {
	Time     time.Time `json:"time"` // when it came in
	Service  string    `json:"service"`
	Status   int       `json:"status"`
	Ms       float64   `json:"ms"`                 // how long it took
	Customer string    `json:"customer,omitempty"` // when the service was told
	Trace    string    `json:"trace,omitempty"`    // v3: the same in all services
	Span     string    `json:"span,omitempty"`     // v3: this piece of the trace
	Parent   string    `json:"parent,omitempty"`   // v3: the piece that called it
}

// Version is one position of the switch.
type Version interface {
	Done(r Request)
}

// Tracer is a version that also reads the headers of a request. Only v3 does.
type Tracer interface {
	Begin(r *Request, h http.Header)
}

// Watch puts a version around a service.
func Watch(v Version, clock Clock, service string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen := &Request{
			Time:     clock.Now(),
			Service:  service,
			Status:   500, // until the service has answered
			Customer: r.URL.Query().Get("customer"),
		}
		if t, ok := v.(Tracer); ok {
			t.Begin(seen, r.Header)
		}
		// With defer, a request that crashes leaves its mark too. That is the
		// one you will be looking for.
		defer finish(v, clock, seen)
		out := &answer{ResponseWriter: w}
		ctx := context.WithValue(r.Context(), key{}, seen)
		next.ServeHTTP(out, r.WithContext(ctx))
		seen.Status = out.sent()
	})
}

// finish stops the clock and gives the request to the version.
func finish(v Version, clock Clock, r *Request) {
	r.Ms = ms(clock.Now().Sub(r.Time))
	v.Done(*r)
}

// key finds the current request in a context.
type key struct{}

// answer remembers the status that a service sends.
type answer struct {
	http.ResponseWriter
	status int
}

func (a *answer) WriteHeader(status int) {
	if a.status == 0 {
		a.status = status
	}
	a.ResponseWriter.WriteHeader(status)
}

// sent is 200 when the service said nothing: that is what net/http sends then.
func (a *answer) sent() int {
	if a.status == 0 {
		return http.StatusOK
	}
	return a.status
}

func ms(d time.Duration) float64 {
	return float64(d) / float64(time.Millisecond)
}
