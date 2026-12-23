package cdn

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/synctest"
	"time"
)

// The origin breaks. The old copy is better than an error. The interview pages
// of this site use this test as an example.
func TestCoalescing_StaleIfError(t *testing.T) {
	bubble(t, func(t *testing.T) {
		site := newWebsite()
		edge := NewCoalescing(site, mega)
		visit(edge, "/")
		site.set("", true)
		time.Sleep(5 * time.Minute)
		if v := visit(edge, "/"); v.cache != "STALE-IF-ERROR" || v.body != "old" {
			t.Errorf("want X-Cache=STALE-IF-ERROR, got %s with %q", v.cache, v.body)
		}
		time.Sleep(6 * time.Minute) // longer than the 60 s + 600 s that are allowed
		if v := visit(edge, "/"); v.status != 500 {
			t.Errorf("after 11 minutes: %+v", v)
		}
		site.set("new", false)
		if v := visit(edge, "/"); v.body != "new" {
			t.Errorf("the origin is back, and the visitor gets %+v", v)
		}
	})
}

// Everybody who waits gets an error when there is no old copy. But the origin's
// own page about the error is only for the one who asked.
func TestAnErrorIsForEverybodyWhoWaits(t *testing.T) {
	bubble(t, func(t *testing.T) {
		site := newWebsite()
		site.set("", true)
		got := crowd([]*Edge{NewCoalescing(site, mega)}, 100, "/")
		own := count(got, func(v visitor) bool { return v.status == 500 && v.body == "database is gone\n" })
		ours := count(got, func(v visitor) bool { return v.status == 502 && v.body == "" })
		if own != 1 || ours != 99 || site.asked() != 1 {
			t.Errorf("%d and %d errors, %d questions", own, ours, site.asked())
		}
	})
}

// The visitor who came first closes the page. The others still get it.
func TestTheFirstVisitorLeaves(t *testing.T) {
	bubble(t, func(t *testing.T) {
		site := newWebsite()
		edge := NewCoalescing(site, mega)
		ctx, leave := context.WithCancel(t.Context())
		go edge.RoundTrip(httptest.NewRequestWithContext(ctx, "GET", "/", nil))
		synctest.Wait()

		second := make(chan visitor)
		go func() { second <- visit(edge, "/") }()
		synctest.Wait()
		leave()
		if v := <-second; v.body != "old" || v.cache != "WAITED" {
			t.Errorf("the second visitor got %+v", v)
		}
		if site.asked() != 1 {
			t.Errorf("%d questions", site.asked())
		}
	})
}

// The refresh in the background has to arrive, although the visitor who started
// it is long gone.
func TestTheNewEditionArrives(t *testing.T) {
	bubble(t, func(t *testing.T) {
		site := newWebsite()
		edge := NewCoalescing(site, mega)
		visit(edge, "/")
		site.set("new", false)
		time.Sleep(70 * time.Second)
		if v := visit(edge, "/"); v.cache != "STALE" || v.body != "old" || v.waited != 0 {
			t.Errorf("in the window: %+v", v)
		}
		time.Sleep(2 * time.Second)
		if v := visit(edge, "/"); v.cache != "HIT" || v.body != "new" {
			t.Errorf("two seconds later: %+v", v)
		}
	})
}

// The question went out before the purge, so the answer may be the old edition.
func TestAPurgeAlsoCountsForPagesOnTheirWay(t *testing.T) {
	bubble(t, func(t *testing.T) {
		site := newWebsite()
		edge := NewCoalescing(site, mega)
		first, second := make(chan visitor, 1), make(chan visitor, 1)
		go func() { first <- visit(edge, "/") }()
		synctest.Wait()
		go func() { second <- visit(edge, "/") }()
		synctest.Wait()

		site.set("new", false)
		edge.Purge("/")
		if v := visit(edge, "/"); v.body != "new" {
			t.Errorf("after the purge: %+v", v)
		}
		if v := <-second; v.body != "new" {
			t.Errorf("the second visitor waited while the page was purged: %+v", v)
		}
		<-first // this question was older than the purge
	})
}

// An origin that hangs costs a visitor 10 seconds, and not for ever.
func TestAnOriginThatHangs(t *testing.T) {
	bubble(t, func(t *testing.T) {
		silent := origin(func(r *http.Request) (*http.Response, error) {
			<-r.Context().Done()
			return nil, r.Context().Err()
		})
		if v := visit(NewCoalescing(silent, mega), "/"); v.status != 502 || v.waited != patience {
			t.Errorf("%+v", v)
		}
	})
}

type origin func(r *http.Request) (*http.Response, error)

func (f origin) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
