// v0: the remainder of a division.
//
// hash(key) % number of servers. It is quick, it is fair, and there is nothing
// to store. It breaks when the number of servers changes: a key keeps its
// server only when both divisions leave the same remainder. From five servers
// to six, that is one key in six.
//
// The place in the list matters too. Two clients with the same servers in
// another order look for the same key on different servers.
package ring

import "slices"

// Remainder picks a server by dividing.
type Remainder struct {
	nodes []string // in the order in which they came
}

// NewRemainder makes a v0 router without servers.
func NewRemainder() *Remainder {
	return &Remainder{}
}

// Add puts a server at the end of the list.
func (r *Remainder) Add(n Node) {
	if !slices.Contains(r.nodes, n.Name) {
		r.nodes = append(r.nodes, n.Name)
	}
}

// Remove takes a server out. All servers behind it move up one place.
func (r *Remainder) Remove(name string) {
	r.nodes = slices.DeleteFunc(r.nodes, func(node string) bool {
		return node == name
	})
}

// Owner returns the server of a key.
func (r *Remainder) Owner(key string) string {
	if len(r.nodes) == 0 {
		return ""
	}
	n := uint32(len(r.nodes))
	return r.nodes[Hash(key)%n]
}
