// One message to a hundred phones, and what a phone costs that says nothing.
//
//	go test -bench . -run '^$'
package gateway_test

import (
	"net"
	"net/http/httptest"
	"sync"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/trouble"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/v1"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/v2"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/ws"
)

const phones = 100

// BenchmarkSay is the time until the last of a hundred phones has a message.
// All lines are quick, real connections on this computer.
func BenchmarkSay(b *testing.B) {
	for _, version := range trouble.Versions {
		b.Run(version.Name, func(b *testing.B) {
			server := httptest.NewServer(version.New(v2.PingEvery, v2.PongWait))
			defer server.Close()
			var here, heard sync.WaitGroup
			var speaker *ws.Client
			for range phones {
				line, err := net.Dial("tcp", server.Listener.Addr().String())
				if err != nil {
					b.Fatal(err)
				}
				defer line.Close()
				phone, err := ws.Dial(line, "/ws?room=tea&user=ann")
				if err != nil {
					b.Fatal(err)
				}
				speaker = phone
				here.Add(1)
				go listen(phone, &here, &heard)
			}
			here.Wait()
			b.ResetTimer()
			for range b.N {
				heard.Add(phones)
				speaker.Say("tea?")
				heard.Wait()
			}
		})
	}
}

// listen counts the messages. The first event after joining says that this
// phone is in the room.
func listen(phone *ws.Client, here, heard *sync.WaitGroup) {
	first := true
	for {
		text, err := phone.Read()
		if err != nil {
			return
		}
		if first {
			here.Done()
			first = false
		}
		if len(text) > 10 && text[:11] == `{"event":"m` {
			heard.Done()
		}
	}
}

// BenchmarkEmptyQueue: look at B/op. Every phone has a queue, and its places
// cost memory also when nobody says anything.
func BenchmarkEmptyQueue(b *testing.B) {
	b.ReportAllocs()
	for range b.N {
		v1.NewMember("ann")
	}
}
