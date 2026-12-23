package v2_test

import (
	"fmt"
	"io"
	"net"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/http1"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/v2"
)

// office is a handler that writes down what it does and when. The path says how
// long the work takes: /3 is three seconds.
type office struct {
	mu    sync.Mutex
	begin time.Time
	notes []string
}

func (o *office) note(format string, a ...any) {
	o.mu.Lock()
	defer o.mu.Unlock()
	o.notes = append(o.notes, fmt.Sprintf("%v ", time.Since(o.begin))+fmt.Sprintf(format, a...))
}

func (o *office) handle(req *http1.Request) http1.Response {
	o.note("%s %s begins", req.Method, req.Path)
	took, _ := time.ParseDuration(strings.TrimPrefix(req.Path, "/") + "s")
	time.Sleep(took)
	return http1.Response{Status: 200, Body: req.Path}
}

func ask(method, path string, more ...string) string {
	return method + " " + path + " HTTP/1.1\r\nHost: shop\r\n" + strings.Join(more, "") + "\r\n"
}

// send gives everything to the server at once, and reads until it hangs up.
func send(s *v2.Server, text string) string {
	here, there := net.Pipe()
	go io.WriteString(here, text)
	go s.Serve(there)
	got, _ := io.ReadAll(here)
	return string(got)
}

// paths are the bodies of the answers, in the order in which they came.
func paths(answers string) string {
	var got []string
	for part := range strings.SplitSeq(answers, "\r\n\r\n") {
		body, _, _ := strings.Cut(part, "HTTP/1.1")
		if body != "" {
			got = append(got, body)
		}
	}
	return strings.Join(got, " ")
}

func TestAnswersKeepTheOrderOfTheRequests(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		o := &office{begin: time.Now()}
		got := send(v2.New(o.handle),
			ask("GET", "/3")+ask("GET", "/1")+ask("GET", "/2")+ask("GET", "/4", "Connection: close\r\n"))
		if paths(got) != "/3 /1 /2 /4" {
			t.Errorf("got %s", paths(got))
		}
		if took := time.Since(o.begin); took != 4*time.Second { // the longest one, not all of them
			t.Errorf("it took %v", took)
		}
	})
}

// A POST can change what the others see. So it begins when everything before it
// is done, and the next one begins after it.
func TestAPostRunsAlone(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		o := &office{begin: time.Now()}
		got := send(v2.New(o.handle),
			ask("GET", "/2")+ask("GET", "/2")+ask("POST", "/3")+ask("GET", "/1", "Connection: close\r\n"))
		if paths(got) != "/2 /2 /3 /1" {
			t.Errorf("got %s", paths(got))
		}
		want := "0s GET /2 begins, 0s GET /2 begins, 2s POST /3 begins, 5s GET /1 begins"
		if notes := strings.Join(o.notes, ", "); notes != want {
			t.Errorf("got  %s\nwant %s", notes, want)
		}
	})
}

// The server has to stop while a client has three requests in the line, and
// another one is connected and says nothing.
func TestStop(t *testing.T) {
	for _, last := range []string{ask("GET", "/3"), ask("POST", "/3")} {
		synctest.Test(t, func(t *testing.T) {
			o := &office{begin: time.Now()}
			s := v2.New(o.handle)
			quiet := make(chan time.Duration)
			go func() {
				send(s, "")
				quiet <- time.Since(o.begin)
			}()
			time.AfterFunc(1500*time.Millisecond, s.Stop)
			got := send(s, ask("GET", "/2")+ask("GET", "/1")+last)

			if paths(got) != "/2 /1 /3" || strings.Count(got, "Connection: close") != 1 || !strings.HasSuffix(got, "Connection: close\r\n\r\n/3") {
				t.Errorf("got\n%s", got)
			}
			if idle := <-quiet; idle != 1500*time.Millisecond {
				t.Errorf("the quiet one was sent home after %v", idle)
			}
		})
	}
}

// Nobody gets a new request in after the stop.
func TestNothingNewAfterTheStop(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		o := &office{begin: time.Now()}
		s := v2.New(o.handle)
		s.Stop()
		got := send(s, ask("POST", "/1"))
		if got != "" || len(o.notes) != 0 {
			t.Errorf("got %q, and the office wrote %v", got, o.notes)
		}
	})
}

// A client that has sent a thousand requests and does not read a single answer
// must not start a thousand jobs.
func TestTheLineIsNotEndless(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		o := &office{begin: time.Now()}
		here, there := net.Pipe()
		go io.WriteString(here, strings.Repeat(ask("GET", "/0"), 1000))
		go v2.New(o.handle).Serve(there)
		synctest.Wait() // until nothing moves any more
		o.mu.Lock()
		n := len(o.notes)
		o.mu.Unlock()
		if n == 0 || n > v2.Waiting+2 {
			t.Errorf("%d jobs", n)
		}
		here.Close()
	})
}
