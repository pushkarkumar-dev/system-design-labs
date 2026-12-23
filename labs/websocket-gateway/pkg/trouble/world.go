// Package trouble puts a gateway into a small world of phones and lets things go
// wrong there. The tests and the demo use it.
package trouble

import (
	"errors"
	"net"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/chat"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/ws"
)

// World is a gateway and the phones around it.
//
// The lines are in memory and hold nothing: a write waits until the other side
// reads. A real line first fills the buffers of two systems, some hundred
// kilobytes. After that it is the same.
type World struct {
	Settle func()        // waits until nothing moves any more
	Long   time.Duration // how long to look on when "nothing happens" is the point

	server http.Server
	lines  chan net.Conn
	phones []*Phone
}

func New(gateway http.Handler, long time.Duration) *World {
	w := &World{Long: long, lines: make(chan net.Conn)}
	w.Settle = w.quiet
	w.server.Handler = gateway
	go w.server.Serve(w)
	return w
}

// Stop cuts all lines and closes the gateway.
func (w *World) Stop() {
	for _, p := range w.phones {
		p.Cut()
	}
	w.server.Close()
}

// The gateway sees the world as a net.Listener.

func (w *World) Accept() (net.Conn, error) {
	line, open := <-w.lines
	if !open {
		return nil, net.ErrClosed
	}
	return line, nil
}
func (w *World) Close() error   { close(w.lines); return nil }
func (w *World) Addr() net.Addr { return &net.IPAddr{} }

// quiet is for the demo: it looks until no phone hears anything new. The tests
// have something better, see trouble_test.go.
func (w *World) quiet() {
	for before := -1; ; {
		now := 0
		for _, p := range w.phones {
			now += len(p.Heard())
		}
		if now == before {
			return
		}
		before = now
		time.Sleep(50 * time.Millisecond)
	}
}

// Phone is somebody in the room "tea". It keeps everything it hears.
type Phone struct {
	User  string
	conn  net.Conn
	line  *ws.Client
	says  chan string
	mu    sync.Mutex
	heard []Heard
	over  bool
	light chan struct{} // closed at the end of a tunnel
}

type Heard struct {
	chat.Event
	At time.Time
}

// Phone lets somebody new into the room.
func (w *World) Phone(user string) (*Phone, error) {
	return w.Dial(user, url.Values{"room": {"tea"}, "user": {user}})
}

// Back is the same phone on a new line. When the gateway gave it a token, it
// brings that and says what it has seen. Otherwise it starts like a new one.
func (w *World) Back(p *Phone) (*Phone, error) {
	token, seen := p.Token()
	if token == "" {
		return w.Phone(p.User)
	}
	return w.Dial(p.User, url.Values{"token": {token}, "seen": {strconv.FormatUint(seen, 10)}})
}

func (w *World) Dial(user string, ask url.Values) (*Phone, error) {
	here, there := net.Pipe()
	w.lines <- there
	line, err := ws.Dial(here, "/ws?"+ask.Encode())
	if err != nil {
		here.Close()
		return nil, err
	}
	p := &Phone{User: user, conn: here, line: line, says: make(chan string, 1000)}
	w.phones = append(w.phones, p)
	go p.listen()
	go p.speak()
	w.Settle()
	return p, nil
}

func (p *Phone) Say(text string) { p.says <- text }

func (p *Phone) speak() {
	for text := range p.says {
		if p.line.Say(text) != nil {
			return
		}
	}
}

func (p *Phone) listen() {
	for {
		text, err := p.line.Read()
		if errors.Is(err, os.ErrDeadlineExceeded) {
			<-p.light // we are in a tunnel
			continue
		}
		p.mu.Lock()
		if err != nil {
			p.over = true
			p.mu.Unlock()
			return
		}
		event, _ := chat.Read(text)
		p.heard = append(p.heard, Heard{event, time.Now()})
		p.mu.Unlock()
	}
}

// Tunnel means that nothing gets through to the phone, and nothing comes from
// it. Its line stays open. An empty battery looks exactly the same.
func (p *Phone) Tunnel() {
	p.light = make(chan struct{})
	p.conn.SetReadDeadline(time.Unix(1, 0)) // this ends the read that is waiting
}

// Light is the end of the tunnel.
func (p *Phone) Light() {
	p.conn.SetReadDeadline(time.Time{})
	close(p.light)
	p.light = nil
}

// Cut closes the line without a goodbye.
func (p *Phone) Cut() {
	p.conn.Close()
	if p.light != nil {
		p.Light()
	}
	if p.says != nil {
		close(p.says)
		p.says = nil
	}
}

// Over tells whether the gateway has hung up.
func (p *Phone) Over() bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.over
}

func (p *Phone) Heard() []Heard {
	p.mu.Lock()
	defer p.mu.Unlock()
	return append([]Heard(nil), p.heard...)
}

// Texts are the messages that it heard, without the joining and leaving.
func (p *Phone) Texts() []string {
	var texts []string
	for _, e := range p.Heard() {
		if e.Event.Event == "message" {
			texts = append(texts, e.Text)
		}
	}
	return texts
}

// Here is who is in the room, as far as this phone knows.
func (p *Phone) Here() string {
	here := ""
	for _, e := range p.Heard() {
		if e.Here != nil {
			here = strings.Join(e.Here, " ")
		}
	}
	return here
}

// Token is the last token it got, and the number up to which it knows
// everything. A number that is too high means that something is missing before
// it, so it does not count.
func (p *Phone) Token() (token string, seen uint64) {
	first := true
	for _, e := range p.Heard() {
		switch {
		case e.Event.Event == "token":
			token = e.Token
		case first || e.Event.Event == "message" && e.Number == seen+1:
			seen = e.Number
			first = false
		}
	}
	return token, seen
}
