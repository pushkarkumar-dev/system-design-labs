package cdn

import (
	"bytes"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Copy is a page of the origin, and what we may do with it. The rules are from
// RFC 9111 (HTTP caching) and RFC 5861 (the two windows for old copies).
type Copy struct {
	Status int
	Header http.Header
	Body   []byte

	Keep bool // it may be kept, and shown to others
	Pass bool // it is not for the cache: every visitor asks the origin for himself

	Born    time.Time // when the origin was asked for it
	Fresh   time.Time // until then nobody has to ask again
	Refresh time.Time // until then we may show it while a new one is on its way
	IfError time.Time // until then we may show it when the origin fails
}

func newCopy(answer *http.Response, body []byte, asked time.Time) *Copy {
	word := cacheControl(answer.Header)
	life, known := seconds(word["s-maxage"]) // meant for shared caches, so it comes first
	if !known {
		life, known = seconds(word["max-age"])
	}
	refresh, _ := seconds(word["stale-while-revalidate"])
	ifError, _ := seconds(word["stale-if-error"])
	if has(word, "must-revalidate", "proxy-revalidate") {
		refresh, ifError = 0, 0
	}

	// The next cache on the way may have had this page for a while already.
	age, _ := seconds(answer.Header.Get("Age"))
	born := asked.Add(-age)
	fresh := born.Add(life)

	return &Copy{
		Status: answer.StatusCode,
		Header: answer.Header,
		Body:   body,
		// Without a word from the origin we keep nothing. It costs a few calls;
		// showing the page of one visitor to another one costs much more.
		Keep: known && life+refresh+ifError > 0 &&
			!has(word, "no-store", "no-cache", "private") &&
			!slices.Contains(words(answer.Header, "Vary"), "*") &&
			answer.Header.Get("Set-Cookie") == "" &&
			mayBeKept[answer.StatusCode],
		Born:    born,
		Fresh:   fresh,
		Refresh: fresh.Add(refresh),
		IfError: fresh.Add(ifError),
	}
}

// mayBeKept are answers that stay true for a while. "There is no such page" is
// one of them. An error of the origin is not.
var mayBeKept = map[int]bool{200: true, 301: true, 308: true, 404: true, 410: true}

// mayUseCopies says whether a question has to do with copies at all.
func mayUseCopies(r *http.Request) bool {
	return r.Method == http.MethodGet && r.ContentLength == 0 &&
		r.Header.Get("Authorization") == "" && r.Header.Get("Upgrade") == ""
}

// changesThePage is true for POST, PUT, PATCH and DELETE.
func changesThePage(method string) bool {
	return method != http.MethodGet && method != http.MethodHead && method != http.MethodOptions
}

// variant is the part of the name of a copy that the origin asks for. With
// "Vary: Accept-Language" there is one copy for each language.
func variant(answer http.Header, r *http.Request) (name string) {
	for _, header := range words(answer, "Vary") {
		name += fmt.Sprintf(" %s=%q", header, r.Header.Values(header))
	}
	return name
}

// response is this copy as the answer for one visitor.
func (c *Copy) response(r *http.Request, how string) *http.Response {
	header := c.Header.Clone()
	if next := header.Get("X-Cache"); next != "" && how != "HIT" {
		how += ", " + next // what the next cache on the way said
	}
	header.Set("X-Cache", how)
	header.Set("Age", strconv.Itoa(wholeSeconds(time.Since(c.Born))))
	return &http.Response{
		StatusCode:    c.Status,
		Header:        header,
		Body:          io.NopCloser(bytes.NewReader(c.Body)),
		ContentLength: int64(len(c.Body)),
		Proto:         "HTTP/1.1", ProtoMajor: 1, ProtoMinor: 1,
		Request: r,
	}
}

// wholeSeconds rounds up: a copy may look too old, but never too young.
func wholeSeconds(d time.Duration) int {
	return int((d + time.Second - 1) / time.Second)
}

// ahead says whether a moment is still to come.
func ahead(moment time.Time) bool { return time.Now().Before(moment) }

// cacheControl reads "max-age=60, stale-if-error=300".
func cacheControl(h http.Header) map[string]string {
	all := map[string]string{}
	for _, word := range words(h, "Cache-Control") {
		name, value, _ := strings.Cut(word, "=")
		all[strings.ToLower(name)] = strings.Trim(value, `"`)
	}
	return all
}

func has(all map[string]string, names ...string) bool {
	for _, name := range names {
		if _, ok := all[name]; ok {
			return true
		}
	}
	return false
}

func seconds(text string) (d time.Duration, known bool) {
	n, err := strconv.ParseUint(text, 10, 31)
	return time.Duration(n) * time.Second, err == nil
}

// words splits a header at its commas. The header may also stand there twice.
func words(h http.Header, name string) (all []string) {
	for _, line := range h.Values(name) {
		for _, word := range strings.Split(line, ",") {
			if word = strings.TrimSpace(word); word != "" {
				all = append(all, word)
			}
		}
	}
	return all
}
