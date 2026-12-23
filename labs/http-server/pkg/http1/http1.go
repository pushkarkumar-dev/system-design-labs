// Package http1 has what all versions of the server share: the shape of a
// request and of an answer, and the loop that takes connections in.
package http1

import (
	"bufio"
	"fmt"
	"io"
	"net"
	"net/http"
	"slices"
	"strings"
	"sync"
)

// Request is what a handler gets.
type Request struct {
	Method  string
	Path    string
	Version string            // "HTTP/1.0" or "HTTP/1.1"
	Header  map[string]string // the names are in small letters
	Body    []byte
}

// KeepAlive tells whether the client wants to go on with this connection. That
// is normal since HTTP/1.1.
func (r *Request) KeepAlive() bool {
	words := strings.Split(strings.ToLower(r.Header["connection"]), ",")
	for i := range words {
		words[i] = strings.TrimSpace(words[i])
	}
	if r.Version == "HTTP/1.0" {
		return slices.Contains(words, "keep-alive")
	}
	return !slices.Contains(words, "close")
}

// Safe requests change nothing. So they may run in any order.
func (r *Request) Safe() bool { return r.Method == "GET" || r.Method == "HEAD" }

type Response struct {
	Status int
	Body   string
}

type Handler func(*Request) Response

// Write sends an answer. Its length tells the client where it ends, so the
// connection can stay open. Everything goes out in one write, in one packet if
// it is short.
func Write(w io.Writer, req *Request, answer Response, keepAlive bool) error {
	connection := "close"
	if keepAlive {
		connection = "keep-alive"
	}
	text := fmt.Sprintf("HTTP/1.1 %d %s\r\n", answer.Status, http.StatusText(answer.Status)) +
		fmt.Sprintf("Content-Length: %d\r\n", len(answer.Body)) +
		fmt.Sprintf("Connection: %s\r\n\r\n", connection)
	if req.Method != "HEAD" { // HEAD asks only how long the body would be
		text += answer.Body
	}
	_, err := io.WriteString(w, text)
	return err
}

// ReadHead reads the first line and the headers, up to the blank line. It
// believes everything and waits as long as it takes. v2 has a reader of its own.
func ReadHead(in *bufio.Reader) (*Request, error) {
	first, err := readLine(in)
	if err != nil {
		return nil, err
	}
	parts := strings.Split(first, " ")
	if len(parts) != 3 {
		return nil, fmt.Errorf("this is not a request: %q", first)
	}
	req := &Request{Method: parts[0], Path: parts[1], Version: parts[2], Header: map[string]string{}}
	for {
		line, err := readLine(in)
		if err != nil {
			return nil, err
		}
		if line == "" { // the blank line
			return req, nil
		}
		name, value, _ := strings.Cut(line, ":")
		req.Header[strings.ToLower(name)] = strings.TrimSpace(value)
	}
}

func readLine(in *bufio.Reader) (string, error) {
	line, err := in.ReadString('\n')
	return strings.TrimRight(line, "\r\n"), err
}

// Listen hands every connection to `serve`, at most `places` at the same time.
// The others wait outside. Every server has such a limit: a connection is an
// open file, and a process may have only so many of them.
//
// It comes back when the listener is closed and all connections are over.
func Listen(l net.Listener, places int, serve func(net.Conn)) error {
	free := make(chan struct{}, places)
	var open sync.WaitGroup
	defer open.Wait()
	for {
		free <- struct{}{}
		conn, err := l.Accept()
		if err != nil {
			return err
		}
		open.Add(1)
		go func() {
			defer func() { <-free; open.Done() }()
			defer conn.Close()
			serve(conn)
		}()
	}
}
