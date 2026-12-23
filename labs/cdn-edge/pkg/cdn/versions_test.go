package cdn

import (
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestKeepsACopyUntilItIsTooOld(t *testing.T) {
	each(t, 1, func(t *testing.T, site *website, n *Network) {
		site.cacheControl = "max-age=60"
		if v := visit(n.Cities[0], "/"); v.body != "old" || !strings.HasPrefix(v.cache, "MISS") {
			t.Fatalf("first visit: %+v", v)
		}
		site.set("new", false)
		// The first visit took one second. In v2 the city counts it once more, as
		// RFC 9111 (4.2.3) wants it, so there the region has the HIT: "MISS, HIT".
		time.Sleep(58 * time.Second)
		if v := visit(n.Cities[0], "/"); v.body != "old" || !strings.HasSuffix(v.cache, "HIT") || v.waited != 0 {
			t.Errorf("after 59 seconds: %+v", v)
		}
		time.Sleep(time.Second)
		if v := visit(n.Cities[0], "/"); v.body != "new" {
			t.Errorf("after 60 seconds: %+v", v)
		}
	})
}

// The French page is not for the English visitor, whoever comes first.
func TestOneCopyForEachLanguage(t *testing.T) {
	each(t, 1, func(t *testing.T, site *website, n *Network) {
		site.page = func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "max-age=60")
			w.Header().Set("Vary", "Accept-Language")
			io.WriteString(w, "page in "+r.Header.Get("Accept-Language"))
		}
		for range 2 {
			for _, language := range []string{"fr", "en", ""} {
				v := visit(n.Cities[0], "/", "Accept-Language", language)
				if v.body != "page in "+language {
					t.Errorf("asked for %q, got %q", language, v.body)
				}
			}
		}
		if site.asked() != 3 {
			t.Errorf("%d questions for 3 languages", site.asked())
		}
		n.Purge("/")
		visit(n.Cities[0], "/", "Accept-Language", "en")
		if site.asked() != 4 {
			t.Errorf("a purge has to remove the page in all languages")
		}
	})
}

func TestWhatMayBeKept(t *testing.T) {
	for cacheControl, kept := range map[string]bool{
		"max-age=60":                          true,
		"Max-Age=60, public":                  true,
		`max-age="60"`:                        true,
		"s-maxage=60, max-age=0":              true,
		"max-age=0, stale-while-revalidate=9": true,
		"":                                    false, // the origin said nothing
		"max-age=0":                           false,
		"max-age=60, s-maxage=0":              false,
		"max-age=soon":                        false,
		"max-age=60, no-store":                false,
		"max-age=60, no-cache":                false,
		"max-age=60, private":                 false,
	} {
		h := http.Header{"Cache-Control": {cacheControl}}
		if got := newCopy(&http.Response{StatusCode: 200, Header: h}, nil, time.Now()).Keep; got != kept {
			t.Errorf("%q: kept %v, want %v", cacheControl, got, kept)
		}
	}
	for _, c := range []struct {
		status        int
		header, value string
		kept          bool
	}{
		{200, "X", "y", true},
		{404, "X", "y", true},
		{302, "X", "y", false},
		{500, "X", "y", false},
		{200, "Set-Cookie", "session=1", false},
		{200, "Vary", "Accept, *", false},
	} {
		h := http.Header{"Cache-Control": {"max-age=60"}, c.header: {c.value}}
		if got := newCopy(&http.Response{StatusCode: c.status, Header: h}, nil, time.Now()).Keep; got != c.kept {
			t.Errorf("%d with %s: %s: kept %v, want %v", c.status, c.header, c.value, got, c.kept)
		}
	}
}

// Nobody gets a page that was made for somebody else, also when both ask at the
// same moment.
func TestPagesForOneVisitor(t *testing.T) {
	each(t, 1, func(t *testing.T, site *website, n *Network) {
		site.page = func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "private")
			io.WriteString(w, "account of "+r.Header.Get("Cookie"))
		}
		names := []string{"ana", "ben", "eva"}
		got := make(chan string, len(names))
		for _, name := range names {
			go func() { got <- name + ": " + visit(n.Cities[0], "/me", "Cookie", name).body }()
		}
		for range names {
			line := <-got
			if name, page, _ := strings.Cut(line, ": "); page != "account of "+name {
				t.Error(line)
			}
		}
		// Whoever sends a password gets no copies and leaves none.
		site.page = nil
		visit(n.Cities[0], "/", "Authorization", "ana")
		if v := visit(n.Cities[0], "/"); v.cache == "HIT" {
			t.Error("the answer to a visitor with a password was kept")
		}
	})
}

