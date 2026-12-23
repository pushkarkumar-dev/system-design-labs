package v3

import (
	"math"
	"math/rand/v2"
	"testing"
)

const noon = 1_800_000_000_000

func TestTheStampFollowsTheClockOnTheWall(t *testing.T) {
	now := int64(noon)
	ana := New("ana", func() int64 { return now })
	for _, step := range []struct {
		wall int64
		want Stamp
	}{
		{noon, Stamp{noon, 0, "ana"}},
		{noon, Stamp{noon, 1, "ana"}},            // the same millisecond
		{noon + 5, Stamp{noon + 5, 0, "ana"}},    // time goes on, the counter starts again
		{noon - 1000, Stamp{noon + 5, 1, "ana"}}, // the clock is set back: the stamp waits
		{noon + 6, Stamp{noon + 6, 0, "ana"}},    // the clock has caught up
	} {
		now = step.wall
		if got := ana.Event(); got != step.want {
			t.Errorf("the wall shows %d, the stamp is %v, want %v", step.wall, got, step.want)
		}
	}
}

func TestAMessageFromAFastClock(t *testing.T) {
	ben := New("ben", func() int64 { return noon })
	got, err := ben.Receive(Stamp{noon + 5_000, 3, "ana"})
	if want := (Stamp{noon + 5_000, 4, "ben"}); err != nil || got != want {
		t.Errorf("Ben has %v (%v), want %v", got, err, want)
	}
}

// One message from the year 2286 used to carry this clock along for ever.
func TestAMessageFromTooFarAheadIsRefused(t *testing.T) {
	ben := New("ben", func() int64 { return noon })
	before := ben.Event()
	for _, wall := range []int64{noon + MaxAhead + 1, 9_999_999_999_999, math.MaxInt64} {
		if got, err := ben.Receive(Stamp{wall, 0, "ana"}); err == nil {
			t.Errorf("Ben accepts a message from %d and has %v", wall, got)
		}
	}
	if got := ben.Event(); got != (Stamp{before.Wall, before.Counter + 1, "ben"}) {
		t.Errorf("the refused messages moved the clock from %v to %v", before, got)
	}
	if _, err := ben.Receive(Stamp{noon + MaxAhead, 0, "ana"}); err != nil {
		t.Errorf("exactly at the limit is allowed: %v", err)
	}
}

// The counter has 16 bits. After 65,535 it used to start again at 0 with the
// same time, and the clock ran backwards.
func TestAFullCounter(t *testing.T) {
	ana := New("ana", func() int64 { return noon })
	last := ana.Event()
	for i := range 200_000 {
		next := ana.Event()
		if next.Compare(last) <= 0 {
			t.Fatalf("event %d: %v is followed by %v", i+2, last, next)
		}
		last = next
	}

	ben := New("ben", func() int64 { return noon })
	msg := Stamp{noon + 1, math.MaxUint16, "ana"}
	if got, err := ben.Receive(msg); err != nil || got.Compare(msg) <= 0 {
		t.Errorf("Ben reads at %v what Ana wrote at %v (%v)", got, msg, err)
	}
}

// The rules as the paper has them, with their four cases. This lab writes them
// shorter, and both have to give the same stamps.
// Kulkarni, Demirbas and others: Logical Physical Clocks and Consistent
// Snapshots in Globally Distributed Databases (2014)
type paper struct {
	l int64
	c uint16
}

func (p *paper) event(wall int64) {
	if wall > p.l {
		p.l, p.c = wall, 0
	} else {
		p.c++
	}
}

func (p *paper) receive(wall int64, msg Stamp) {
	l := max(p.l, msg.Wall, wall)
	switch {
	case l == p.l && l == msg.Wall:
		p.c = max(p.c, msg.Counter) + 1
	case l == p.l:
		p.c++
	case l == msg.Wall:
		p.c = msg.Counter + 1
	default:
		p.c = 0
	}
	p.l = l
}

func TestTheRulesOfThePaper(t *testing.T) {
	for seed := uint64(0); seed < 200; seed++ {
		random := rand.New(rand.NewPCG(seed, 1))
		now := int64(noon)
		ana, book := New("ana", func() int64 { return now }), &paper{}
		for range 200 {
			now += random.Int64N(7) - 3
			var got Stamp
			if random.IntN(2) == 0 {
				got = ana.Event()
				book.event(now)
			} else {
				msg := Stamp{now + random.Int64N(7) - 3, uint16(random.IntN(4)), "ben"}
				var err error
				if got, err = ana.Receive(msg); err != nil {
					t.Fatal(err)
				}
				book.receive(now, msg)
			}
			if want := (Stamp{book.l, book.c, "ana"}); got != want {
				t.Fatalf("seed %d: the stamp is %v, the paper says %v", seed, got, want)
			}
		}
	}
}
