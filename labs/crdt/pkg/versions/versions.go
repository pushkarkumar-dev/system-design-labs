// Package versions puts the four lists behind one switch: the same phones and
// the same story, with another version of the list on every phone. The tests and
// the demo use it.
package versions

import (
	"github.com/pushkar1005/system-design-labs/labs/crdt/pkg/v0"
	"github.com/pushkar1005/system-design-labs/labs/crdt/pkg/v1"
	"github.com/pushkar1005/system-design-labs/labs/crdt/pkg/v2"
	"github.com/pushkar1005/system-design-labs/labs/crdt/pkg/v3"
)

// Phones are some phones that all run the same version. A phone is there as
// soon as somebody uses its name.
type Phones interface {
	Add(phone, item string)
	Remove(phone, item string)
	Items(phone string) []string
	Size(phone string) int

	// Sync merges both ways. Afterwards both phones know the same.
	Sync(a, b string)
	// Send only puts the copy of a phone into the mail. It gets there when the
	// function that it returns is called: late, twice or never.
	Send(from, to string) (arrive func())
	// Backup saves a phone. The function that it returns puts it back.
	Backup(phone string) (restore func())
}

type Version struct {
	Name string
	Open func() Phones
}

var All = []Version{
	{"v0", func() Phones { return open(func(string) *v0.List { return v0.New() }) }},
	{"v1", func() Phones { return open(func(string) *v1.List { return v1.New() }) }},
	{"v2", func() Phones { return open(v2.New) }},
	{"v3", func() Phones { return open(v3.New) }},
}

// list is what all four versions can do. L is the list type itself.
type list[L any] interface {
	Add(item string)
	Remove(item string)
	Merge(other L)
	Items() []string
	Size() int
	Copy() L
}

type phones[L list[L]] struct {
	fresh func(phone string) L
	lists map[string]L
}

func open[L list[L]](fresh func(phone string) L) Phones {
	return &phones[L]{fresh, map[string]L{}}
}

func (p *phones[L]) of(phone string) L {
	if _, ok := p.lists[phone]; !ok {
		p.lists[phone] = p.fresh(phone)
	}
	return p.lists[phone]
}

func (p *phones[L]) Add(phone, item string)      { p.of(phone).Add(item) }
func (p *phones[L]) Remove(phone, item string)   { p.of(phone).Remove(item) }
func (p *phones[L]) Items(phone string) []string { return p.of(phone).Items() }
func (p *phones[L]) Size(phone string) int       { return p.of(phone).Size() }

func (p *phones[L]) Sync(a, b string) {
	p.of(a).Merge(p.of(b))
	p.of(b).Merge(p.of(a))
}

func (p *phones[L]) Send(from, to string) (arrive func()) {
	letter := p.of(from).Copy()
	return func() { p.of(to).Merge(letter) }
}

func (p *phones[L]) Backup(phone string) (restore func()) {
	saved := p.of(phone).Copy()
	return func() { p.lists[phone] = saved.Copy() }
}
