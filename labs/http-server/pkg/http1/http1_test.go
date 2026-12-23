package http1

import (
	"net"
	"testing"
	"testing/synctest"
	"time"
)

func TestWhoWantsToGoOn(t *testing.T) {
	for _, c := range []struct {
		version, connection string
		want                bool
	}{
		{"HTTP/1.1", "", true},
		{"HTTP/1.1", "close", false},
		{"HTTP/1.1", "Close", false},
		{"HTTP/1.1", "upgrade, close", false},
		{"HTTP/1.1", "Upgrade, HTTP2-Settings", true}, // Java's client says this
		{"HTTP/1.0", "", false},
		{"HTTP/1.0", "Keep-Alive", true},
	} {
		req := &Request{Version: c.version, Header: map[string]string{"connection": c.connection}}
		if req.KeepAlive() != c.want {
			t.Errorf("%s with %q: got %v", c.version, c.connection, !c.want)
		}
	}
}

// line is a listener with connections that are there already.
type line struct {
	conns chan net.Conn
	end   chan struct{}
}

func (l *line) Accept() (net.Conn, error) {
	select {
	case c := <-l.conns:
		return c, nil
	case <-l.end:
		return nil, net.ErrClosed
	}
}
func (l *line) Close() error   { close(l.end); return nil }
func (l *line) Addr() net.Addr { return nil }

// Three connections, two places, an hour of work each.
func TestPlaces(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l := &line{make(chan net.Conn, 3), make(chan struct{})}
		for range 3 {
			_, conn := net.Pipe()
			l.conns <- conn
		}
		begin := time.Now()
		ends := make(chan time.Duration, 3)
		over := make(chan struct{})
		go func() {
			Listen(l, 2, func(net.Conn) {
				time.Sleep(time.Hour)
				ends <- time.Since(begin)
			})
			close(over)
		}()
		for i, want := range []time.Duration{time.Hour, time.Hour, 2 * time.Hour} {
			if got := <-ends; got != want {
				t.Errorf("connection %d is over after %v, want %v", i, got, want)
			}
		}
		l.Close()
		<-over
	})
}

// Listen waits for the connections that are still open.
func TestListenWaitsForTheLastOne(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l := &line{make(chan net.Conn, 1), make(chan struct{})}
		_, conn := net.Pipe()
		l.conns <- conn
		begin := time.Now()
		time.AfterFunc(time.Minute, func() { l.Close() })
		Listen(l, 2, func(net.Conn) { time.Sleep(time.Hour) })
		if took := time.Since(begin); took != time.Hour {
			t.Errorf("Listen came back after %v", took)
		}
	})
}
