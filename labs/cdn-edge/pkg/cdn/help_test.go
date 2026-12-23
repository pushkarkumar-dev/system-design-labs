package cdn

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"
)

// All tests run in a bubble of testing/synctest. Its clock is not the real one:
// it jumps ahead when everybody in the bubble waits. So an origin can need a
// second for a page, a copy can get old, and the test still takes no time.

// website is an origin that needs one second for each page.
type website struct {
	cacheControl string
	page         func(w http.ResponseWriter, r *http.Request) // instead of the usual page

	mu      sync.Mutex
	edition string
	down    bool
	calls   int
}

const usual = "max-age=60, stale-while-revalidate=30, stale-if-error=600"

func newWebsite() *website { return &website{cacheControl: usual, edition: "old"} }

func (s *website) RoundTrip(r *http.Request) (*http.Response, error) {
	s.mu.Lock()
	s.calls++
	edition, down := s.edition, s.down
	s.mu.Unlock()

	select {
	case <-time.After(time.Second):
	case <-r.Context().Done(): // the one who asked has hung up
		return nil, r.Context().Err()
	}
	w := httptest.NewRecorder()
	switch {
	case down:
		http.Error(w, "database is gone", http.StatusInternalServerError)
	case s.page != nil:
		s.page(w, r)
	default:
		w.Header().Set("Cache-Control", s.cacheControl)
		io.WriteString(w, edition)
	}
	return w.Result(), nil
}

func (s *website) asked() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.calls
}

func (s *website) set(edition string, down bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.edition, s.down = edition, down
}

// visitor is what somebody got, and how long he had to wait for it.
type visitor struct {
	status      int
	cache, body string
	header      http.Header
	waited      time.Duration
}

func send(edge http.RoundTripper, method, path, body string, headers ...string) visitor {
	// A web server cancels the context as soon as the answer is out.
	ctx, leave := context.WithCancel(context.Background())
	defer leave()
	r := httptest.NewRequestWithContext(ctx, method, path, strings.NewReader(body))
	for i := 0; i < len(headers); i += 2 {
		r.Header.Add(headers[i], headers[i+1])
	}
	start := time.Now()
	w := httptest.NewRecorder()
	Handler(edge, &url.URL{Scheme: "http", Host: "origin"}).ServeHTTP(w, r)
	return visitor{w.Code, w.Header().Get("X-Cache"), w.Body.String(), w.Header(), time.Since(start)}
}

func visit(edge http.RoundTripper, path string, headers ...string) visitor {
	return send(edge, "GET", path, "", headers...)
}

// crowd are many visitors at the same moment, the same number in each city.
func crowd(cities []*Edge, each int, path string) []visitor {
	got := make([]visitor, each*len(cities))
	var all sync.WaitGroup
	for i := range got {
		all.Go(func() { got[i] = visit(cities[i%len(cities)], path) })
	}
	all.Wait()
	return got
}

func count(all []visitor, is func(v visitor) bool) (n int) {
	for _, v := range all {
		if is(v) {
			n++
		}
	}
	return n
}

func failed(v visitor) bool { return v.status >= 500 }

const mega = 1 << 20

// bubble runs a test with a clock of its own. The clock stops when the test
// function returns, so at the end it gives refreshes in the background the time
// to arrive.
func bubble(t *testing.T, test func(t *testing.T)) {
	synctest.Test(t, func(t *testing.T) {
		defer time.Sleep(patience)
		test(t)
	})
}

// each runs a test for every version, each time with a new website.
func each(t *testing.T, cities int, test func(t *testing.T, site *website, n *Network)) {
	for version, name := range []string{"v0", "v1", "v2"} {
		t.Run(name, func(t *testing.T) {
			bubble(t, func(t *testing.T) {
				site := newWebsite()
				test(t, site, NewNetwork(version, cities, 5*mega, site))
			})
		})
	}
}
