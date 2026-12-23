// Package v2 asks every phone now and then whether it is still there.
//
// Every 30 seconds the gateway sends a ping. A phone answers it by itself, with
// a pong. When nothing at all has come from a phone for 40 seconds, the gateway
// hangs up, and the others hear that it left. The rooms are those of v1.
//
// TCP has a check of its own, but it only shows that the system of the phone is
// alive. It answers for an app that hangs, too.
//
// One problem is left. A phone that lost its line comes back after a few
// seconds, on a new one. What was said in between never reaches it, and it does
// not even know that something is missing.
//
// v3 gives the messages numbers and remembers them.
package v2

import (
	"net/http"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/chat"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/v1"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/ws"
)

const (
	PingEvery = 30 * time.Second
	PongWait  = 10 * time.Second
)

type Gateway struct {
	PingEvery time.Duration
	PongWait  time.Duration

	rooms chat.Rooms[v1.Room]
}

func New() *Gateway { return &Gateway{PingEvery: PingEvery, PongWait: PongWait} }

// ServeHTTP looks after one phone, from its first request until it is gone.
func (g *Gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	conn, err := ws.Upgrade(w, r)
	if err != nil {
		return
	}
	conn.HangUpAfter(g.PingEvery + g.PongWait)

	ask := r.URL.Query()
	room := g.rooms.Get(ask.Get("room"))
	me := v1.NewMember(ask.Get("user"))
	go g.send(conn, me.Queue)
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

// send empties the queue of one phone, and pings it now and then.
func (g *Gateway) send(conn *ws.Conn, queue chan []byte) {
	clock := time.NewTicker(g.PingEvery)
	defer clock.Stop()
	for {
		var err error
		select {
		case event, open := <-queue:
			if !open {
				return
			}
			err = conn.Write(event)
		case <-clock.C:
			err = conn.Ping()
		}
		if err != nil {
			return
		}
	}
}
