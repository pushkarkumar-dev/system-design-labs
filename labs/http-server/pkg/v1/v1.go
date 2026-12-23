// Package v1 answers many requests on one connection: HTTP/1.1.
//
// The next request starts right behind the body of the last one. So the server
// has to know where a body ends, to the byte. The client says it in a header:
// Content-Length.
//
// A client that has many questions still asks one, waits for the answer, and
// asks the next one. v2 takes them all at once.
//
// v1 believes everything that a client says, and so does v2:
//
//   - Who says that a body has 4 exabytes ends the server, for everybody.
//   - Who sends its headers very slowly keeps its place for ever.
//   - Who gives two different lengths can hide one request inside another.
//
// v3 checks all of it.
package v1

import (
	"bufio"
	"io"
	"net"
	"strconv"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/http1"
)

type Server struct{ Handle http1.Handler }

// Serve answers one request after the other, until the client is done.
func (s *Server) Serve(conn net.Conn) {
	in := bufio.NewReader(conn)
	for {
		req, err := Read(in)
		if err != nil {
			return
		}
		answer := s.Handle(req)
		http1.Write(conn, req, answer, req.KeepAlive())
		if !req.KeepAlive() {
			return
		}
	}
}

// Read takes exactly one request from the connection.
func Read(in *bufio.Reader) (*http1.Request, error) {
	req, err := http1.ReadHead(in)
	if err != nil {
		return nil, err
	}
	said := req.Header["content-length"]
	length, _ := strconv.Atoi(said) // no header, no body
	req.Body = make([]byte, length)
	_, err = io.ReadFull(in, req.Body)
	return req, err
}
