package v1

import (
	"io"
	"net"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/list"
)

// Three requests on one connection. The length says where one answer ends and
// the next one starts.
func TestManyRequestsOnOneConnection(t *testing.T) {
	here, there := net.Pipe()
	go func() {
		(&Server{Handle: (&list.List{}).Handle}).Serve(there)
		there.Close()
	}()
	go io.WriteString(here, ""+
		"POST /add HTTP/1.1\r\nHost: shop\r\nContent-Length: 4\r\n\r\nmilk"+
		"HEAD /list HTTP/1.1\r\nHost: shop\r\n\r\n"+
		"GET /list HTTP/1.1\r\nHost: shop\r\nConnection: close\r\n\r\n")
	got, _ := io.ReadAll(here)
	want := "HTTP/1.1 200 OK\r\nContent-Length: 10\r\nConnection: keep-alive\r\n\r\nadded milk" +
		"HTTP/1.1 200 OK\r\nContent-Length: 4\r\nConnection: keep-alive\r\n\r\n" +
		"HTTP/1.1 200 OK\r\nContent-Length: 4\r\nConnection: close\r\n\r\nmilk"
	if string(got) != want {
		t.Errorf("got\n%s\nwant\n%s", got, want)
	}
}

// A length that is one too small: the last letter of the body becomes the first
// letter of the next request.
func TestALengthThatIsWrong(t *testing.T) {
	here, there := net.Pipe()
	go func() {
		(&Server{Handle: (&list.List{}).Handle}).Serve(there)
		there.Close()
	}()
	go io.WriteString(here, ""+
		"POST /add HTTP/1.1\r\nContent-Length: 4\r\n\r\ncakes"+
		"GET /list HTTP/1.1\r\nConnection: close\r\n\r\n")
	got, _ := io.ReadAll(here)
	want := "HTTP/1.1 200 OK\r\nContent-Length: 10\r\nConnection: keep-alive\r\n\r\nadded cake" +
		"HTTP/1.1 405 Method Not Allowed\r\nContent-Length: 23\r\nConnection: close\r\n\r\nsGET does not work here"
	if string(got) != want {
		t.Errorf("got\n%s\nwant\n%s", got, want)
	}
}
