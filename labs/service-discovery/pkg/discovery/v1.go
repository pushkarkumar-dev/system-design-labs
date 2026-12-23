// v1: an entry ends by itself.
//
// An entry is only a lease for 30 seconds. A server that is alive registers
// again every ten seconds, with the same words. A server that has crashed does
// not, and after 30 seconds its entry is gone.
//
// Because the heartbeat is a complete registration, a registry that has lost
// everything knows all servers again after ten seconds.
//
// One problem is left. The caller asks before every request. When the registry
// is down, no request gets through, although all servers are fine.
package discovery

import (
	"slices"
	"sync"
	"time"
)

// LeaseRegistry forgets servers that do not register again.
type LeaseRegistry struct {
	mu     sync.Mutex
	clock  func() time.Time
	ttl    time.Duration
	leases map[key]lease
}

type lease struct {
	Instance
	ends time.Time
}

// NewLeaseRegistry makes an empty v1 registry.
func NewLeaseRegistry(ttl time.Duration, clock func() time.Time) *LeaseRegistry {
	return &LeaseRegistry{clock: clock, ttl: ttl, leases: map[key]lease{}}
}

// Register writes a server in, or renews its lease.
func (r *LeaseRegistry) Register(inst Instance) {
	r.mu.Lock()
	defer r.mu.Unlock()
	k := key{inst.Service, inst.ID}
	entry, known := r.leases[k]
	if !known || entry.Addr != inst.Addr {
		entry.Instance = inst // new here, or it has moved
	}
	entry.ends = r.clock().Add(r.ttl)
	r.leases[k] = entry
}

// Deregister takes a server out. It returns false when it was not there.
func (r *LeaseRegistry) Deregister(service, id string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	_, known := r.leases[key{service, id}]
	delete(r.leases, key{service, id})
	return known
}

// Lookup returns the servers of a service whose lease has not ended.
func (r *LeaseRegistry) Lookup(service string) []Instance {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := r.clock()
	list := []Instance{}
	for _, l := range r.leases {
		if l.Service == service && now.Before(l.ends) {
			list = append(list, l.Instance)
		}
	}
	slices.SortFunc(list, byID)
	return list
}

// Sweep forgets the leases that have ended. Lookup leaves them out anyway; this
// only keeps the memory from filling up.
func (r *LeaseRegistry) Sweep() {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := r.clock()
	for k, l := range r.leases {
		if !now.Before(l.ends) {
			delete(r.leases, k)
		}
	}
}
