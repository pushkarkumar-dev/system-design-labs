// Package cdn is a machine of a content delivery network. It stands near the
// visitors, asks a website (the origin) for its pages, and keeps copies. There
// are three versions, and each one solves the problem that is visible in the
// one before:
//
//	v0  Plain       keeps a copy for as long as the origin allows
//	v1  Coalescing  sends one question for everybody who waits for the same
//	                page, and helps out with the old copy
//	v2  Tiered      the machines of all cities ask one shared cache
//
// What all versions share is in this file (HTTP), in rules.go (what may be
// kept, and for how long) and in lru.go (which copy has to go).
package cdn

import (
	"context"
	"io"
	"net/http"
	"net/http/httputil"
	"net/url"
	"time"
)

// Version finds the answer for one visitor.
type Version interface {
	// Get also says how it found the answer. The visitor can read it in the
	// header X-Cache:
	//	HIT             there was a copy
	//	MISS            this visitor's question went to the origin
	//	WAITED          somebody else's question was on its way already
	//	STALE           the old copy, a new one is on its way
	//	STALE-IF-ERROR  the old copy, because the origin failed
	Get(r *http.Request) (page *Copy, how string, err error)
	// Purge forgets a page, because the origin has a new edition.
	Purge(url string)
}

// Edge is the HTTP part around a version. It is a RoundTripper, Go's name for
// "takes a question, returns the answer". The origin is one too, so an Edge can
// ask the origin or another Edge.
type Edge struct {
	Version
	next http.RoundTripper
}

// RoundTrip answers one visitor.
func (e *Edge) RoundTrip(r *http.Request) (*http.Response, error) {
	if !mayUseCopies(r) {
		return e.passOn(r)
	}
	page, how, err := e.Get(r)
	if err != nil {
		return nil, err
	}
	if page.Pass {
		return e.passOn(r)
	}
	return page.response(r, how), nil
}

// passOn lets the visitor talk to the origin as if we were not there.
func (e *Edge) passOn(r *http.Request) (*http.Response, error) {
	answer, err := e.next.RoundTrip(r)
	if err != nil {
		return nil, err
	}
	answer.Header.Set("X-Cache", "PASS")
	if changesThePage(r.Method) && answer.StatusCode < 400 {
		e.Purge(r.URL.RequestURI())
	}
	return answer, nil
}

// Network is the machines of some cities.
type Network struct {
	Cities []*Edge
	Region *Edge // the cache they share. Only v2 has one
}

// NewNetwork builds the machines in one of the three versions. Each one has room
// for so many bytes.
func NewNetwork(version, cities, room int, origin http.RoundTripper) *Network {
	if version == 2 {
		return NewTiered(origin, cities, room)
	}
	n := &Network{}
	for range cities {
		city := NewPlain(origin, room)
		if version == 1 {
			city = NewCoalescing(origin, room)
		}
		n.Cities = append(n.Cities, city)
	}
	return n
}

// Purge forgets a page everywhere. The region comes first: a city that is empty
// before it is would get the old edition from there again.
func (n *Network) Purge(url string) {
	if n.Region != nil {
		n.Region.Purge(url)
	}
	for _, city := range n.Cities {
		city.Purge(url)
	}
}

// Handler makes a web server out of an Edge. The ReverseProxy of the standard
// library does the small print: it drops the headers that are only meant for
// one connection, and answers 502 when there is an error.
func Handler(edge http.RoundTripper, origin *url.URL) http.Handler {
	return &httputil.ReverseProxy{
		Rewrite:   func(r *httputil.ProxyRequest) { r.SetURL(origin) },
		Transport: edge,
	}
}

const (
	// patience is how long the origin may take for a page.
	patience = 10 * time.Second
	// tooBig is the size from which we do not keep a page.
	tooBig = 10 << 20
)

// ask gets a page from the origin (or from the next cache on the way to it).
func ask(next http.RoundTripper, r *http.Request) (*Copy, error) {
	ctx, cancel := context.WithTimeout(r.Context(), patience)
	defer cancel()

	question := r.Clone(ctx)
	for _, name := range onlyForThisVisitor {
		question.Header.Del(name)
	}
	asked := time.Now()
	answer, err := next.RoundTrip(question)
	if err != nil {
		return nil, err
	}
	defer answer.Body.Close()

	// One byte more than allowed: otherwise a page that is cut off looks whole.
	body, err := io.ReadAll(io.LimitReader(answer.Body, tooBig+1))
	if err != nil {
		return nil, err
	}
	if len(body) > tooBig {
		return &Copy{Pass: true, Keep: true, Fresh: asked.Add(time.Minute)}, nil
	}
	return newCopy(answer, body, asked), nil
}

// onlyForThisVisitor are the headers that ask for a part of a page, or for a
// page only if it has changed. We need the whole page, for everybody.
var onlyForThisVisitor = []string{
	"Range", "If-Range", "If-Match", "If-None-Match", "If-Modified-Since", "If-Unmodified-Since",
}