func TestAChangeGoesThroughAndRemovesTheCopy(t *testing.T) {
	each(t, 1, func(t *testing.T, site *website, n *Network) {
		visit(n.Cities[0], "/")
		site.page = func(w http.ResponseWriter, r *http.Request) {
			var body []byte
			if r.Body != nil { // a question without a text has none
				body, _ = io.ReadAll(r.Body)
			}
			io.WriteString(w, r.Method+" "+string(body))
		}
		if v := send(n.Cities[0], "POST", "/", "new text"); v.body != "POST new text" || v.cache != "PASS" {
			t.Errorf("the origin has to see the change: %+v", v)
		}
		// A change does not need a text. It still has to arrive, and not be answered from the copy.
		for _, method := range []string{"POST", "DELETE"} {
			visit(n.Cities[0], "/")
			if v := send(n.Cities[0], method, "/", ""); v.body != method+" " || v.cache != "PASS" {
				t.Errorf("%s without a text: %+v", method, v)
			}
		}
		site.page = nil
		site.set("new", false)
		if v := visit(n.Cities[0], "/"); v.body != "new" {
			t.Errorf("after the change: %+v", v)
		}
	})
}

// A visitor who only wants a part of the page, or only a newer one, must not
// leave a part or an empty answer for the others.
func TestAlwaysAsksForTheWholePage(t *testing.T) {
	each(t, 1, func(t *testing.T, site *website, n *Network) {
		site.page = func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "max-age=60")
			w.Header().Set("ETag", `"1"`)
			http.ServeContent(w, r, "", time.Time{}, strings.NewReader("the whole page"))
		}
		visit(n.Cities[0], "/a", "If-None-Match", `"1"`)
		visit(n.Cities[0], "/b", "Range", "bytes=0-2")
		// The whole page was asked for, so the next visitor finds it here.
		for _, page := range []string{"/a", "/b"} {
			v := visit(n.Cities[0], page)
			if v.status != 200 || v.body != "the whole page" || v.cache != "HIT" {
				t.Errorf("%s: %+v", page, v)
			}
		}
	})
}

func TestABigPageIsNeverCutOff(t *testing.T) {
	each(t, 1, func(t *testing.T, site *website, n *Network) {
		big := strings.Repeat("x", tooBig+1)
		site.page = func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "max-age=600")
			io.WriteString(w, big)
		}
		for range 2 {
			if v := visit(n.Cities[0], "/film"); v.body != big || v.cache != "PASS" {
				t.Errorf("%d of %d bytes, %s", len(v.body), len(big), v.cache)
			}
		}
		before := site.asked()
		visit(n.Cities[0], "/film")
		if got := site.asked() - before; got != 1 {
			t.Errorf("we know that it is too big, and ask %d times", got)
		}
	})
}

func TestHeadersArriveAsTheyWere(t *testing.T) {
	each(t, 1, func(t *testing.T, site *website, n *Network) {
		site.page = func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "max-age=60")
			w.Header().Add("Link", "</a.css>")
			w.Header().Add("Link", "</b.js>")
			w.Header().Set("Connection", "X-Only-For-The-Next")
			w.Header().Set("X-Only-For-The-Next", "1")
			w.Header().Set("Location", "/elsewhere")
			w.WriteHeader(http.StatusMovedPermanently)
		}
		for range 2 {
			v := visit(n.Cities[0], "/")
			if len(v.header.Values("Link")) != 2 {
				t.Errorf("Link was there twice, now: %q", v.header.Values("Link"))
			}
			if v.header.Get("X-Only-For-The-Next") != "" {
				t.Error("a header for one connection has to stop here")
			}
			if v.status != 301 || v.header.Get("Location") != "/elsewhere" {
				t.Errorf("the visitor has to follow the redirect himself: %+v", v)
			}
		}
	})
}

func TestTheShelfThrowsOutWhatNobodyAsksFor(t *testing.T) {
	r := func(path string) *http.Request {
		request, _ := http.NewRequest("GET", path, nil)
		return request
	}
	page := func(size int) *Copy {
		return &Copy{Body: make([]byte, size-headerRoom), Fresh: time.Now().Add(time.Hour)}
	}
	s := newShelf(30_000)
	for _, path := range []string{"/a", "/b", "/c"} {
		s.put(r(path), page(10_000))
	}
	s.find("/a")
	s.put(r("/d"), page(10_000))
	s.put(r("/huge"), page(40_000))
	for path, want := range map[string]bool{"/a": true, "/b": false, "/c": true, "/d": true, "/huge": false} {
		if got := ahead(s.find(path).Fresh); got != want {
			t.Errorf("%s is there: %v, want %v", path, got, want)
		}
	}
	if s.used != 30_000 {
		t.Errorf("%d bytes in use, want 30000", s.used)
	}
}
