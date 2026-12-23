// Package v3 gives the messages of a room numbers and keeps the last 100.
//
// A phone that comes back brings two things. The number of the last message
// that it has seen: so it gets what it missed, and nothing twice. And its token,
// which says who it was: only the gateway can make one, so nobody comes back in
// somebody else's name.
//
// Two limits are left:
//
//   - Who misses more than 100 messages gets only the last 100. The numbers show
//     the gap.
//   - Rooms live in the memory of one process. A second gateway knows nothing
//     about them, and a restart forgets them.
package v3

import (
	"crypto/rand"
	"math"
	"net/http"
	"slices"
	"strconv"
	"sync"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/chat"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/v1"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/v2"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/ws"
)

const (
	// History has to fit into the queue of a phone, or Join would wait for ever.
	History = 100

	// KeepEmpty is how long a room stays when everybody is gone. Until then
	// somebody may come back with a good token and ask for the history.
	KeepEmpty = TokenLife
)

// ── the room ─────────────────────────────────────────────────────────────────

type Room struct {
	mu         sync.Mutex
	last       uint64       // the number of the last message
	history    []chat.Event // the oldest first
	members    []*Member
	emptySince time.Time
}

type Member struct {
	pass  Pass // who it is
	conn  *ws.Conn
	queue chan []byte
}

// Say numbers a message, keeps it and passes it on, all under one lock.
// Otherwise somebody could hear 43 before 42.
func (r *Room) Say(user, text string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.last++
	event := chat.Event{Event: "message", Number: r.last, User: user, Text: text}
	r.history = append(r.history, event)
	if len(r.history) > History {
		r.history = r.history[1:]
	}
	r.tell(event)
}

// Join takes a phone in. First it gets what it missed, then everything new.
func (r *Room) Join(m *Member, seen uint64) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, event := range r.history {
		if event.Number > seen {
			m.queue <- event.Bytes()
		}
	}

	joined := chat.Event{Event: "joined", Number: r.last, User: m.pass.User}
	i := slices.IndexFunc(r.members, m.samePhone)
	if i < 0 {
		r.members = append(r.members, m)
		joined.Here = r.here()
		r.tell(joined)
		return
	}
	// The old line of this phone is still here. The new one takes its place, and
	// the others never notice that the phone was gone.
	r.members[i].conn.Close()
	r.members[i] = m
	joined.Here = r.here()
	m.queue <- joined.Bytes()
}

func (r *Room) Leave(m *Member) {
	r.mu.Lock()
	defer r.mu.Unlock()
	close(m.queue) // this ends send
	i := slices.Index(r.members, m)
	if i < 0 {
		return // the phone is back on a new line already
	}
	r.members = slices.Delete(r.members, i, i+1)
	r.emptySince = time.Now()
	r.tell(chat.Event{Event: "left", Number: r.last, User: m.pass.User, Here: r.here()})
}

// tell puts an event into every queue. It never waits. When a queue is full, its
// phone misses the event, and sees it in the numbers.
func (r *Room) tell(event chat.Event) {
	b := event.Bytes()
	for _, m := range r.members {
		select {
		case m.queue <- b:
		default:
		}
	}
}

func (r *Room) here() []string {
	var users []string
	for _, m := range r.members {
		users = append(users, m.pass.User)
	}
	return users
}

func (r *Room) longEmpty() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	return len(r.members) == 0 && time.Since(r.emptySince) >= KeepEmpty
}

func (m *Member) samePhone(other *Member) bool { return m.pass.Phone == other.pass.Phone }

// ── the gateway ──────────────────────────────────────────────────────────────

type Gateway struct {
	PingEvery time.Duration
	PongWait  time.Duration

	secret []byte // for the tokens: new at every start, like the rooms
	mu     sync.Mutex
	rooms  map[string]*Room
}

func New() *Gateway {
	return &Gateway{
		PingEvery: v2.PingEvery,
		PongWait:  v2.PongWait,
		secret:    []byte(rand.Text()),
		rooms:     map[string]*Room{},
	}
}

// ServeHTTP looks after one phone, from its first request until it is gone.
func (g *Gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	pass, seen, err := g.who(r)
	if err != nil {
		http.Error(w, err.Error(), http.StatusUnauthorized)
		return
	}
	conn, err := ws.Upgrade(w, r)
	if err != nil {
		return
	}
	conn.HangUpAfter(g.PingEvery + g.PongWait)

	me := &Member{pass: pass, conn: conn, queue: make(chan []byte, v1.QueueSize)}
	me.queue <- g.token(pass)
	go g.send(me)
	room := g.enter(me, seen)
	defer g.leave(room, me)
	defer conn.Close()
	for {
		text, err := conn.Read()
		if err != nil {
			return
		}
		room.Say(pass.User, text)
	}
}

// who finds out who is at the door, and what this phone has seen already.
func (g *Gateway) who(r *http.Request) (Pass, uint64, error) {
	ask := r.URL.Query()
	if token := ask.Get("token"); token != "" {
		pass, err := g.check(token)
		seen, _ := strconv.ParseUint(ask.Get("seen"), 10, 64)
		return pass, seen, err
	}
	pass := Pass{Room: ask.Get("room"), User: ask.Get("user"), Phone: rand.Text()}
	return pass, math.MaxUint64, nil // somebody new gets nothing old
}

// enter does everything under one lock. Otherwise forget could throw the room
// away while the phone is on its way in.
func (g *Gateway) enter(m *Member, seen uint64) *Room {
	g.mu.Lock()
	defer g.mu.Unlock()
	room := g.rooms[m.pass.Room]
	if room == nil {
		room = &Room{}
		g.rooms[m.pass.Room] = room
	}
	room.Join(m, seen)
	return room
}

func (g *Gateway) leave(room *Room, m *Member) {
	room.Leave(m)
	time.AfterFunc(KeepEmpty, func() { g.forget(m.pass.Room) })
}

// forget throws a room away when it has been empty for long enough.
func (g *Gateway) forget(name string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	room := g.rooms[name]
	if room != nil && room.longEmpty() {
		delete(g.rooms, name)
	}
}

// send empties the queue of one phone. With every ping it brings a new token,
// so a phone that loses its line always has one that is good for a while.
func (g *Gateway) send(m *Member) {
	clock := time.NewTicker(g.PingEvery)
	defer clock.Stop()
	for {
		var err error
		select {
		case event, open := <-m.queue:
			if !open {
				return
			}
			err = m.conn.Write(event)
		case <-clock.C:
			m.conn.Ping()
			err = m.conn.Write(g.token(m.pass))
		}
		if err != nil {
			return
		}
	}
}
