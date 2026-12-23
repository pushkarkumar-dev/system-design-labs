package ws

import (
	"bufio"
	"crypto/rand"
	"encoding/base64"
	"encoding/binary"
	"fmt"
	"io"
	"net"
	"net/http"
)

// Client is the other end, for the demo and the tests.
//
// A client has to mask what it sends, with a new random key for every frame.
// That way a page in a browser cannot choose the bytes on the wire. Without the
// mask it could write bytes that an old proxy takes for an HTTP answer and puts
// into its cache, for everybody.
type Client struct {
	conn net.Conn
	in   *bufio.Reader
}

// Dial does the handshake on an open connection. When the server says no, its
// status is in the error.
func Dial(conn net.Conn, path string) (*Client, error) {
	key := base64.StdEncoding.EncodeToString(random(16))
	_, err := fmt.Fprintf(conn, "GET %s HTTP/1.1\r\nHost: gateway\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"+
		"Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n", path, key)
	if err != nil {
		return nil, err
	}
	in := bufio.NewReader(conn)
	answer, err := http.ReadResponse(in, nil)
	if err != nil {
		return nil, err
	}
	if answer.StatusCode != http.StatusSwitchingProtocols {
		return nil, fmt.Errorf("the gateway says %s", answer.Status)
	}
	if answer.Header.Get("Sec-WebSocket-Accept") != Accept(key) {
		return nil, fmt.Errorf("the other side does not speak WebSocket")
	}
	return &Client{conn: conn, in: in}, nil
}

// Say sends a message.
func (c *Client) Say(message string) error { return c.send(text, []byte(message)) }

// Goodbye ends the connection politely.
func (c *Client) Goodbye() error { return c.send(hangUp, binary.BigEndian.AppendUint16(nil, 1000)) }

// Read returns the next message. It answers pings on the way.
func (c *Client) Read() (string, error) {
	for {
		f, err := ReadFrame(c.in)
		if err != nil {
			return "", err
		}
		switch f.Kind {
		case text:
			return string(f.Body), nil
		case ping:
			if err := c.send(pong, f.Body); err != nil {
				return "", err
			}
		case hangUp:
			if len(f.Body) < 2 {
				return "", io.EOF
			}
			return "", fmt.Errorf("the gateway hangs up: %d %s", binary.BigEndian.Uint16(f.Body), f.Body[2:])
		}
	}
}

func (c *Client) send(kind byte, body []byte) error {
	mask := random(4)
	frame := append(head(kind, len(body), 0x80), mask...)
	for i, b := range body {
		frame = append(frame, b^mask[i%4])
	}
	_, err := c.conn.Write(frame)
	return err
}

func random(size int) []byte {
	b := make([]byte, size)
	rand.Read(b)
	return b
}
