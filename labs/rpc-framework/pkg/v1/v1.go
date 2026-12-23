// Package v1 puts the length of a message in front of it.
//
//	┌───────────┬─────────────────────┐
//	│ length(4) │ body (length bytes) │
//	└───────────┴─────────────────────┘
//
// The reader takes four bytes, knows how many follow, and reads exactly those.
// In which lumps they arrive does not matter any more.
//
// Two problems are left. Both come from replies that do not say whose they are:
//
//   - Only one call can be under way. A slow one keeps all the others waiting.
//   - When a caller gives up, its reply still arrives. The next caller takes it.
//
// v2 gives every call a number.
package v1

import (
	"context"
	"encoding/binary"
	"io"
	"net"
	"sync"

	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/rpc"
)

const headerSize = 4

func writeFrame(w io.Writer, body []byte) error {
	frame := make([]byte, headerSize+len(body))
	size := uint32(len(body))
	binary.BigEndian.PutUint32(frame, size)
	copy(frame[headerSize:], body)
	_, err := w.Write(frame)
	return err
}

// readFrame returns one whole message. ReadFull is the word that matters: it
// goes on reading until all the bytes are there. A plain Read takes what comes.
func readFrame(r io.Reader) ([]byte, error) {
	header := make([]byte, headerSize)
	_, err := io.ReadFull(r, header)
	if err != nil {
		return nil, err
	}
	size := binary.BigEndian.Uint32(header)
	if size > rpc.MaxBody {
		return nil, rpc.ErrTooBig
	}
	body := make([]byte, size)
	_, err = io.ReadFull(r, body)
	return body, err
}

// Serve answers the calls of one connection, one after the other.
func Serve(conn net.Conn, service rpc.Service) error {
	defer conn.Close()
	ctx := context.Background()
	for {
		request, err := readFrame(conn)
		if err != nil {
			return err
		}
		reply := service.Answer(ctx, request)
		if err := writeFrame(conn, reply); err != nil {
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

// Exchange sends a request and reads the next reply. It hopes that this is the
// reply to its own request.
func (w *Wire) Exchange(ctx context.Context, request []byte) ([]byte, error) {
	w.turn.Lock()
	defer w.turn.Unlock()
	end, _ := ctx.Deadline() // none is the zero time, and that means no limit
	w.conn.SetDeadline(end)

	err := writeFrame(w.conn, request)
	if err != nil {
		return nil, err
	}
	return readFrame(w.conn)
}

func (w *Wire) Close() error { return w.conn.Close() }
