// Package chat has what all versions of the gateway share: the events that the
// phones hear, the rooms by name, and the limit at the door.
//
// A phone opens ws://…/ws?room=tea&user=ann. From then on every text that it
// sends is a message to the room, and it hears everything that happens there.
package chat

import (
	"encoding/json"
	"net/http"
	"sync"
	"sync/atomic"
)

// Event goes to everybody in a room, as JSON in one text frame.
type Event struct {
	Event  string   `json:"event"`            // "message", "joined", "left" or "token"
	Number uint64   `json:"number,omitempty"` // v3: the last message of the room so far
	User   string   `json:"user,omitempty"`
	Text   string   `json:"text,omitempty"`
	Here   []string `json:"here,omitempty"` // who is in the room now, the oldest first
	Token  string   `json:"token,omitempty"`
}

func (e Event) Bytes() []byte {
	b, _ := json.Marshal(e) // texts and numbers never fail
	return b
}

func Message(user, text string) []byte {
	return Event{Event: "message", User: user, Text: text}.Bytes()
}

func Joined(user string, here []string) []byte {
	return Event{Event: "joined", User: user, Here: here}.Bytes()
}

func Left(user string, here []string) []byte {
	return Event{Event: "left", User: user, Here: here}.Bytes()
}

// Rooms finds a room by its name, and opens it for the first one who asks. A
// room stays when everybody is gone: it is only a name and an empty list.
type Rooms[Room any] struct {
	mu  sync.Mutex
	all map[string]*Room
}

func (r *Rooms[Room]) Get(name string) *Room {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.all == nil {
		r.all = map[string]*Room{}
	}
	if r.all[name] == nil {
		r.all[name] = new(Room)
	}
	return r.all[name]
}

// Limit lets at most `max` phones in. The others hear "503" before the
// handshake: it is an ordinary answer, and every client and load balancer
// understands it.
func Limit(max int64, gateway http.Handler) http.Handler {
	var inside atomic.Int64
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer inside.Add(-1)
		if inside.Add(1) > max {
			http.Error(w, "the gateway is full, try again later", http.StatusServiceUnavailable)
			return
		}
		gateway.ServeHTTP(w, r) // comes back when the phone is gone
	})
}

// Read takes an event apart again.
func Read(text string) (e Event, err error) {
	return e, json.Unmarshal([]byte(text), &e)
}
