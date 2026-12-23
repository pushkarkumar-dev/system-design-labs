package cdn

import (
	"context"
	"fmt"
	"net/http"
	"sync"
)

// Coalescing is v1: for one page there is never more than one question on its
// way to the origin. Everybody who comes in the meantime waits for the same
// answer, or gets the old copy at once if the origin allows it.
//
// Problem: this is one machine. A network has many of them, and each one asks
// the origin for itself.
type Coalescing struct {
	origin http.RoundTripper

	mu      sync.Mutex // one lock for both: "no copy" and "nobody asks" belong together
	copies  *shelf
	flights map[string]*flight
}

// flight is a question on its way to the origin.
type flight struct {
	url    string
	landed chan struct{} // closed when the answer is here
	page   *Copy
	err    error  // also when the origin answers with an error of its own
	name   string // the name of the copy, if it was kept
}

// NewCoalescing keeps copies of the origin, up to so many bytes.
func NewCoalescing(origin http.RoundTripper, room int) *Edge {
	return &Edge{next: origin, Version: &Coalescing{
		origin: origin, copies: newShelf(room), flights: map[string]*flight{},
	}}
}

// Get answers one visitor.
func (v *Coalescing) Get(r *http.Request) (*Copy, string, error) {
	v.mu.Lock()
	name := v.copies.name(r)
	old := v.copies.find(name)
	if ahead(old.Fresh) {
		v.mu.Unlock()
		return old, "HIT", nil
	}
	f := v.flights[name]
	first := f == nil
	if first {
		f = v.takeOff(name, r)
	}
	v.mu.Unlock()

	if ahead(old.Refresh) {
		return old, "STALE", nil // nobody waits
	}
	<-f.landed
	if f.err != nil && ahead(old.IfError) {
		return old, "STALE-IF-ERROR", nil
	}
	return v.share(f, first, r)
}

// takeOff sends the question. It flies alone, and not as a part of the visit
// that started it: that visitor may be gone in a moment, and Go cancels
// everything that belongs to them. The caller has the lock.
func (v *Coalescing) takeOff(name string, r *http.Request) *flight {
	f := &flight{url: r.URL.RequestURI(), landed: make(chan struct{})}
	v.flights[name] = f
	r = r.Clone(context.WithoutCancel(r.Context()))
	go func() {
		f.page, f.err = ask(v.origin, r)
		if f.err == nil && f.page.Status >= 500 {
			f.err = fmt.Errorf("the origin answered %d", f.page.Status)
		}
		v.land(name, f, r)
	}()
	return f
}

func (v *Coalescing) land(name string, f *flight, r *http.Request) {
	v.mu.Lock()
	defer v.mu.Unlock()
	// After a purge the flight is not on the list any more. Its answer may still
	// be the old edition, so nobody else gets it.
	if v.flights[name] == f {
		delete(v.flights, name)
		if f.err == nil && f.page.Keep {
			f.name = v.copies.put(r, f.page)
		}
	}
	close(f.landed)
}

// share gives the answer of a flight to a visitor who waited for it.
func (v *Coalescing) share(f *flight, first bool, r *http.Request) (*Copy, string, error) {
	if first && f.page != nil {
		return f.page, "MISS", nil // the answer to this very question, whatever it is
	}
	if f.err != nil {
		return nil, "", f.err
	}
	if !f.page.Keep {
		return &Copy{Pass: true}, "", nil // it was for the first visitor only
	}
	v.mu.Lock()
	fits := v.copies.name(r) == f.name
	v.mu.Unlock()
	if !fits {
		return v.Get(r) // for another language, or purged: ask again
	}
	return f.page, "WAITED", nil
}

// Purge forgets a page.
func (v *Coalescing) Purge(url string) {
	v.mu.Lock()
	defer v.mu.Unlock()
	v.copies.purge(url)
	for name, f := range v.flights {
		if f.url == url {
			delete(v.flights, name)
		}
	}
}
