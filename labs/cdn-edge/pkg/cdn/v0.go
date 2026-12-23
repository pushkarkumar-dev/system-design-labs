package cdn

import (
	"net/http"
	"sync"
)

// Plain is v0: it keeps a copy and shows it for as long as the origin allows.
//
// Problem: the moment when the copy is too old. Everybody who comes before the
// new one is here goes to the origin himself, and when the origin is down,
// everybody gets an error.
type Plain struct {
	origin http.RoundTripper

	mu     sync.Mutex
	copies *shelf
}

// NewPlain keeps copies of the origin, up to so many bytes.
func NewPlain(origin http.RoundTripper, room int) *Edge {
	return &Edge{Version: &Plain{origin: origin, copies: newShelf(room)}, next: origin}
}

// Get answers one visitor.
func (v *Plain) Get(r *http.Request) (*Copy, string, error) {
	page := v.look(r)
	if ahead(page.Fresh) {
		return page, "HIT", nil
	}
	page, err := ask(v.origin, r)
	if err != nil {
		return nil, "", err
	}
	if page.Keep {
		v.store(r, page)
	}
	return page, "MISS", nil
}

func (v *Plain) look(r *http.Request) *Copy {
	v.mu.Lock()
	defer v.mu.Unlock()
	return v.copies.find(v.copies.name(r))
}

func (v *Plain) store(r *http.Request, page *Copy) {
	v.mu.Lock()
	defer v.mu.Unlock()
	v.copies.put(r, page)
}

// Purge forgets a page.
func (v *Plain) Purge(url string) {
	v.mu.Lock()
	defer v.mu.Unlock()
	v.copies.purge(url)
}
