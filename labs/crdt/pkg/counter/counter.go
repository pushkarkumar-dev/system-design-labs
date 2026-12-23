// Package counter counts on many phones, without asking anybody.
//
// Every phone has a number of its own, and only it may raise that number. The
// total is the sum of all numbers. Merge takes the larger number for every
// phone. So a sync may come late, twice or in another order, and nothing is
// counted twice. (The usual name is G-Counter, grow-only counter.)
package counter

import "maps"

type Counter struct {
	counts map[string]int // for every phone: how much it has counted
}

func New() *Counter {
	return &Counter{counts: map[string]int{}}
}

// Add counts n more on this phone. The numbers only go up, so a negative n is
// ignored: the next merge would undo it anyway. UpDown can count down.
func (c *Counter) Add(phone string, n int) {
	if n > 0 {
		c.counts[phone] += n
	}
}

func (c *Counter) Total() int {
	total := 0
	for _, n := range c.counts {
		total += n
	}
	return total
}

// Merge takes the larger number for every phone.
func (c *Counter) Merge(other *Counter) {
	for phone, n := range other.counts {
		c.counts[phone] = max(c.counts[phone], n)
	}
}

// Size is how many numbers a sync sends when it sends everything.
func (c *Counter) Size() int {
	return len(c.counts)
}

// Copy is what a phone sends to another one when it sends everything.
func (c *Counter) Copy() *Counter {
	return &Counter{counts: maps.Clone(c.counts)}
}

// Since is a smaller message: only the numbers that went up since `known`, which
// is the last copy that the other side has for sure. The answer is a counter
// too, and Merge takes it like any other.
//
// This helps when few phones are busy. One busy phone out of a hundred is one
// number instead of a hundred. When all of them count, it is all hundred again.
func (c *Counter) Since(known *Counter) *Counter {
	news := New()
	for phone, n := range c.counts {
		if n > known.counts[phone] {
			news.counts[phone] = n
		}
	}
	return news
}

// UpDown can also count down. It is two counters that only go up: one for the
// ups and one for the downs. (The usual name is PN-Counter.)
type UpDown struct {
	ups, downs *Counter
}

func NewUpDown() *UpDown {
	return &UpDown{ups: New(), downs: New()}
}

func (u *UpDown) Add(phone string, n int) {
	u.ups.Add(phone, n)
	u.downs.Add(phone, -n)
}

func (u *UpDown) Total() int {
	return u.ups.Total() - u.downs.Total()
}

func (u *UpDown) Merge(other *UpDown) {
	u.ups.Merge(other.ups)
	u.downs.Merge(other.downs)
}
