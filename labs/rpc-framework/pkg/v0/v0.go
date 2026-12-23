// Package v0 is the first try: one write is one message, and one read gets it.
//
// It passes every short test, because a short message usually arrives in one
// piece. But TCP does not know messages. It is a stream of bytes: it keeps
// their order, and it may hand them over in lumps of any size. When half a
// message arrives, v0 takes it for a whole one. The other half stays in the
// connection, and the next call is out of step too.
//
// v1 puts the length of a message in front of it.
package v0

import (
	"context"
	"net"
	"sync"

	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/rpc"
)

const bufferSize = 4096

// Serve answers the calls of one connection, one after the other.
func Serve(conn net.Conn, service rpc.Service) error {
	defer conn.Close()
	ctx := context.Background()
	buf := make([]byte, bufferSize)
	for {
		n, err := conn.Read(buf)
		if err != nil {
			return err
		}
		reply := service.Answer(ctx, buf[:n])
		if _, err := conn.Write(reply); err != nil {
			return err
		}
	}
}

// Wire is the caller's end of the connection.
type Wire struct {
	conn net.Conn
	turn sync.Mutex // one call at a time
}

func NewClient(conn net.Conn) rpc.Client {
	return rpc.Client{Wire: &Wire{conn: conn}}
}

// Exchange sends a request and takes what one read brings for the reply.
func (w *Wire) Exchange(ctx context.Context, request []byte) ([]byte, error) {
	w.turn.Lock()
	defer w.turn.Unlock()
	end, _ := ctx.Deadline() // none is the zero time, and that means no limit
	w.conn.SetDeadline(end)

	_, err := w.conn.Write(request)
	if err != nil {
		return nil, err
	}
	reply := make([]byte, bufferSize)
	n, err := w.conn.Read(reply)
	return reply[:n], err
}

func (w *Wire) Close() error { return w.conn.Close() }
