// Package v3 is v2 with a reader that does not trust the client.
//
//   - A request has limits: 5 seconds and 16 KB for the head, 30 seconds and
//     1 MB for the body. The time is for all of it, however it arrives.
//   - It may say only once where its body ends.
//   - Whoever breaks a rule hears which one, and the connection is over. Nobody
//     can know where the next request would start.
//
// The reader is in reader.go. Working on many requests at once, in order, is
// v2's part.
package v3

import (
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/http1"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/v2"
)

// WriteTime is how long a client may take to fetch its answer.
const WriteTime = 10 * time.Second

func New(handle http1.Handler, limits Limits) *v2.Server {
	s := v2.New(handle)
	s.Open = func(conn net.Conn) v2.Requests { return NewReader(conn, limits) }
	s.Refuse = Refuse
	s.HangUp = HangUp
	s.WriteTime = WriteTime
	return s
}

// Refuse tells the client what was wrong. When it has hung up, there is nobody
// to tell.
func Refuse(conn net.Conn, err error) {
	var status Refusal
	if errors.Is(err, os.ErrDeadlineExceeded) {
		status = http.StatusRequestTimeout
	} else if !errors.As(err, &status) {
		return
	}
	conn.SetWriteDeadline(time.Now().Add(WriteTime))
	http1.Write(conn, &http1.Request{}, http1.Response{Status: int(status), Body: status.Error()}, false)
}

// HangUp closes a connection so that the client can still read its last answer.
// If we just closed while it is still sending, its system would hear "nobody is
// here", and throw the answer away unread.
func HangUp(conn net.Conn) {
	if half, ok := conn.(interface{ CloseWrite() error }); ok {
		half.CloseWrite()
		conn.SetReadDeadline(time.Now().Add(500 * time.Millisecond))
		io.Copy(io.Discard, conn)
	}
	conn.Close()
}
