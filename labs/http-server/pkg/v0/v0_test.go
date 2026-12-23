package v0

import (
	"io"
	"net"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/http1"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/list"
)

// The body ends where the connection ends.
func TestOneRequestOneConnection(t *testing.T) {
	for ask, want := range map[string]string{
		"GET /list HTTP/1.0\r\n\r\n":                           "HTTP/1.0 200 OK\r\n\r\n",
		"GET /nothing HTTP/1.0\r\n\r\n":                        "HTTP/1.0 404 Not Found\r\n\r\nthere is no /nothing",
		"POST /add HTTP/1.0\r\nContent-Length: 4\r\n\r\nmilk":  "HTTP/1.0 501 Not Implemented\r\n\r\nonly GET works here",
		"GET /list HTTP/1.0\r\n\r\nGET /list HTTP/1.0\r\n\r\n": "HTTP/1.0 200 OK\r\n\r\n", // the second one is lost
		"hello\r\n\r\n": "", // not a request at all
	} {
		here, there := net.Pipe()
		shop := &list.List{}
		go (&Server{Handle: http1.Handler(shop.Handle)}).Serve(there)
		go io.WriteString(here, ask)
		got, err := io.ReadAll(here)
		if string(got) != want || err != nil {
			t.Errorf("%q: got %q, %v, want %q", ask, got, err, want)
		}
		here.Close()
	}
}
