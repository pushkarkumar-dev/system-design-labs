// Package v3 forgets removed items, and still knows that they are gone.
//
// A remove really deletes the tags. Instead of the crossed-out tags, a phone
// keeps one number for every phone: how many of its adds it has seen. That is
// enough to tell the two cases apart that v0 mixed up. When the other phone
// does not have a tag:
//
//   - it has not seen the add yet: the tag is news for it, keep it;
//   - it has seen the add and does not have it any more: somebody removed it.
//
// v3 shows the same items as v2 after every step (versions_test.go checks it
// on random histories). What it keeps no longer grows with every remove.
// (The usual name is optimized OR-Set, or OR-Set without tombstones.)
//
// What goes wrong: all of this trusts the numbers. A phone that comes back from
// an old backup gives out numbers a second time, and the others think they have
// seen those adds before. After a restore, a phone needs a new name. Check
// notices when that was forgotten, but only as long as the phone has not added
// anything new.
package v3

import (
	"fmt"
	"maps"
	"slices"
	"strconv"
	"strings"
)

// Tag names one add. No two adds in the world have the same tag.
type Tag struct {
	Phone string
	N     int
}

// List is the copy of one phone. As JSON it is also the message that one phone
// sends to another: {"phone":"ana","tags":{"ana:1":"milk"},"seen":{"ana":1}}
type List struct {
	Phone string         `json:"phone"`
	Tags  map[Tag]string `json:"tags"` // the adds that are on the list now
	Seen  map[string]int `json:"seen"` // for every phone: its last add that got here
}

// New makes the list of one phone. Two phones must never have the same name.
func New(phone string) *List {
	return &List{Phone: phone, Tags: map[Tag]string{}, Seen: map[string]int{}}
}

func (l *List) Add(item string) {
	l.Remove(item) // the new tag stands for the old ones
	l.Seen[l.Phone]++
	tag := Tag{l.Phone, l.Seen[l.Phone]}
	l.Tags[tag] = item
}

// Remove deletes every add of this item that this phone knows about.
func (l *List) Remove(item string) {
	for tag, name := range l.Tags {
		if name == item {
			delete(l.Tags, tag)
		}
	}
}

// Merge drops what the other phone has seen and removed, and takes over what is
// new here. Then this phone has seen everything that the other one has seen.
func (l *List) Merge(other *List) {
	for tag := range l.Tags {
		if other.saw(tag) && !other.has(tag) {
			delete(l.Tags, tag)
		}
	}
	for tag, item := range other.Tags {
		if !l.saw(tag) {
			l.Tags[tag] = item
		}
	}
	for phone, n := range other.Seen {
		l.Seen[phone] = max(l.Seen[phone], n)
	}
}

func (l *List) saw(tag Tag) bool {
	return tag.N <= l.Seen[tag.Phone]
}

func (l *List) has(tag Tag) bool {
	_, ok := l.Tags[tag]
	return ok
}

// Items is what stands on the list, in alphabetical order.
func (l *List) Items() []string {
	return slices.Compact(slices.Sorted(maps.Values(l.Tags)))
}

// Size is how many entries this phone keeps, and sends when it syncs.
func (l *List) Size() int {
	return len(l.Tags) + len(l.Seen)
}

// Copy is what a phone sends to another one, and also what a backup holds.
func (l *List) Copy() *List {
	return &List{Phone: l.Phone, Tags: maps.Clone(l.Tags), Seen: maps.Clone(l.Seen)}
}

// Check looks at a copy that came from outside, before it is merged.
func (l *List) Check(other *List) error {
	if other.Phone == "" || other.Phone == l.Phone {
		return fmt.Errorf("the other phone needs a name of its own, not %q", other.Phone)
	}
	for tag := range other.Tags {
		if tag.N < 1 || !other.saw(tag) {
			return fmt.Errorf("%s sends the add %s:%d, but has not seen it", other.Phone, tag.Phone, tag.N)
		}
	}
	// nobody can have seen an add of mine that I have not made
	if theirs, mine := other.Seen[l.Phone], l.Seen[l.Phone]; theirs > mine {
		return fmt.Errorf(
			"%s has seen %d adds of %s, but there are only %d here: this is an old copy, and it needs a new name",
			other.Phone, theirs, l.Phone, mine)
	}
	return nil
}

// In JSON a tag is "ana:1", so that it can be the key of an object.

func (t Tag) MarshalText() ([]byte, error) {
	return []byte(t.Phone + ":" + strconv.Itoa(t.N)), nil
}

func (t *Tag) UnmarshalText(text []byte) error {
	colon := strings.LastIndex(string(text), ":")
	if colon < 0 {
		return fmt.Errorf("%q is not a tag", text)
	}
	n, err := strconv.Atoi(string(text[colon+1:]))
	if err != nil {
		return fmt.Errorf("%q is not a tag", text)
	}
	*t = Tag{string(text[:colon]), n}
	return nil
}
