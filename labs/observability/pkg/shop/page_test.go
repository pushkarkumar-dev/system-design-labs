package shop_test

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"slices"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/observability/pkg/obs"
)

// The page of this lab has a shop too, written in JavaScript. testdata/page.json
// holds customers that it has served, and what its four versions said about them.
// Here the same people go to the real shop, and every version has to say the same.
//
//	node tools/labs_check.mjs observability --write
//
// makes the file again when the page has changed.
type group struct {
	Name    string
	Forgets string
	Keep    int
	Buys    [][2]string
	Mean    [3]float64
	Bars    [3][]int
	Failed  [3]int
	P99     float64
	Rows    int
	Lines   []string
	Traces  []struct {
		Customer string
		Slowest  string
		Own      []string
	}
}

// every is all four versions at once.
type every struct {
	v0 *obs.Average
	v1 *obs.Histogram
	v2 *obs.Log
	*obs.Tracing
}

func (e every) Begin(r *obs.Request, h http.Header) { e.Tracing.Begin(r, h) }

func (e every) Done(r obs.Request) {
	e.v0.Done(r)
	e.v1.Done(r)
	e.v2.Done(r)
	e.Tracing.Done(r)
}

func (e every) pieces() (n int) {
	for _, service := range []string{"gateway", "orders", "stock"} {
		for _, bar := range e.v1.Bars(service) {
			n += bar
		}
	}
	return n
}

func TestThePageSaysTheSame(t *testing.T) {
	data, err := os.ReadFile("testdata/page.json")
	if err != nil {
		t.Fatal(err)
	}
	var page struct{ Groups []group }
	if err := json.Unmarshal(data, &page); err != nil {
		t.Fatal(err)
	}
	if len(page.Groups) < 8 {
		t.Fatalf("only %d groups of customers", len(page.Groups))
	}
	for _, g := range page.Groups {
		t.Run(g.Name, func(t *testing.T) { g.compare(t) })
	}
}

func (g group) compare(t *testing.T) {
	clock := obs.NewJumpClock()
	newLog := func() *obs.Log { return obs.NewLog(io.Discard, g.Keep) }
	v := every{obs.NewAverage(), obs.NewHistogram(obs.Borders), newLog(),
		obs.NewTracing(obs.NewHistogram(obs.Borders), newLog(), obs.RandomID)}
	s := open(t, v, clock)
	s.Forgets = g.Forgets
	for i, buy := range g.Buys {
		customer, item := buy[0], buy[1]
		if item != "ice" {
			if _, err := s.Buy(context.Background(), customer, item); err != nil {
				t.Fatal(err)
			}
			continue
		}
		// Ice never comes. The customer gives up after 30 seconds.
		ctx, giveUp := context.WithCancel(context.Background())
		start, gone := clock.Now(), make(chan bool)
		go func() { _, _ = s.Buy(ctx, customer, item); close(gone) }()
		wait(t, func() bool { return clock.Now().Sub(start) == 10*time.Millisecond })
		clock.Sleep(29_990 * time.Millisecond)
		giveUp()
		<-gone
		wait(t, func() bool { return v.pieces() == 3*(i+1) })
	}

	for i, service := range []string{"gateway", "orders", "stock"} {
		if got := v.v0.Mean(service); math.Abs(got-g.Mean[i]) > 1e-6 {
			t.Errorf("v0: the average of %s is %v, and the page says %v", service, got, g.Mean[i])
		}
		if got := v.v1.Bars(service); !slices.Equal(got, g.Bars[i]) {
			t.Errorf("v1: the bars of %s are %v, and the page says %v", service, got, g.Bars[i])
		}
		if got := v.v1.Failed(service); got != g.Failed[i] {
			t.Errorf("v1: %d failed in %s, and the page says %d", got, service, g.Failed[i])
		}
	}
	if got := v.v1.Percentile("gateway", 99); math.Abs(got-g.P99) > 1e-6 {
		t.Errorf("v1: p99 is %v, and the page says %v", got, g.P99)
	}
	if got := v.v1.Rows(); got != g.Rows {
		t.Errorf("v1: %d rows, and the page says %d", got, g.Rows)
	}
	var lines []string
	for _, r := range v.v2.Find(func(obs.Request) bool { return true }) {
		lines = append(lines, fmt.Sprintf("%s %s %d %g", r.Service, r.Customer, r.Status, r.Ms))
	}
	slices.Sort(lines)
	if !slices.Equal(lines, g.Lines) {
		t.Errorf("v2: the lines are\n%q\nand the page says\n%q", lines, g.Lines)
	}
	for _, want := range g.Traces {
		var first obs.Request
		for _, r := range v.Log.Find(of(want.Customer)) {
			if r.Service == "gateway" {
				first = r
			}
		}
		spans := v.Trace(first.Trace)
		var own []string
		for _, r := range spans {
			own = append(own, fmt.Sprintf("%s %g", r.Service, obs.Own(spans, r)))
		}
		if !slices.Equal(own, want.Own) || obs.Slowest(spans).Service != want.Slowest {
			t.Errorf("v3: the trace of %s is %v with %s, and the page says %v with %s",
				want.Customer, own, obs.Slowest(spans).Service, want.Own, want.Slowest)
		}
	}
}

func wait(t *testing.T, until func() bool) {
	t.Helper()
	for end := time.Now().Add(10 * time.Second); !until(); time.Sleep(time.Millisecond) {
		if time.Now().After(end) {
			t.Fatal("ten seconds, and it has not happened")
		}
	}
}
