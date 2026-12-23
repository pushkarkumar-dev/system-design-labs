// Package v0 is a shopping list as a plain set of items.
//
// Every phone changes its own copy, without asking anybody. When two phones
// meet, Merge keeps everything that one of the two has. So no added item gets
// lost, in whatever order the phones meet and however often.
//
// What goes wrong: a remove. "Ana crossed milk off" and "Ana never had milk"
// look the same in a plain set. The next merge with a phone that still has
// milk puts it back.
package v0

import (
	"maps"
	"slices"
)

type List struct {
	items map[string]bool
}

func New() *List {
	return &List{items: map[string]bool{}}
}

func (l *List) Add(item string) {
	l.items[item] = true
}

func (l *List) Remove(item string) {
	delete(l.items, item)
}

// Merge takes over everything that the other phone has.
func (l *List) Merge(other *List) {
	for item := range other.items {
		l.items[item] = true
	}
}

// Items is what stands on the list, in alphabetical order.
func (l *List) Items() []string {
	return slices.Sorted(maps.Keys(l.items))
}

// Size is how many entries this phone keeps, and sends when it syncs.
func (l *List) Size() int {
	return len(l.items)
}

// Copy is what a phone sends to another one, and also what a backup holds.
func (l *List) Copy() *List {
	return &List{items: maps.Clone(l.items)}
}
