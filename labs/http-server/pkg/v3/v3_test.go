package v3

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/http1"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/list"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/v2"
)

// next gives a reader some text and takes one request out of it. The text comes
// in lumps of `lump` bytes, as it can from a network.
func next(text string, lump int) (*http1.Request, error) {
	here, there := net.Pipe()
	defer here.Close()
	go func() {
		defer there.Close()
		for len(text) > 0 {
			n := min(lump, len(text))
			if _, err := io.WriteString(there, text[:n]); err != nil {
				return
			}
			text = text[n:]
		}
	}()
	return NewReader(here, Default).Next(context.Background())
}

func TestBodies(t *testing.T) {
	for text, want := range map[string]string{
		"GET /list HTTP/1.1\r\nHost: shop\r\n\r\n":                                                                                "",
		"GET /list HTTP/1.0\r\n\r\n":                                                                                              "",
		"POST /add HTTP/1.1\r\nHOST:shop\r\ncontent-LENGTH:  4  \r\n\r\nmilk and more":                                            "milk",
		"POST /add HTTP/1.1\r\nHost: shop\r\nContent-Length: 0\r\n\r\n":                                                           "",
		"POST /add HTTP/1.1\r\nHost: shop\r\nTransfer-Encoding: chunked\r\n\r\n4\r\nmilk\r\n0\r\n\r\n":                            "milk",
		"POST /add HTTP/1.1\r\nHost: shop\r\nTransfer-Encoding: Chunked\r\n\r\n3\r\nmil\r\n1\r\nk\r\n00\r\nA: b\r\n\r\n":          "milk",
		"POST /add HTTP/1.1\r\nHost: shop\r\nTransfer-Encoding: chunked\r\n\r\nA;name=x\r\n0123456789\r\n0\r\n\r\n":               "0123456789",
		"POST /add HTTP/1.1\r\nHost: shop\r\nContent-Length: 1048576\r\n\r\n" + strings.Repeat("x", 1<<20):                        strings.Repeat("x", 1<<20),
		"POST /add HTTP/1.1\r\nHost: shop\r\nX: " + strings.Repeat("x", 16<<10-60) + "\r\nContent-Length: 0" + "\r\n\r\n" + "GET": "",
	} {
		for _, lump := range []int{1, 7, 4096, 1 << 20} {
			if lump == 1 && len(text) > 50_000 {
				continue
			}
			req, err := next(text, lump)
			if err != nil || string(req.Body) != want {
				t.Errorf("%.80q in lumps of %d: got %v, %v", text, lump, req, err)
			}
		}
	}
}

