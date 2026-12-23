package ws

import (
	"bufio"
	"bytes"
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

// pair gives the two ends of a line that is past its handshake.
func pair() (*Conn, *Client) {
	here, there := net.Pipe()
	return &Conn{conn: there, in: bufio.NewReader(there)}, &Client{conn: here, in: bufio.NewReader(here)}
}

// raw builds a frame of a client byte by byte. Its mask is 0 0 0 0, which
// changes nothing.
func raw(first byte, body string) []byte {
	return append([]byte{first, 0x80 | byte(len(body)), 0, 0, 0, 0}, body...)
}

// The example of the RFC, section 1.3.
func TestAccept(t *testing.T) {
	if got := Accept("dGhlIHNhbXBsZSBub25jZQ=="); got != "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=" {
		t.Errorf("got %s", got)
	}
}

// The example of the RFC, section 5.7: "Hello" with the mask 37 fa 21 3d.
func TestAMaskedFrame(t *testing.T) {
	f, err := ReadFrame(bytes.NewReader([]byte{0x81, 0x85, 0x37, 0xfa, 0x21, 0x3d, 0x7f, 0x9f, 0x4d, 0x51, 0x58}))
	if string(f.Body) != "Hello" || !f.Masked || !f.Last || f.Kind != text || err != nil {
		t.Errorf("got %+v, %v", f, err)
	}
}

// 126 and 65536 are the first sizes that need a longer head.
func TestMessagesOfEverySize(t *testing.T) {
	for _, size := range []int{0, 1, 125, 126, 65535, 65536} {
		sent := strings.Repeat("x", size)
		server, client := pair()
		go client.Say(sent)
		if got, err := server.Read(); got != sent || err != nil {
			t.Errorf("to the server, %d bytes: got %d, %v", size, len(got), err)
		}
		go server.Write([]byte(sent))
		if got, err := client.Read(); got != sent || err != nil {
			t.Errorf("to the client, %d bytes: got %d, %v", size, len(got), err)
		}
	}
}

// countWrites is a line that only counts.
type countWrites struct {
	net.Conn
	n int
}

func (c *countWrites) Write(b []byte) (int, error) { c.n++; return len(b), nil }

// Two goroutines write to one line. The line keeps every Write whole, but
// between two of them another one may slip in. So a frame has to be one Write.
func TestAFrameIsOneWrite(t *testing.T) {
	line := &countWrites{}
	conn := &Conn{conn: line}
	conn.Write([]byte("tea?"))
	conn.Ping()
	if line.n != 2 {
		t.Errorf("two frames took %d writes", line.n)
	}
}

// What the gateway says to frames that break the rules.
func TestBrokenFrames(t *testing.T) {
	long := []byte{0x81, 0x80 | 127, 0, 0, 0, 0, 0, 1, 0, 1} // 65537 bytes
	negative := []byte{0x81, 0x80 | 127, 0xFF, 0, 0, 0, 0, 0, 0, 0}
	for name, c := range map[string]struct {
		bytes []byte
		want  string
	}{
		"no mask":                      {[]byte{0x81, 1, 'x'}, "1002 a client has to mask its frames"},
		"a reserved bit":               {raw(0xC1, "x"), "1002 a reserved bit is set"},
		"binary":                       {raw(0x82, "x"), "1003 only text is spoken here"},
		"an unknown kind":              {raw(0x83, "x"), "1003 only text is spoken here"},
		"a piece without a start":      {raw(0x80, "x"), "1002 the pieces of a message are out of order"},
		"a start inside a message":     {append(raw(0x01, "x"), raw(0x81, "y")...), "1002 the pieces of a message are out of order"},
		"a ping in pieces":             {raw(0x09, "x"), "1002 a control frame has to be short and whole"},
		"a long ping":                  {append([]byte{0x89, 0x80 | 126, 0, 126, 0, 0, 0, 0}, make([]byte, 126)...), "1002 a control frame has to be short and whole"},
		"too long":                     {long, "1009 the message is too long"},
		"a length with the top bit":    {negative, "1009 the message is too long"},
		"too long in two pieces":       {append(append([]byte{0x01, 0x80 | 126, 0xFF, 0xFF, 0, 0, 0, 0}, make([]byte, 65535)...), raw(0x80, "yy")...), "1009 the message is too long"},
		"bytes that are not text":      {raw(0x81, "\xff"), "1007 this is not text"},
		"half a letter in two frames":  {append(raw(0x01, "\xc3"), raw(0x80, "x")...), "1007 this is not text"},
		"a goodbye gets its echo back": {raw(0x88, "\x03\xe8bye"), "1000 bye"},
	} {
		server, client := pair()
		go client.conn.Write(c.bytes)
		answer := make(chan error)
		go func() {
			_, err := client.Read()
			answer <- err
		}()
		if message, err := server.Read(); err == nil {
			t.Errorf("%s: the server takes it: %q", name, message)
			continue
		}
		if got := (<-answer).Error(); got != "the gateway hangs up: "+c.want {
			t.Errorf("%s:\ngot  %s\nwant %s", name, got, c.want)
		}
	}
}

// A message may come in pieces, and a ping may come between two of them. A
// letter may be cut in the middle.
func TestAMessageInPieces(t *testing.T) {
	server, client := pair()
	go func() {
		client.conn.Write(raw(0x01, "caf\xc3"))
		client.conn.Write(raw(0x89, "still there?"))
		client.conn.Write(raw(0x80, "\xa9"))
	}()
	pongs := make(chan Frame, 1)
	go func() {
		f, _ := ReadFrame(client.in)
		pongs <- f
	}()
	if got, err := server.Read(); got != "café" || err != nil {
		t.Errorf("got %q, %v", got, err)
	}
	if f := <-pongs; f.Kind != pong || string(f.Body) != "still there?" {
		t.Errorf("the ping got %+v", f)
	}
}

func TestHandshake(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := Upgrade(w, r)
		if err != nil {
			return
		}
		defer conn.Close()
		message, _ := conn.Read()
		conn.Write([]byte("I heard " + message))
	}))
	defer server.Close()

	for _, c := range []struct {
		upgrade, connection, version, status string
	}{
		{"websocket", "Upgrade", "13", "101 Switching Protocols"},
		{"WebSocket", "keep-alive, upgrade", "13", "101 Switching Protocols"},
		{"websocket", "keep-alive", "13", "400 Bad Request"},
		{"", "", "13", "400 Bad Request"},
		{"websocket", "Upgrade", "8", "426 Upgrade Required"},
	} {
		line, err := net.Dial("tcp", server.Listener.Addr().String())
		if err != nil {
			t.Fatal(err)
		}
		request := "GET /ws HTTP/1.1\r\nHost: x\r\nUpgrade: " + c.upgrade + "\r\nConnection: " + c.connection +
			"\r\nSec-WebSocket-Key: a2V5\r\nSec-WebSocket-Version: " + c.version + "\r\n\r\n"
		// The first message comes in the same packet as the request.
		line.Write(append([]byte(request), raw(0x81, "tea?")...))

		in := bufio.NewReader(line)
		answer, err := http.ReadResponse(in, nil)
		if err != nil || answer.Status != c.status {
			t.Errorf("%+v: got %v, %v", c, answer.Status, err)
		}
		if answer.StatusCode == http.StatusSwitchingProtocols {
			if f, err := ReadFrame(in); string(f.Body) != "I heard tea?" || err != nil {
				t.Errorf("%+v: got %q, %v", c, f.Body, err)
			}
		}
		line.Close()
	}
}

