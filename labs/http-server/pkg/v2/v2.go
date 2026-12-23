// Package v2 works on many requests of one connection at once, and finishes
// them when the server has to stop.
//
// A client may send its next request without waiting for the answer. That is
// called pipelining. An HTTP/1.1 answer does not say which request it belongs
// to, so the answers have to leave in the order in which the requests came.
// Every request gets a place in a line right away, and its answer comes into
// that place later.
//
// GET changes nothing, so any number of them may run together. A POST runs
// alone: it waits for everything before it, and what comes behind it waits too.
//
// One problem stays, and HTTP/1.1 cannot solve it: an answer that is ready has
// to wait for a slow one in front of it. HTTP/2 gives every request a number.
// Then the answers may come in any order.
//
// v2 reads requests the way v1 does: it believes them. v3 is v2 with a reader
// that does not.
package v2

import (
	"bufio"
	"context"
	"io"
	"net"
	"sync"
	"sync/atomic"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/http1"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/v1"
)

// Waiting is how many requests of one connection may stand in the line.
const Waiting = 16

// Requests is where the requests of one connection come from.
type Requests interface {
	Next(context.Context) (*http1.Request, error)
}

type Server struct {
	Handle http1.Handler

	// What v3 changes. New sets them to: believe the client, wait for ever.
	Open      func(net.Conn) Requests // who reads the requests
	Refuse    func(net.Conn, error)   // what a client with a bad request hears
	HangUp    func(net.Conn)
	WriteTime time.Duration // how long a client may take to fetch an answer

	stopping context.Context
	Stop     func() // no new requests. Those that are here still get answers
}

func New(handle http1.Handler) *Server {
	s := &Server{
		Handle: handle,
		Open:   believe,
		Refuse: func(net.Conn, error) {},
		HangUp: func(conn net.Conn) { conn.Close() },
	}
	s.stopping, s.Stop = context.WithCancel(context.Background())
	return s
}

// believing reads like v1: it takes every word as it is.
type believing struct {
	conn net.Conn
	in   *bufio.Reader
}

func believe(conn net.Conn) Requests {
	return believing{conn, bufio.NewReader(conn)}
}

// Next waits for a request. The end of ctx wakes it up, when none has begun.
func (b believing) Next(ctx context.Context) (*http1.Request, error) {
	long := time.Unix(1, 0) // long ago: a read that waits ends right away
	forget := context.AfterFunc(ctx, func() { b.conn.SetReadDeadline(long) })
	_, err := b.in.Peek(1)
	if !forget() || err != nil {
		return nil, io.EOF
	}
	return v1.Read(b.in)
}

// place is the place of one request in the line.
type place struct {
	req    *http1.Request
	answer chan http1.Response
}

// Serve reads and writes at the same time, until the client is done or the
// server stops.
func (s *Server) Serve(conn net.Conn) {
	defer s.HangUp(conn)
	line := make(chan place, Waiting)
	var over atomic.Bool // true: nothing more comes into the line
	var writing sync.WaitGroup
	writing.Go(func() { s.write(conn, line, &over) })

	err := s.read(conn, line, &over)
	writing.Wait() // everybody in the line gets an answer
	s.Refuse(conn, err)
}

// read takes requests as fast as they come, and lets them work at once. When no
// more come, it closes the line.
func (s *Server) read(conn net.Conn, line chan place, over *atomic.Bool) (err error) {
	defer func() {
		over.Store(err == io.EOF)
		close(line)
	}()
	in := s.Open(conn)
	var running sync.WaitGroup
	alone := false
	for {
		req, err := in.Next(s.stopping)
		if err != nil {
			return err
		}
		if alone || !req.Safe() {
			running.Wait()
		}
		alone = !req.Safe() // a POST runs alone

		answer := make(chan http1.Response, 1)
		line <- place{req, answer} // its place, before the work begins
		running.Go(func() { answer <- s.Handle(req) })
		if !req.KeepAlive() {
			return io.EOF
		}
	}
}

// write sends the answers in the order of the line. Only the last one may say
// that the connection ends. The client does not read any further then.
func (s *Server) write(conn net.Conn, line chan place, over *atomic.Bool) {
	for p := range line {
		answer := <-p.answer
		last := over.Load() && len(line) == 0
		if s.WriteTime > 0 {
			conn.SetWriteDeadline(time.Now().Add(s.WriteTime))
		}
		err := http1.Write(conn, p.req, answer, p.req.KeepAlive() && !last)
		if err != nil {
			conn.Close() // so read ends too
		}
	}
}
