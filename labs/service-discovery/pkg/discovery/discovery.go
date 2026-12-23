// Package discovery answers one question: at which addresses is the payment
// service right now? Servers start, stop, crash and move, so the addresses
// cannot stand in a config file. A registry keeps the list, and callers use it.
//
// There are four versions:
//
//	v0.go  Registry        Servers write themselves in and out, and a caller asks
//	                       before every request. But a server that crashes stays
//	                       on the list for ever.
//	v1.go  LeaseRegistry   An entry lives 30 seconds, and the server renews it
//	                       every ten. But when the registry is down, no request
//	                       gets through, although all servers are fine.
//	v2.go  PollingCaller   The caller has a list of its own and fetches a new one
//	                       every 30 seconds. But that list can be old: requests go
//	                       to servers that are gone, and new ones wait for work.
//	v3.go  WatchRegistry   The registry sends the list to the callers whenever it
//	                       changes.
//
// http.go puts the registry on the network, and sim.go plays four servers and a
// caller on a clock that only the test moves.
package discovery

import (
	"errors"
	"time"
)

const (
	// Beat is how often a server registers again (v1 to v3).
	Beat = 10 * time.Second
	// TTL is how long an entry lives without that. Two beats can get lost.
	TTL = 30 * time.Second
	// Refresh is how often a caller fetches the list (v2).
	Refresh = 30 * time.Second
	// SweepEvery is how often the registry looks for entries that have ended (v3).
	SweepEvery = 1 * time.Second
)

// Instance is one server of a service.
type Instance struct {
	Service string `json:"service"` // "payment"
	ID      string `json:"id"`      // "pay-1", also after a restart
	Addr    string `json:"addr"`    // where requests go
}

// Caller picks the server for the next request.
type Caller interface {
	Next() (Instance, error)
}

// ErrNobody means that the list is empty.
var ErrNobody = errors.New("no server has registered for this service")

// turn picks one server after the other.
type turn int

func (t *turn) pick(list []Instance) (Instance, error) {
	if len(list) == 0 {
		return Instance{}, ErrNobody
	}
	inst := list[int(*t)%len(list)]
	*t++
	return inst, nil
}
