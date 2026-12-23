package httpserver_test

import (
	"bufio"
	"io"
	"net"
	"net/http"
	"strings"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/http1"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/list"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/trouble"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/v3"
)

const get = "GET /list HTTP/1.1\r\nHost: shop\r\n\r\n"

func serve(b *testing.B, version trouble.Version) string {
	shop := &list.List{}
	handle, _ := version.New(shop.Handle, v3.Default)
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		b.Fatal(err)
	}
	b.Cleanup(func() { l.Close() })
	go http1.Listen(l, 1000, handle)
	return l.Addr().String()
}

func dial(b *testing.B, addr string) (net.Conn, *bufio.Reader) {
	conn, err := net.Dial("tcp", addr)
	if err != nil {
		b.Fatal(err)
	}
	return conn, bufio.NewReader(conn)
}

// fetch reads one whole answer.
func fetch(b *testing.B, in *bufio.Reader) {
	answer, err := http.ReadResponse(in, nil)
	if err != nil {
		b.Fatal(err)
	}
	if _, err := io.Copy(io.Discard, answer.Body); err != nil || answer.StatusCode != 200 {
		b.Fatal(answer.Status, err)
	}
}

// BenchmarkGet is one request, then its answer. v0 needs a new connection every
// time. Its closed connections stay in the system's list for a while, so a long
// run can use up all the ports of this machine: keep -benchtime small.
func BenchmarkGet(b *testing.B) {
	for _, version := range trouble.Versions {
		b.Run(version.Name, func(b *testing.B) {
			addr := serve(b, version)
			if version.Name == "v0" {
				for b.Loop() {
					conn, in := dial(b, addr)
					io.WriteString(conn, get)
					fetch(b, in)
					conn.Close()
				}
				return
			}
			conn, in := dial(b, addr)
			defer conn.Close()
			for b.Loop() {
				io.WriteString(conn, get)
				fetch(b, in)
			}
		})
	}
}

// BenchmarkTenAtOnce sends ten requests in one write and reads ten answers. The
// time is for all ten.
func BenchmarkTenAtOnce(b *testing.B) {
	for _, version := range trouble.Versions[1:] {
		b.Run(version.Name, func(b *testing.B) {
			conn, in := dial(b, serve(b, version))
			defer conn.Close()
			ten := strings.Repeat(get, 10)
			for b.Loop() {
				io.WriteString(conn, ten)
				for range 10 {
					fetch(b, in)
				}
			}
		})
	}
}
