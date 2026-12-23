// Package v0 writes to one phone after the other.
//
// The goroutine that reads a message from ann also carries it to every phone in
// the room. At each one it waits until the line has taken the message.
//
// That is fine as long as every line is quick. When one phone is in a tunnel,
// its line fills up, and the write waits. Then the phones behind it in the list
// hear nothing more, and nobody else can say anything.
//
// v1 gives every phone a queue.
package v0

import (
	"net/http"
	"slices"
	"sync"

	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/chat"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/ws"
)

type Gateway struct{ rooms chat.Rooms[Room] }

type Room struct {
	mu      sync.Mutex
	members []*Member
}

type Member struct {
	user string
	conn *ws.Conn
}

// ServeHTTP looks after one phone, from its first request until it is gone.
func (g *Gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	conn, err := ws.Upgrade(w, r)
	if err != nil {
		return
	}
	ask := r.URL.Query()
	room := g.rooms.Get(ask.Get("room"))
	me := &Member{user: ask.Get("user"), conn: conn}
	room.Join(me)
	defer room.Leave(me)
	defer conn.Close() // before Leave: somebody may be waiting at this line
	for {
		text, err := conn.Read()
		if err != nil {
			return
		}
		room.Say(me.user, text)
	}
}

func (r *Room) Join(m *Member) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.members = append(r.members, m)
	r.tell(chat.Joined(m.user, r.here()))
}

func (r *Room) Leave(m *Member) {
	r.mu.Lock()
	defer r.mu.Unlock()
	i := slices.Index(r.members, m)
	r.members = slices.Delete(r.members, i, i+1)
	r.tell(chat.Left(m.user, r.here()))
}

func (r *Room) Say(user, text string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.tell(chat.Message(user, text))
}

// tell carries an event to one phone after the other.
func (r *Room) tell(event []byte) {
	for _, m := range r.members {
		m.conn.Write(event) // waits until the line has taken it
	}
}

func (r *Room) here() []string {
	var users []string
	for _, m := range r.members {
		users = append(users, m.user)
	}
	return users
}
