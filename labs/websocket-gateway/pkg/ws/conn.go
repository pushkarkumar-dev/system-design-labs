package ws

import (
	"bufio"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"time"
	"unicode/utf8"
)

// Conn is the server's end of a WebSocket.
//
// One goroutine may read. Any number of them may write.
type Conn struct {
	conn    net.Conn
	in      *bufio.Reader
	silence time.Duration
}

// HangUpAfter ends the connection when the other side is silent for this long.
// Every frame is a sign of life, also the answer to a ping. Call it before Read.
func (c *Conn) HangUpAfter(silence time.Duration) { c.silence = silence }

func (c *Conn) Write(message []byte) error { return writeFrame(c.conn, text, message) }
func (c *Conn) Ping() error                { return writeFrame(c.conn, ping, nil) }
func (c *Conn) Close() error               { return c.conn.Close() }

// Read returns the next message. It answers pings and goodbyes on the way. When
// a frame breaks the rules, the other side hears why, and the connection is over.
func (c *Conn) Read() (string, error) {
	message, err := c.read()
	if err == nil && !utf8.Valid(message) {
		err = refusal{1007, "this is not text"}
	}
	var r refusal
	if errors.As(err, &r) {
		reason := binary.BigEndian.AppendUint16(nil, r.code)
		writeFrame(c.conn, hangUp, append(reason, r.why...))
	}
	return string(message), err
}

// read puts a message together. It may come in several pieces, and a ping may
// come between two of them.
func (c *Conn) read() ([]byte, error) {
	var message []byte
	open := false // is a message under way?
	for {
		if c.silence > 0 {
			// For reading and for writing: a phone that takes nothing from its
			// line could keep us waiting at a pong for ever.
			c.conn.SetDeadline(time.Now().Add(c.silence))
		}
		f, err := ReadFrame(c.in)
		if err != nil {
			return nil, err
		}
		if !f.Masked {
			return nil, refusal{1002, "a client has to mask its frames"}
		}
		if f.Kind >= hangUp && (!f.Last || len(f.Body) > 125) {
			return nil, refusal{1002, "a control frame has to be short and whole"}
		}

		switch f.Kind {
		case ping:
			if err := writeFrame(c.conn, pong, f.Body); err != nil {
				return nil, err
			}
			continue
		case pong:
			continue
		case hangUp:
			writeFrame(c.conn, hangUp, f.Body) // say goodbye too
			return nil, io.EOF
		case text, more:
			if open != (f.Kind == more) {
				return nil, refusal{1002, "the pieces of a message are out of order"}
			}
		default:
			return nil, refusal{1003, "only text is spoken here"}
		}

		open = true
		message = append(message, f.Body...)
		if len(message) > MaxMessage {
			return nil, refusal{1009, "the message is too long"}
		}
		if f.Last {
			return message, nil
		}
	}
}
