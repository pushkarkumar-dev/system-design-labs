// Package v1 remembers what was removed.
//
// It keeps two sets, and both of them only ever grow: everything that was
// added, and everything that was removed. An item is on the list when it is in
// the first set and not in the second. Now a remove travels from phone to
// phone just like an add. (The usual name is 2P-Set, two-phase set.)
//
// What goes wrong: the second set never forgets. An item that was removed once
// can never come back. Next week nobody can put milk on the list.
package v1

import (
	"maps"
	"slices"
)

type List struct {
	added   map[string]bool
	removed map[string]bool
}

func New() *List {
	return &List{added: map[string]bool{}, removed: map[string]bool{}}
}

func (l *List) Add(item string) {
	l.added[item] = true
}

// Remove only takes off what stands on the list. Otherwise a slip of the
// finger would ban an item that nobody has added yet.
func (l *List) Remove(item string) {
	if l.Has(item) {
		l.removed[item] = true
	}
}

func (l *List) Has(item string) bool {
	return l.added[item] && !l.removed[item]
}

// Merge takes over both sets of the other phone.
func (l *List) Merge(other *List) {
	for item := range other.added {
		l.added[item] = true
	}
	for item := range other.removed {
		l.removed[item] = true
	}
}

// Items is what stands on the list, in alphabetical order.
func (l *List) Items() []string {
	var items []string
	for item := range l.added {
		if l.Has(item) {
			items = append(items, item)
		}
	}
	slices.Sort(items)
	return items
}

// Size is how many entries this phone keeps, and sends when it syncs.
func (l *List) Size() int {
	return len(l.added) + len(l.removed)
}

// Copy is what a phone sends to another one, and also what a backup holds.
func (l *List) Copy() *List {
	return &List{added: maps.Clone(l.added), removed: maps.Clone(l.removed)}
}
