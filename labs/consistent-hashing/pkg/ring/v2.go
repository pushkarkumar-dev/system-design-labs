// v2: many marks for every server.
//
// The marks are often called virtual nodes. Every server gets 100 of them, as
// "name#0" to "name#99". That solves both problems of v1:
//
//   - One long piece and one short piece no longer decide. Every server has 100
//     pieces, and they even out.
//   - Behind the 100 marks of a server stand different neighbours. When it dies,
//     they share its keys.
//
// And a server that is twice as big can have 200 marks.
//
// Finding a key works exactly as in v1. Only Add is new.
//
// One problem is left. The ring says who has a key from now on, but it does not
// carry the data there. When a server dies, its keys have a new owner that has
// never seen them.
package ring

import "fmt"

// VNodeRing has many marks for every server.
type VNodeRing struct {
	Ring
	perServer int
}

// NewVNodeRing makes a v2 ring. Every client has to use the same number of
// marks: with another number, many keys belong to another server.
func NewVNodeRing(perServer int) *VNodeRing {
	return &VNodeRing{perServer: max(1, perServer)}
}

// Add puts all marks of a server on the ring. Adding it again replaces them.
func (r *VNodeRing) Add(n Node) {
	r.Remove(n.Name)
	count := r.perServer * max(1, n.Weight)
	for i := 0; i < count; i++ {
		label := fmt.Sprintf("%s#%d", n.Name, i)
		m := mark{Hash(label), n.Name}
		r.marks = append(r.marks, m)
	}
	r.sort()
}
