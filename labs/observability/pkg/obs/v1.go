package obs

import (
	"fmt"
	"math"
	"slices"
	"sync"
)

// Borders are the right edges of the bars, in ms. The Prometheus client for Go
// takes the same ones when you name none.
var Borders = []float64{5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000}

// Labels split the requests into groups. Every new combination gets a row of
// bars of its own, so a label must not have many different values.
type Labels struct {
	Service string
	Status  int
}

// Bar is the name of one bar: whose it is, and which one from the left.
type Bar struct {
	Labels
	Index int
}

// Histogram is v1: a row of bars for each group. A request raises the bar for
// its time, so a slow one stands alone, far to the right.
//
// It stays as small as v0, no matter how many requests come. And it shows that
// somebody waited two seconds. It cannot say who.
type Histogram struct {
	mu      sync.Mutex
	borders []float64
	rows    map[Labels][]int
	total   map[Labels]float64
}

// NewHistogram wants the borders in order. One more bar, for everything slower
// than the last border, comes by itself.
func NewHistogram(borders []float64) *Histogram {
	if len(borders) == 0 || !slices.IsSorted(borders) {
		panic("obs: borders must go up")
	}
	return &Histogram{
		borders: slices.Clone(borders),
		rows:    map[Labels][]int{},
		total:   map[Labels]float64{},
	}
}

func (h *Histogram) Done(r Request) { h.Count(r) }

// Count raises one bar by one, and says which.
func (h *Histogram) Count(r Request) Bar {
	h.mu.Lock()
	defer h.mu.Unlock()
	who := Labels{r.Service, r.Status}
	row, known := h.rows[who]
	if !known {
		row = make([]int, len(h.borders)+1)
		h.rows[who] = row
	}
	i := h.place(r.Ms)
	row[i]++
	h.total[who] += r.Ms
	return Bar{who, i}
}

// place finds the first border that a time does not go over.
func (h *Histogram) place(ms float64) int {
	for i, border := range h.borders {
		if ms <= border {
			return i
		}
	}
	return len(h.borders)
}

// Bars adds up the rows of one service. A bar counts only its own requests.
func (h *Histogram) Bars(service string) []int {
	h.mu.Lock()
	defer h.mu.Unlock()
	sum := make([]int, len(h.borders)+1)
	for who, row := range h.rows {
		if who.Service != service {
			continue
		}
		for i, n := range row {
			sum[i] += n
		}
	}
	return sum
}

// Rows says how many rows of bars there are. It grows with the labels, and
// never with the number of requests.
func (h *Histogram) Rows() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.rows)
}

// Failed counts the requests of a service that ended with an error of its own
// or of a service behind it.
func (h *Histogram) Failed(service string) int {
	h.mu.Lock()
	defer h.mu.Unlock()
	failed := 0
	for who, row := range h.rows {
		if who.Service != service || who.Status < 500 {
			continue
		}
		for _, n := range row {
			failed += n
		}
	}
	return failed
}

// Slower counts the requests that took longer than a border, and all of them.
// The bars know nothing about a time between two borders, so that is an error.
func (h *Histogram) Slower(service string, than float64) (slow, all int, err error) {
	at := slices.Index(h.borders, than)
	if at < 0 {
		return 0, 0, fmt.Errorf("there is no border at %g ms", than)
	}
	for i, n := range h.Bars(service) {
		all += n
		if i > at {
			slow += n
		}
	}
	return slow, all, nil
}

// Percentile works like histogram_quantile in Prometheus: p percent of the
// requests were at least this fast. It sees only the bars. So it guesses
// inside a bar, and everything after the last border looks like that border.
func (h *Histogram) Percentile(service string, p float64) float64 {
	bars := h.Bars(service)
	all := 0
	for _, n := range bars {
		all += n
	}
	if all == 0 {
		return math.NaN()
	}
	rank := p * float64(all) / 100
	before := 0.0 // requests in the bars to the left
	left := 0.0   // the left edge of this bar
	for i, border := range h.borders {
		n := float64(bars[i])
		if n > 0 && before+n >= rank {
			return left + (border-left)*(rank-before)/n
		}
		before += n
		left = border
	}
	return h.borders[len(h.borders)-1]
}
