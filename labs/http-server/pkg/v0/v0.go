// Package v0 answers one request on every connection: HTTP/1.0.
//
// HTTP is text. A request is one line, then headers, then a blank line. The
// answer looks the same, with the body behind the blank line. Where does the
// body end? Where the connection ends. That is simple, and it always works.
//
// The price: every request needs a new connection. To open one, a message goes
// to the server and back before the client may say what it wants. A page with
// ten pictures pays that ten times.
//
// v1 says how long the body is, and keeps the connection.
package v0

import (
	"bufio"
	"fmt"
	"net"
	"net/http"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/http1"
)

type Server struct{ Handle http1.Handler }

// Serve reads one request, answers it and closes the connection.
func (s *Server) Serve(conn net.Conn) {
	defer conn.Close() // for the client this is the end of the body
	req, err := http1.ReadHead(bufio.NewReader(conn))
	if err != nil {
		return
	}
	answer := http1.Response{Status: 501, Body: "only GET works here"}
	if req.Method == "GET" { // it has no body
		answer = s.Handle(req)
	}
	fmt.Fprintf(conn, "HTTP/1.0 %d %s\r\n\r\n%s",
		answer.Status, http.StatusText(answer.Status), answer.Body)
}
