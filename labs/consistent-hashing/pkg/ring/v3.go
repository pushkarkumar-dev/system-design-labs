// v3: copies.
//
// A key is on the first server after it, and on the next different one too.
// When the first server dies, the ring names the second one as the new owner,
// and that one has the key already.
//
// "Different" is the important word. Two marks next to each other can belong to
// the same server. Two copies there die together.
package ring

import "slices"

// CopyRing keeps every key on several servers.
type CopyRing struct {
	VNodeRing
	copies int
}

// NewCopyRing makes a v3 ring. copies counts the first server too: 2 means the
// owner and one more.
func NewCopyRing(perServer, copies int) *CopyRing {
	return &CopyRing{*NewVNodeRing(perServer), max(1, copies)}
}

// Owners returns the servers that have the key, the first one first. Write to
// all of them. Read from the first one that answers.
func (r *CopyRing) Owners(key string) []string {
	var owners []string
	start := r.next(key)
	for i := range r.marks {
		m := r.marks[(start+i)%len(r.marks)]
		if slices.Contains(owners, m.node) {
			continue // it has a copy already
		}
		owners = append(owners, m.node)
		if len(owners) == r.copies {
			break
		}
	}
	return owners
}
