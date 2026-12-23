// v3: the registry calls back.
//
// A caller says once which service it is interested in. It gets the list right
// away, and again after every change.
//
// Every message is the whole list, not only what has changed. So nothing goes
// wrong when a message gets lost: the next one repairs it. For the same reason a
// new connection starts with the list, whatever the caller has seen before.
//
// Nobody asks for the list any more. So once a second the registry has to look
// by itself whether a lease has ended.
//
// What is left: a server that crashes still gets requests until its lease ends.
// Only the caller itself can see that sooner, when a request fails. The load
// balancer lab goes on from there.
package discovery

import (
	"slices"
	"sync"
	"time"
)

// WatchRegistry is a LeaseRegistry that tells callers about changes.
type WatchRegistry struct {
	*LeaseRegistry

	watch    sync.Mutex
	watchers map[string][]chan []Instance // by service
	told     map[string][]Instance        // the list that they have
}

// NewWatchRegistry makes an empty v3 registry.
func NewWatchRegistry(ttl time.Duration, clock func() time.Time) *WatchRegistry {
	return &WatchRegistry{
		LeaseRegistry: NewLeaseRegistry(ttl, clock),
		watchers:      map[string][]chan []Instance{},
		told:          map[string][]Instance{},
	}
}

// Register writes a server in, or renews its lease.
func (r *WatchRegistry) Register(inst Instance) {
	r.watch.Lock()
	defer r.watch.Unlock()
	r.LeaseRegistry.Register(inst)
	r.tell(inst.Service)
}

// Deregister takes a server out. It returns false when it was not there.
func (r *WatchRegistry) Deregister(service, id string) bool {
	r.watch.Lock()
	defer r.watch.Unlock()
	known := r.LeaseRegistry.Deregister(service, id)
	r.tell(service)
	return known
}

// Sweep has to be called once a second. It finds the leases that have ended.
func (r *WatchRegistry) Sweep() {
	r.watch.Lock()
	defer r.watch.Unlock()
	r.LeaseRegistry.Sweep()
	for service := range r.watchers {
		r.tell(service)
	}
}

// Watch returns a channel that gets the list of a service: now, and again after
// every change. Call stop at the end.
func (r *WatchRegistry) Watch(service string) (lists <-chan []Instance, stop func()) {
	r.watch.Lock()
	defer r.watch.Unlock()
	// Nothing may change between reading the list and being on it.
	r.tell(service) // now "told" is the truth
	first := r.told[service]
	mine := make(chan []Instance, 1)
	put(mine, first)
	r.watchers[service] = append(r.watchers[service], mine)

	return mine, func() {
		r.watch.Lock()
		defer r.watch.Unlock()
		isMine := func(c chan []Instance) bool { return c == mine }
		r.watchers[service] = slices.DeleteFunc(r.watchers[service], isMine)
	}
}

// tell sends the list of a service to its callers, unless they have it already.
func (r *WatchRegistry) tell(service string) {
	list := r.Lookup(service)
	told, known := r.told[service]
	if known && slices.Equal(list, told) {
		return
	}
	r.told[service] = list
	for _, caller := range r.watchers[service] {
		put(caller, list)
	}
}

// put leaves only the newest list in the channel. So a slow caller does not hold
// up the registry, and it does not have to work through old lists either.
func put(caller chan []Instance, list []Instance) {
	select {
	case <-caller:
	default:
	}
	caller <- list
}

// WatchingCaller has a list that somebody else keeps fresh.
type WatchingCaller struct {
	mu   sync.Mutex
	list []Instance
	turn turn
}

// Update takes in a list from the registry.
func (c *WatchingCaller) Update(list []Instance) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(list) == 0 {
		return // an old list is better than none
	}
	c.list = list
}

// Next returns the server for the next request. It asks nobody.
func (c *WatchingCaller) Next() (Instance, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.turn.pick(c.list)
}
