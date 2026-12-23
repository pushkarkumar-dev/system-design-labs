// v0: a list.
//
// A server writes itself in when it starts, and takes itself out when it stops.
// A caller asks for the list before every request.
//
// One problem is left. A server that crashes does not take itself out. It stays
// on the list for ever, and its share of the requests fails for ever.
package discovery

import (
	"cmp"
	"slices"
	"sync"
)

// Registry knows the servers of every service.
type Registry struct {
	mu      sync.Mutex
	entries map[key]Instance
}

// key says who an entry belongs to. Two services may both have a server "1".
type key struct{ service, id string }

// NewRegistry makes an empty v0 registry.
func NewRegistry() *Registry {
	return &Registry{entries: map[key]Instance{}}
}

// Register writes a server in. A server that was there before gets a new entry
// instead of the old one: it has restarted, perhaps at another address.
func (r *Registry) Register(inst Instance) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.entries[key{inst.Service, inst.ID}] = inst
}

// Deregister takes a server out. It returns false when it was not there.
func (r *Registry) Deregister(service, id string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	_, known := r.entries[key{service, id}]
	delete(r.entries, key{service, id})
	return known
}

// Lookup returns the servers of a service, sorted by ID.
func (r *Registry) Lookup(service string) []Instance {
	r.mu.Lock()
	defer r.mu.Unlock()
	list := []Instance{}
	for _, inst := range r.entries {
		if inst.Service == service {
			list = append(list, inst)
		}
	}
	slices.SortFunc(list, byID)
	return list
}

func byID(a, b Instance) int { return cmp.Compare(a.ID, b.ID) }

// Ask gets the list of a service from a registry. It fails when nobody answers.
type Ask func(service string) ([]Instance, error)

// AskingCaller asks the registry before every request.
type AskingCaller struct {
	service string
	ask     Ask
	turn    turn
}

// NewAskingCaller makes the caller of v0 and v1.
func NewAskingCaller(service string, ask Ask) *AskingCaller {
	return &AskingCaller{service: service, ask: ask}
}

// Next returns the server for the next request.
func (c *AskingCaller) Next() (Instance, error) {
	list, err := c.ask(c.service)
	if err != nil {
		return Instance{}, err
	}
	return c.turn.pick(list)
}
