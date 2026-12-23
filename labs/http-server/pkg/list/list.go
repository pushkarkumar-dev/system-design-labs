// Package list is what the server serves: a shopping list and some pictures.
//
//	GET  /list        shows the list
//	POST /add         puts the body on the list
//	GET  /picture/3   a picture. It takes a while to make one
package list

import (
	"strings"
	"sync"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/http1"
)

type List struct {
	Work time.Duration // how long a picture takes

	mu    sync.Mutex
	items []string
}

func (l *List) Handle(req *http1.Request) http1.Response {
	reading := req.Method == "GET" || req.Method == "HEAD"
	switch {
	case req.Path == "/list" && reading:
		return http1.Response{Status: 200, Body: l.show()}
	case req.Path == "/add" && req.Method == "POST":
		l.add(string(req.Body))
		return http1.Response{Status: 200, Body: "added " + string(req.Body)}
	case strings.HasPrefix(req.Path, "/picture/") && reading:
		time.Sleep(l.Work)
		return http1.Response{Status: 200, Body: "picture " + strings.TrimPrefix(req.Path, "/picture/")}
	case req.Path == "/list" || req.Path == "/add" || strings.HasPrefix(req.Path, "/picture/"):
		return http1.Response{Status: 405, Body: req.Method + " does not work here"}
	}
	return http1.Response{Status: 404, Body: "there is no " + req.Path}
}

func (l *List) add(item string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.items = append(l.items, item)
}

func (l *List) show() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return strings.Join(l.items, ", ")
}
