// Package versions puts the four clocks behind one switch: the same machines
// and the same story, with another kind of clock in every machine. The tests
// and the demo use it.
package versions

import (
	"slices"

	"dev.pushkar/logical-clocks/pkg/v0"
	"dev.pushkar/logical-clocks/pkg/v1"
	"dev.pushkar/logical-clocks/pkg/v2"
	"dev.pushkar/logical-clocks/pkg/v3"
)

// Time is the real time, and how wrong the clock on the wall of each machine is.
type Time struct {
	Now   int64            // milliseconds since 1970
	Ahead map[string]int64 // for each machine, in milliseconds. A slow clock has a minus
}

func (t *Time) at(machine string) func() int64 {
	return func() int64 { return t.Now + t.Ahead[machine] }
}

// Machines all have the same kind of clock. They write what happens into one
// log. A machine is there as soon as somebody uses its name.
type Machines interface {
	// Event writes down something that happens on a machine.
	Event(machine, what string)
	// Send writes down that a message leaves. Call the function that it returns
	// when the message arrives: late, or never.
	Send(machine, what string) (arrive func(machine, what string) error)
	// Log is everything that was written down, sorted by the stamps.
	Log() []Line
	// Compare is all that the stamps can say about two events: Before, After or
	// AtTheSameTime.
	Compare(what, other string) string
}

type Line struct{ Stamp, What string }

const (
	Before        = "before"
	After         = "after"
	AtTheSameTime = "at the same time"
)

type Version struct {
	Name string
	Open func(t *Time) Machines
}

var All = []Version{
	{"v0", func(t *Time) Machines {
		return open(func(name string) clock[v0.Stamp] {
			c := v0.New(name, t.at(name))
			return clock[v0.Stamp]{c.Event, never(c.Receive)}
		})
	}},
	{"v1", func(t *Time) Machines {
		return open(func(name string) clock[v1.Stamp] {
			c := v1.New(name)
			return clock[v1.Stamp]{c.Event, never(c.Receive)}
		})
	}},
	{"v2", func(t *Time) Machines {
		return open(func(name string) clock[v2.Stamp] {
			c := v2.New(name)
			return clock[v2.Stamp]{c.Event, never(c.Receive)}
		})
	}},
	{"v3", func(t *Time) Machines {
		return open(func(name string) clock[v3.Stamp] {
			c := v3.New(name, t.at(name))
			return clock[v3.Stamp]{c.Event, c.Receive}
		})
	}},
}

// never: v0, v1 and v2 never refuse a message.
func never[S any](receive func(S) S) func(S) (S, error) {
	return func(msg S) (S, error) { return receive(msg), nil }
}

type stamp[S any] interface {
	Compare(S) int
	String() string
}

type clock[S any] struct {
	event   func() S
	receive func(S) (S, error)
}

type entry[S any] struct {
	stamp S
	what  string
}

type machines[S stamp[S]] struct {
	fresh  func(name string) clock[S]
	clocks map[string]clock[S]
	log    []entry[S]
}

func open[S stamp[S]](fresh func(name string) clock[S]) Machines {
	return &machines[S]{fresh: fresh, clocks: map[string]clock[S]{}}
}

func (m *machines[S]) of(machine string) clock[S] {
	if _, ok := m.clocks[machine]; !ok {
		m.clocks[machine] = m.fresh(machine)
	}
	return m.clocks[machine]
}

func (m *machines[S]) Event(machine, what string) {
	m.log = append(m.log, entry[S]{m.of(machine).event(), what})
}

func (m *machines[S]) Send(machine, what string) func(machine, what string) error {
	sent := m.of(machine).event()
	m.log = append(m.log, entry[S]{sent, what})
	return func(machine, what string) error {
		stamp, err := m.of(machine).receive(sent)
		if err == nil {
			m.log = append(m.log, entry[S]{stamp, what})
		}
		return err
	}
}

func (m *machines[S]) Log() []Line {
	// The lines of many machines come together in any order. Here the last one
	// comes first, so that two equal stamps cannot look right by luck.
	sorted := slices.Clone(m.log)
	slices.Reverse(sorted)
	slices.SortStableFunc(sorted, func(a, b entry[S]) int { return a.stamp.Compare(b.stamp) })
	var lines []Line
	for _, e := range sorted {
		lines = append(lines, Line{e.stamp.String(), e.what})
	}
	return lines
}

func (m *machines[S]) Compare(what, other string) string {
	a, b := m.find(what), m.find(other)
	// only v2 can say this
	if v, ok := any(a).(interface{ AtTheSameTime(S) bool }); ok && v.AtTheSameTime(b) {
		return AtTheSameTime
	}
	if a.Compare(b) < 0 {
		return Before
	}
	return After
}

func (m *machines[S]) find(what string) S {
	i := slices.IndexFunc(m.log, func(e entry[S]) bool { return e.what == what })
	return m.log[i].stamp
}
