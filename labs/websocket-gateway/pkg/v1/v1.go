// Package v1 gives every phone a queue and a goroutine of its own that empties
// it.
//
// The one who brings a message only puts it into the queues. That never waits.
// Every queue empties at the speed of its own line, so a phone in a tunnel
// holds up nobody. When its queue is full, it misses what comes then.
//
// One problem is left. A phone whose battery is empty does not say goodbye. The
// line looks quiet, and a quiet line looks like a phone that has nothing to
// say. The others see it in the room, as if it were there.
//
// v2 asks the phones whether they are still there.
package v1

import (
	"log"
	"net/http"
	"slices"
	"sync"

	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/chat"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/ws"
)

// QueueSize is a trade. A long queue helps a phone over a long tunnel, and its
// places cost memory for every phone, also when they are empty.
const QueueSize = 256

type Gateway struct{ rooms chat.Rooms[Room] }

// Room only knows queues. It never touches a line.
type Room struct {
	mu      sync.Mutex
	members []*Member
}

type Member struct {
	User   string
	Queue  chan []byte
	missed int
}

func NewMember(user string) *Member {
	return &Member{User: user, Queue: make(chan []byte, QueueSize)}
}

// ServeHTTP looks after one phone, from its first request until it is gone.
func (g *Gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	conn, err := ws.Upgrade(w, r)
	if err != nil {
		return
	}
	ask := r.URL.Query()
	room := g.rooms.Get(ask.Get("room"))
	me := NewMember(ask.Get("user"))
	go send(conn, me.Queue)
	room.Join(me)
	defer room.Leave(me)
	defer conn.Close()
	for {
		text, err := conn.Read()
		if err != nil {
			return
		}
		room.Say(me.User, text)
	}
}

// send empties the queue of one phone, as fast as its line allows.
func send(conn *ws.Conn, queue chan []byte) {
	for event := range queue {
		err := conn.Write(event)
		if err != nil {
			return
		}
	}
}

// tell puts an event into every queue. It never waits.
func (r *Room) tell(event []byte) {
	for _, m := range r.members {
		select {
		case m.Queue <- event:
		default: // the queue is full
			m.missed++
		}
	}
}

func (r *Room) Join(m *Member) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.members = append(r.members, m)
	r.tell(chat.Joined(m.User, r.here()))
}

func (r *Room) Leave(m *Member) {
	r.mu.Lock()
	defer r.mu.Unlock()
	i := slices.Index(r.members, m)
	r.members = slices.Delete(r.members, i, i+1)
	close(m.Queue) // this ends send
	r.tell(chat.Left(m.User, r.here()))
	if m.missed > 0 {
		log.Printf("the queue of %s was full: %d events missed", m.User, m.missed)
	}
}

func (r *Room) Say(user, text string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.tell(chat.Message(user, text))
}

func (r *Room) here() []string {
	var users []string
	for _, m := range r.members {
		users = append(users, m.User)
	}
	return users
}
