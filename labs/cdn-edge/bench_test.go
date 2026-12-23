// What a visitor costs the machine itself. The origin in here answers at once and
// without a network, so these numbers say nothing about how fast a page arrives.
package cdn_test

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/cdn-edge/pkg/cdn"
)

type website struct{ page string }

func (s website) RoundTrip(r *http.Request) (*http.Response, error) {
	w := httptest.NewRecorder()
	w.Header().Set("Cache-Control", "max-age=3600")
	w.WriteString(s.page)
	return w.Result(), nil
}

func versions(b *testing.B, bench func(b *testing.B, visit func(path, want string))) {
	origin := &url.URL{Scheme: "http", Host: "origin"}
	for version := range 3 {
		b.Run(fmt.Sprint("v", version), func(b *testing.B) {
			site := website{strings.Repeat("x", 10_000)}
			city := cdn.NewNetwork(version, 1, 100<<20, site).Cities[0]
			handler := cdn.Handler(city, origin)
			bench(b, func(path, want string) {
				w := httptest.NewRecorder()
				handler.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
				if got := w.Header().Get("X-Cache"); !strings.HasPrefix(got, want) {
					b.Errorf("%s: %s, want %s", path, got, want)
				}
			})
		})
	}
}

// BenchmarkHit shows a copy of 10 KB, on all processors at once.
func BenchmarkHit(b *testing.B) {
	versions(b, func(b *testing.B, visit func(path, want string)) {
		visit("/", "MISS")
		b.ReportAllocs()
		b.RunParallel(func(pb *testing.PB) {
			for pb.Next() {
				visit("/", "HIT")
			}
		})
	})
}

// BenchmarkMiss wants another page every time. After about 9000 pages each new
// one throws out an old one.
func BenchmarkMiss(b *testing.B) {
	versions(b, func(b *testing.B, visit func(path, want string)) {
		var page atomic.Int64
		b.ReportAllocs()
		b.RunParallel(func(pb *testing.PB) {
			for pb.Next() {
				visit(fmt.Sprint("/", page.Add(1)), "MISS")
			}
		})
	})
}