// Every rule once. Most of them are there because two servers could understand
// such a request in two ways.
func TestRefusals(t *testing.T) {
	const post = "POST /add HTTP/1.1\r\nHost: shop\r\n"
	const chunked = post + "Transfer-Encoding: chunked\r\n\r\n"
	for _, c := range []struct {
		why, text string
		want      Refusal
	}{
		{"no request at all", "hello\r\n\r\n", 400},
		{"no version", "GET /list\r\n\r\n", 400},
		{"two blanks", "GET  /list HTTP/1.1\r\nHost: shop\r\n\r\n", 400},
		{"an unknown method", "BREW /list HTTP/1.1\r\nHost: shop\r\n\r\n", 501},
		{"an unknown version", "GET /list HTTP/3.0\r\nHost: shop\r\n\r\n", 505},
		{"a line that ends with \\n only", "GET /list HTTP/1.1\nHost: shop\n\n", 400},
		{"no Host", "GET /list HTTP/1.1\r\n\r\n", 400},
		{"two Hosts", "GET /list HTTP/1.1\r\nHost: shop\r\nHost: bank\r\n\r\n", 400},
		{"a header without a colon", "GET /list HTTP/1.1\r\nHost: shop\r\nwhat\r\n\r\n", 400},
		{"a blank before the colon", "GET /list HTTP/1.1\r\nHost : shop\r\n\r\n", 400},
		{"a header that goes on in the next line", "GET /list HTTP/1.1\r\nHost: shop\r\nA: b\r\n c\r\n\r\n", 400},
		{"a zero byte", "GET /list HTTP/1.1\r\nHost: sh\x00op\r\n\r\n", 400},
		{"an address of 20 KB", "GET /" + strings.Repeat("a", 20<<10) + " HTTP/1.1\r\nHost: shop\r\n\r\n", 414},
		{"a header of 20 KB", "GET /list HTTP/1.1\r\nHost: shop\r\nA: " + strings.Repeat("a", 20<<10) + "\r\n\r\n", 431},
		{"2,000 short headers", "GET /list HTTP/1.1\r\nHost: shop\r\n" + strings.Repeat("a: b\r\n", 3000) + "\r\n", 431},

		{"a length with a plus", post + "Content-Length: +4\r\n\r\nmilk", 400},
		{"a length below zero", post + "Content-Length: -4\r\n\r\nmilk", 400},
		{"a length that is no number", post + "Content-Length: four\r\n\r\nmilk", 400},
		{"no length in the length", post + "Content-Length:\r\n\r\nmilk", 400},
		{"two lengths", post + "Content-Length: 4\r\nContent-Length: 5\r\n\r\nmilk!", 400},
		{"a length and chunks", post + "Content-Length: 4\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n", 400},
		{"chunks in HTTP/1.0", "POST /add HTTP/1.0\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n", 400},
		{"a coding that we don't know", post + "Transfer-Encoding: gzip, chunked\r\n\r\n", 501},
		{"one byte too much", post + "Content-Length: 1048577\r\n\r\n", 413},
		{"4 exabytes", post + "Content-Length: 4611686018427387904\r\n\r\n", 413},
		{"a length that fits into no number", post + "Content-Length: 99999999999999999999999\r\n\r\n", 413},

		{"a chunk without a length", chunked + "milk\r\n0\r\n\r\n", 400},
		{"a chunk with a plus", chunked + "+4\r\nmilk\r\n0\r\n\r\n", 400},
		{"a chunk that is longer than it says", chunked + "3\r\nmilk\r\n0\r\n\r\n", 400},
		{"a chunk line with \\n only", chunked + "4\nmilk\r\n0\r\n\r\n", 400},
		{"chunks that are too much together", chunked + strings.Repeat("20000\r\n"+strings.Repeat("x", 0x20000)+"\r\n", 9), 413},
		{"a chunk of 4 GB", chunked + "ffffffff\r\n", 413},
	} {
		req, err := next(c.text, 4096)
		var got Refusal
		if !errors.As(err, &got) || got != c.want {
			t.Errorf("%s: got %v, %v, want %d", c.why, req, err, c.want)
		}
	}
}

// Whoever hangs up in the middle of a request gets no answer, and what is there
// of the request does not run.
func TestHalfARequest(t *testing.T) {
	whole := "POST /add HTTP/1.1\r\nHost: shop\r\nContent-Length: 4\r\n\r\nmilk"
	for n := range len(whole) {
		req, err := next(whole[:n], 4096)
		var refused Refusal
		if err == nil || errors.As(err, &refused) {
			t.Errorf("%q: got %v, %v", whole[:n], req, err)
		}
	}
}

// client sends its text to a server, one piece every `pause`. It gives back what
// it got, and how long the connection was open.
func client(t *testing.T, pause time.Duration, pieces ...string) (string, time.Duration) {
	t.Helper()
	here, there := net.Pipe()
	begin := time.Now()
	go New((&list.List{}).Handle, Default).Serve(there)
	sent := make(chan struct{})
	go func() {
		defer close(sent)
		for _, piece := range pieces {
			if _, err := io.WriteString(here, piece); err != nil {
				return
			}
			time.Sleep(pause)
		}
	}()
	got, _ := io.ReadAll(here)
	after := time.Since(begin)
	here.Close()
	<-sent // the sender ends before the test does
	return string(got), after
}

