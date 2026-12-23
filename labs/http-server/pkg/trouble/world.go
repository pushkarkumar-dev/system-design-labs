// Package trouble puts the server behind a slow network and lets things go
// wrong there. The tests and the demo use it.
package trouble

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"sync"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/http1"
)

// World is a server and the network in front of it. The network is in memory,
// and everything takes its time on the way.
type World struct {
	Way time.Duration // from one side to the other

	outside chan net.Conn // connections that wait for a place
	ending  chan struct{}
	Ended   chan struct{} // closed when the last connection is over

	mu    sync.Mutex
	conns []net.Conn
	died  any
	dies  bool // true: a panic really ends the process
}

func NewWorld(way time.Duration, places int, serve func(net.Conn)) *World {
	w := &World{
		Way:     way,
		outside: make(chan net.Conn, 100),
		ending:  make(chan struct{}),
		Ended:   make(chan struct{}),
	}
	go func() {
		http1.Listen(w, places, func(conn net.Conn) {
			defer w.die()
			serve(conn)
		})
		close(w.Ended)
	}()
	return w
}

// die: a panic that nobody catches ends the whole process, and with it all the
// connections of all the others. A test cannot let its own process end, so it
// does the same by hand.
func (w *World) die() {
	if w.dies {
		return
	}
	if p := recover(); p != nil {
		w.mu.Lock()
		w.died = p
		w.mu.Unlock()
		w.Kill()
	}
}

func (w *World) Died() any {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.died
}

// Kill is the end of a process without a warning.
func (w *World) Kill() {
	w.Close()
	w.mu.Lock()
	defer w.mu.Unlock()
	for _, c := range w.conns {
		c.Close()
	}
}

// For the server the world is a net.Listener.

func (w *World) Accept() (net.Conn, error) {
	select {
	case conn := <-w.outside:
		return conn, nil
	case <-w.ending:
		return nil, net.ErrClosed
	}
}

func (w *World) Close() error {
	w.mu.Lock()
	defer w.mu.Unlock()
	select {
	case <-w.ending:
	default:
		close(w.ending)
	}
	return nil
}

func (w *World) Addr() net.Addr { return &net.IPAddr{} }

// Client is a browser that we write by hand.
type Client struct {
	Conn net.Conn
	in   *bufio.Reader
}

// Dial opens a connection. The greeting of TCP goes there and back before the
// client may say anything.
func (w *World) Dial() *Client {
	time.Sleep(2 * w.Way)
	client, a := net.Pipe()
	b, server := net.Pipe()
	go carry(a, b, w.Way)
	go carry(b, a, w.Way)
	w.mu.Lock()
	w.conns = append(w.conns, server)
	w.mu.Unlock()
	w.outside <- server
	return &Client{Conn: client, in: bufio.NewReader(client)}
}

// DialContext is Dial for the client of the standard library.
func (w *World) DialContext(context.Context, string, string) (net.Conn, error) {
	return w.Dial().Conn, nil
}

// carry brings bytes from one side to the other.
func carry(from, to net.Conn, way time.Duration) {
	type piece struct {
		arrives time.Time
		bytes   []byte
	}
	road := make(chan piece, 10_000)
	go func() {
		defer close(road)
		for {
			buf := make([]byte, 4096)
			n, err := from.Read(buf)
			road <- piece{time.Now().Add(way), buf[:n]}
			if err != nil {
				return
			}
		}
	}()
	for p := range road {
		time.Sleep(time.Until(p.arrives))
		if len(p.bytes) > 0 {
			to.Write(p.bytes)
		}
	}
	to.Close()
}

func (c *Client) Send(text string) error {
	_, err := io.WriteString(c.Conn, text)
	return err
}

func (c *Client) Get(path string) error {
	return c.Send("GET " + path + " HTTP/1.1\r\nHost: shop\r\n\r\n")
}

func (c *Client) Post(path, body string) error {
	return c.Send(fmt.Sprintf("POST %s HTTP/1.1\r\nHost: shop\r\nContent-Length: %d\r\n\r\n%s", path, len(body), body))
}

// Answer is the next answer in one line, such as "200 picture 3".
func (c *Client) Answer() string {
	answer, err := http.ReadResponse(c.in, nil)
	if err != nil {
		if errors.Is(err, io.ErrUnexpectedEOF) || errors.Is(err, io.EOF) {
			return "no answer, closed"
		}
		return "no answer"
	}
	body, _ := io.ReadAll(answer.Body)
	return fmt.Sprintf("%d %s", answer.StatusCode, body)
}

// Wait is how long the client waits for its answers, from now on.
func (c *Client) Wait(patience time.Duration) { c.Conn.SetReadDeadline(time.Now().Add(patience)) }

func (c *Client) Close() { c.Conn.Close() }