// Time is not real in a bubble: 40 seconds pass at once.
func TestSilence(t *testing.T) {
	for name, c := range map[string]struct {
		phone func(line net.Conn)
		pings int     // how many the server sends, one every 30 seconds
		hours float64 // how long the server stays on the line
	}{
		"says nothing": {
			func(line net.Conn) { io.Copy(io.Discard, line) },
			119, 40. / 3600},
		"answers every ping": {
			func(line net.Conn) {
				client := &Client{conn: line, in: bufio.NewReader(line)}
				client.Read()
			},
			119, 1},
		// The server is stuck: nobody takes its pong. The time limit is for
		// writing too, or it would be stuck for ever.
		"sends pings and reads nothing": {
			func(line net.Conn) { line.Write(raw(0x89, "")) },
			0, 40. / 3600},
	} {
		t.Run(name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				server, client := pair()
				server.HangUpAfter(40 * time.Second)
				go c.phone(client.conn)
				go func() {
					for range c.pings {
						time.Sleep(30 * time.Second)
						if server.Ping() != nil {
							return
						}
					}
				}()
				begin := time.Now()
				_, err := server.Read()
				if !errors.Is(err, os.ErrDeadlineExceeded) {
					t.Errorf("got %v", err)
				}
				after := time.Since(begin)
				want := time.Duration(c.hours * float64(time.Hour))
				if after < want-time.Second || after > want+20*time.Second {
					t.Errorf("hung up after %v, want about %v", after, want)
				}
				server.Close()
				client.conn.Close()
				time.Sleep(time.Minute) // the goroutine with the pings notices it too
			})
		})
	}
}
