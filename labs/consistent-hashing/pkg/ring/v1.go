// v1: a ring.
//
// The servers get a hash too. Now keys and servers stand on the same circle,
// from 0 to 4,294,967,295 and round again. A key belongs to the first server
// that comes after it.
//
// A new server takes the keys between the server before it and itself. All
// other keys stay where they are, because the number of servers is not in the
// calculation any more.
//
// Two problems are left. The servers stand where the hash puts them, so one of
// them can have half of the circle. And when a server dies, all its keys go to
// the next one.
package ring

import (
	"cmp"
	"slices"
	"sort"
	"strings"
)

// mark is one place on the ring, and the server that stands there.
type mark struct {
	pos  uint32
	node string
}

// Ring has one mark for every server.
type Ring struct {
	marks []mark // sorted by place
}

// NewRing makes a v1 ring without servers.
func NewRing() *Ring {
	return &Ring{}
}

// Add puts a server on the ring. Its name decides the place.
func (r *Ring) Add(n Node) {
	r.Remove(n.Name)
	m := mark{Hash(n.Name), n.Name}
	r.marks = append(r.marks, m)
	r.sort()
}

// Remove takes all marks of a server off the ring.
func (r *Ring) Remove(name string) {
	r.marks = slices.DeleteFunc(r.marks, func(m mark) bool {
		return m.node == name
	})
}

// Owner returns the server of a key.
func (r *Ring) Owner(key string) string {
	if len(r.marks) == 0 {
		return ""
	}
	return r.marks[r.next(key)].node
}

// next finds the first mark after the key. It halves the list again and again:
// 500 marks take nine steps.
func (r *Ring) next(key string) int {
	pos := Hash(key)
	after := func(i int) bool {
		return r.marks[i].pos >= pos
	}
	i := sort.Search(len(r.marks), after)
	if i == len(r.marks) {
		return 0 // behind the last mark comes the first one
	}
	return i
}

// sort puts the marks in order. Two servers can stand on the same place: with
// 100,000 marks on 4 billion places that is likely. Then the name decides, so
// that every client gets the same ring, whoever it heard of first.
func (r *Ring) sort() {
	slices.SortFunc(r.marks, func(a, b mark) int {
		if a.pos != b.pos {
			return cmp.Compare(a.pos, b.pos)
		}
		return strings.Compare(a.node, b.node)
	})
}