func TestTimes(t *testing.T) {
	slowHeaders := []string{"GET /list HTTP/1.1\r\n"}
	for i := range 100 {
		slowHeaders = append(slowHeaders, fmt.Sprintf("X-%d: y\r\n", i))
	}
	slowBody := []string{"POST /add HTTP/1.1\r\nHost: shop\r\nContent-Length: 100\r\n\r\n"}
	for range 100 {
		slowBody = append(slowBody, "x")
	}
	for _, c := range []struct {
		name   string
		pieces []string
		status string
		after  time.Duration
	}{
		{"says nothing", nil, "", 5 * time.Second},
		{"half a line, then nothing", []string{"GET /li"}, "408", 5 * time.Second},
		{"a header every second", slowHeaders, "408", 5 * time.Second},
		{"one letter of the body every second", slowBody, "408", 30 * time.Second},
		{"one good request, then nothing", []string{"GET /list HTTP/1.1\r\nHost: shop\r\n\r\n"}, "200", 5 * time.Second},
	} {
		t.Run(c.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				got, after := client(t, time.Second, c.pieces...)
				status := ""
				if len(got) > 12 {
					status = got[9:12]
				}
				if status != c.status || after != c.after {
					t.Errorf("got %q after %v, want %s after %v", got, after, c.status, c.after)
				}
			})
		})
	}
}

// Somebody who thinks for four seconds before every request, and then needs four
// for the request itself, does nothing wrong.
func TestAPauseIsNotPartOfTheRequest(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		got, _ := client(t, 4*time.Second,
			"GET /list HTTP/1.1\r\nHost: shop\r\n\r\n",
			"GET /list HTTP/1.1\r\n", "Host: shop\r\n\r\n",
			"GET /list HTTP/1.1\r\n", "Host: shop\r\nConnection: close\r\n\r\n")
		if n := strings.Count(got, "200 OK"); n != 3 {
			t.Errorf("%d of 3 answers:\n%s", n, got)
		}
	})
}

// A client that does not fetch its answer cannot hold its place either.
func TestAClientThatDoesNotRead(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		here, there := net.Pipe()
		go io.WriteString(here, "GET /list HTTP/1.1\r\nHost: shop\r\n\r\n")
		begin := time.Now()
		New((&list.List{}).Handle, Default).Serve(there)
		if took := time.Since(begin); took != WriteTime {
			t.Errorf("the server is free after %v, want %v", took, WriteTime)
		}
	})
}

// A client that is still sending must be able to read why nobody wants its
// upload. Only a real connection shows this.
func TestARefusalArrives(t *testing.T) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	server := New((&list.List{}).Handle, Default)
	go http1.Listen(l, 10, server.Serve)
	for range 20 {
		conn, err := net.Dial("tcp", l.Addr().String())
		if err != nil {
			t.Fatal(err)
		}
		go func() {
			io.WriteString(conn, "POST /add HTTP/1.1\r\nHost: shop\r\nContent-Length: 5000000\r\n\r\n")
			io.WriteString(conn, strings.Repeat("x", 5_000_000))
		}()
		time.Sleep(time.Millisecond)
		start := make([]byte, 12)
		_, err = io.ReadFull(conn, start)
		conn.Close()
		if string(start) != "HTTP/1.1 413" {
			t.Fatalf("got %q, %v", start, err)
		}
	}
}

// office is a handler that takes as many seconds as the path says.
type office struct{}

func (office) handle(req *http1.Request) http1.Response {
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

// Who reads "Connection: close" does not read any further. So only the last
// answer may say it.
func TestOnlyTheLastAnswerSaysClose(t *testing.T) {
	const three = 3
	for name, end := range map[string]string{
		"the client says so":        ask("GET", "/2", "Connection: close\r\n"),
		"the client says no more":   ask("GET", "/2"),
		"the client says nonsense":  ask("GET", "/2") + "nonsense\r\n\r\n",
		"the client wants too much": ask("GET", "/2") + ask("POST", "/2", "Content-Length: 5000000\r\n"),
	} {
		synctest.Test(t, func(t *testing.T) {
			got := send(New((&office{}).handle, Default), ask("GET", "/1")+ask("GET", "/7")+end)
			first, _, _ := strings.Cut(got, "Connection: close")
			after := got[len(first):]
			if n := strings.Count(first, "200 OK"); n != three || strings.Contains(after, "HTTP/1.1") {
				t.Errorf("%s: %d answers up to \"close\", then %q", name, n, after)
			}
		})
	}
}
