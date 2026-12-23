// Package v2 gives every add a tag of its own.
//
// The tag is the name of the phone and a number that goes up: ana 1, ana 2,
// ben 1. A remove crosses out the tags that this phone can see. So it takes off
// the adds it knows about, and never one that it has not heard of. Milk can be
// removed and added again, because the new add has a new tag. And when Ana
// removes milk while Ben adds it again, Ben's add stays.
// (The usual name is OR-Set, observed-remove set.)
//
// What goes wrong: the crossed-out tags stay for ever. Milk every week for a
// year is 52 tags that nobody needs, on every phone and in every sync.
package v2

import (
	"maps"
	"slices"
)

// Tag names one add. No two adds in the world have the same tag.
type Tag struct {
	Phone string
	N     int
}

type List struct {
	phone   string
	n       int            // the last number this phone gave out
	added   map[Tag]string // every add, and which item it was
	removed map[Tag]bool   // the adds that somebody crossed out
}

// New makes the list of one phone. Two phones must never have the same name.
func New(phone string) *List {
	return &List{phone: phone, added: map[Tag]string{}, removed: map[Tag]bool{}}
}

func (l *List) Add(item string) {
	l.n++
	tag := Tag{l.phone, l.n}
	l.added[tag] = item
}

// Remove crosses out every add of this item that this phone knows about.
func (l *List) Remove(item string) {
	for tag, name := range l.added {
		if name == item {
			l.removed[tag] = true
		}
	}
}

// Merge takes over the adds and the crossed-out tags of the other phone.
func (l *List) Merge(other *List) {
	for tag, item := range other.added {
		l.added[tag] = item
	}
	for tag := range other.removed {
		l.removed[tag] = true
	}
}

// Items is what stands on the list, in alphabetical order. An item is there
// when at least one of its adds is not crossed out.
func (l *List) Items() []string {
	there := map[string]bool{}
	for tag, item := range l.added {
		if !l.removed[tag] {
			there[item] = true
		}
	}
	return slices.Sorted(maps.Keys(there))
}

// Size is how many entries this phone keeps, and sends when it syncs.
func (l *List) Size() int {
	return len(l.added) + len(l.removed)
}

// Copy is what a phone sends to another one, and also what a backup holds.
func (l *List) Copy() *List {
	return &List{phone: l.phone, n: l.n, added: maps.Clone(l.added), removed: maps.Clone(l.removed)}
}
