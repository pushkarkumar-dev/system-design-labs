package shop_test

import (
	"context"
	"fmt"
	"io"
	"sync"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/observability/pkg/obs"
	"github.com/pushkar1005/system-design-labs/labs/observability/pkg/shop"
)

func open(t *testing.T, v obs.Version, clock obs.Clock) *shop.Shop {
	t.Helper()
	s, err := shop.Open(v, clock)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(s.Close)
	return s
}

func tracing() *obs.Tracing {
	return obs.NewTracing(obs.NewHistogram(obs.Borders), obs.NewLog(io.Discard, 10_000), obs.RandomID)
}

// sell sends 99 customers for bread, and Fay for something else.
func sell(t *testing.T, s *shop.Shop, item string) (status int) {
	t.Helper()
	for i := 1; i <= 100; i++ {
		customer, buys := fmt.Sprintf("customer-%d", i), "bread"
		if i == 60 {
			customer, buys = "fay", item
		}
		got, err := s.Buy(context.Background(), customer, buys)
		if err != nil {
			t.Fatal(err)
		}
		if customer == "fay" {
			status = got
		} else if got != 200 {
			t.Fatalf("%s got a %d for bread", customer, got)
		}
	}
	return status
}

func of(customer string) obs.Match {
	return func(r obs.Request) bool { return r.Customer == customer }
}

// faysTrace goes the way that a person goes: from the last bar to its trace.
func faysTrace(t *testing.T, v *obs.Tracing, bar int) []obs.Request {
	t.Helper()
	last, ok := v.Example("gateway", bar)
	if !ok || last.Customer != "fay" {
		t.Fatalf("bar %d of the gateway leads to %+v", bar, last)
	}
	return v.Trace(last.Trace)
}

func names(spans []obs.Request) (all []string) {
	for _, r := range spans {
		all = append(all, r.Service)
	}
	return all
}

func same(a []string, b ...string) bool { return fmt.Sprint(a) == fmt.Sprint(b) }

// ── a trace goes through all services ───────────────────────────────────────

// Before the fix every service started a new trace: Go writes the header as
// "Traceparent", and the lab looked for "traceparent" in a plain map.
func TestOneRequestIsOneTraceInThreeServices(t *testing.T) {
	v := tracing()
	s := open(t, v, obs.NewJumpClock())
	if _, err := s.Buy(context.Background(), "ana", "bread"); err != nil {
		t.Fatal(err)
	}
	first := v.Log.Find(of("ana"))[0]
	spans := v.Trace(first.Trace)
	if !same(names(spans), "gateway", "orders", "stock") {
		t.Fatalf("the trace has %v", names(spans))
	}
	if spans[0].Parent != "" || spans[1].Parent != spans[0].Span || spans[2].Parent != spans[1].Span {
		t.Errorf("the pieces do not hang together: %+v", spans)
	}
}

func TestCustomersAtTheSameTimeDoNotMixUpTheirTraces(t *testing.T) {
	v := tracing()
	s := open(t, v, obs.NewJumpClock())
	var all sync.WaitGroup
	for i := 0; i < 40; i++ {
		all.Add(1)
		go func() {
			defer all.Done()
			if _, err := s.Buy(context.Background(), fmt.Sprint("customer-", i), "bread"); err != nil {
				t.Error(err)
			}
		}()
	}
	all.Wait()
	for i := 0; i < 40; i++ {
		lines := v.Log.Find(of(fmt.Sprint("customer-", i)))
		if len(lines) != 2 || lines[0].Trace != lines[1].Trace || len(v.Trace(lines[0].Trace)) != 3 {
			t.Errorf("customer %d: %+v", i, lines)
		}
	}
}

// ── Fay buys a cake: stock takes two seconds, for her alone ─────────────────

func TestSlowV0SaysThatAllIsFine(t *testing.T) {
	v := obs.NewAverage()
	sell(t, open(t, v, obs.NewJumpClock()), "cake")
	if got := v.Mean("gateway"); got != 29.9 {
		t.Errorf("the average is %g ms, want 29.9", got)
	}
}

func TestSlowV1ShowsThatSomebodyWaited(t *testing.T) {
	v := obs.NewHistogram(obs.Borders)
	sell(t, open(t, v, obs.NewJumpClock()), "cake")
	for _, service := range []string{"gateway", "orders", "stock"} {
		if slow, all, _ := v.Slower(service, 1000); slow != 1 || all != 100 {
			t.Errorf("%s: %d of %d slower than a second, want 1 of 100", service, slow, all)
		}
	}
}

func TestSlowV2KnowsFayAndPointsAtTheWrongService(t *testing.T) {
	v := obs.NewLog(io.Discard, 10_000)
	sell(t, open(t, v, obs.NewJumpClock()), "cake")
	lines := v.Find(of("fay"))
	if !same(names(lines), "orders", "gateway") || lines[0].Ms != 1999 || lines[1].Ms != 2000 {
		t.Errorf("the search for Fay finds %+v", lines)
	}
	slow := v.Find(func(r obs.Request) bool { return r.Service == "stock" && r.Ms > 1000 })
	if len(slow) != 1 || slow[0].Customer != "" {
		t.Errorf("the line that matters: %+v, want one without a name", slow)
	}
}

func TestSlowV3FindsStock(t *testing.T) {
	v := tracing()
	sell(t, open(t, v, obs.NewJumpClock()), "cake")
	spans := faysTrace(t, v, 8)
	if slowest := obs.Slowest(spans); slowest.Service != "stock" || obs.Own(spans, slowest) != 1997 {
		t.Errorf("look at %+v", slowest)
	}
}

// ── Fay buys a cake, Gus buys wine: two reasons, the same two seconds ───────

func TestTwoReasonsLookTheSameInV2(t *testing.T) {
	v := obs.NewLog(io.Discard, 10_000)
	fayAndGus(t, open(t, v, obs.NewJumpClock()))
	for _, customer := range []string{"fay", "gus"} {
		lines := v.Find(of(customer))
		if !same(names(lines), "orders", "gateway") || lines[0].Ms != 1999 || lines[1].Ms != 2000 {
			t.Errorf("the search for %s finds %+v", customer, lines)
		}
	}
}

func TestTwoReasonsAreTwoPlacesInV3(t *testing.T) {
	v := tracing()
	fayAndGus(t, open(t, v, obs.NewJumpClock()))
	for customer, want := range map[string]string{"fay": "stock 1997", "gus": "orders 1992"} {
		spans := v.Trace(v.Log.Find(of(customer))[0].Trace)
		slowest := obs.Slowest(spans)
		if got := fmt.Sprint(slowest.Service, " ", obs.Own(spans, slowest)); got != want {
			t.Errorf("%s: %s, want %s", customer, got, want)
		}
	}
}

func fayAndGus(t *testing.T, s *shop.Shop) {
	t.Helper()
	for customer, item := range map[string]string{"fay": "cake", "gus": "wine"} {
		if _, err := s.Buy(context.Background(), customer, item); err != nil {
			t.Fatal(err)
		}
	}
}

// ── Fay buys eggs: stock crashes ────────────────────────────────────────────

func TestCrashLeavesAMarkInEveryVersion(t *testing.T) {
	average := obs.NewAverage()
	if status := sell(t, open(t, average, obs.NewJumpClock()), "eggs"); status != 502 {
		t.Errorf("Fay got a %d", status)
	}
	if got := average.Mean("gateway"); got != 10 {
		t.Errorf("v0: %g ms. The crash is as fast as a sale", got)
	}

	bars := obs.NewHistogram(obs.Borders)
	sell(t, open(t, bars, obs.NewJumpClock()), "eggs")
	if bars.Rows() != 6 || bars.Failed("gateway") != 1 { // three services, each with 200 and with an error
		t.Errorf("v1: %d rows, %d failed, want 6 and 1", bars.Rows(), bars.Failed("gateway"))
	}

	lines := obs.NewLog(io.Discard, 10_000)
	sell(t, open(t, lines, obs.NewJumpClock()), "eggs")
	for _, r := range lines.Find(of("fay")) {
		if r.Status != 502 {
			t.Errorf("v2: %+v", r)
		}
	}

	traces := tracing()
	sell(t, open(t, traces, obs.NewJumpClock()), "eggs")
	last := traces.Log.Find(of("fay"))[0]
	got := ""
	for _, r := range traces.Trace(last.Trace) {
		got += fmt.Sprintf("%s %d, ", r.Service, r.Status)
	}
	if want := "gateway 502, orders 502, stock 500, "; got != want {
		t.Errorf("v3: %s want %s", got, want)
	}
}

// ── a service does not hand the trace on ────────────────────────────────────

func TestALostHeaderMakesTheTraceBlameTheWrongService(t *testing.T) {
	for _, forgets := range []string{"gateway", "orders"} {
		v := tracing()
		s := open(t, v, obs.NewJumpClock())
		s.Forgets = forgets
		sell(t, s, "cake")
		spans := faysTrace(t, v, 8)
		if got := obs.Slowest(spans).Service; got != forgets {
			t.Errorf("%s forgets the header, and the trace points at %s", forgets, got)
		}
		orphan := v.Log.Find(func(r obs.Request) bool { return r.Service == "stock" && r.Ms > 1000 })
		if len(orphan) != 1 || orphan[0].Trace == spans[0].Trace {
			t.Errorf("stock is still in the trace: %+v", orphan)
		}
	}
}

// ── Fay buys ice: stock never answers ───────────────────────────────────────

// All versions write their mark at the end of a request. While it hangs, none
// of them shows anything.
func TestARequestThatHangsLeavesNoMarkUntilSheGivesUp(t *testing.T) {
	average, bars, lines, traces := obs.NewAverage(), obs.NewHistogram(obs.Borders), obs.NewLog(io.Discard, 100), tracing()
	for name, version := range map[string]struct {
		obs.Version
		marks func() int
	}{
		"v0": {average, func() int { return int(average.Mean("stock")) }},
		"v1": {bars, func() int { _, all, _ := bars.Slower("stock", 1000); return all }},
		"v2": {lines, func() int { return len(lines.Find(func(obs.Request) bool { return true })) }},
		"v3": {traces, func() int { return len(traces.Log.Find(func(obs.Request) bool { return true })) }},
	} {
		clock := obs.NewJumpClock()
		s := open(t, version.Version, clock)
		ctx, giveUp := context.WithCancel(context.Background())
		gone := make(chan error)
		go func() { _, err := s.Buy(ctx, "fay", "ice"); gone <- err }()

		// after 10 ms on this clock all three services work on it
		for start := obs.NewJumpClock().Now(); clock.Now().Sub(start) < 10*time.Millisecond; {
			time.Sleep(time.Millisecond)
		}
		clock.Sleep(30 * time.Second)
		if n := version.marks(); n != 0 {
			t.Errorf("%s: %d marks while Fay waits", name, n)
		}
		giveUp()
		if <-gone == nil {
			t.Errorf("%s: Fay got her ice", name)
		}
		s.Close() // waits until the services are done
		if version.marks() == 0 {
			t.Errorf("%s: Fay gave up after 30 seconds, and there is no mark of it", name)
		}
	}
	if slow := bars.Bars("gateway"); slow[len(slow)-1] != 1 {
		t.Errorf("30 seconds belong into the last bar: %v", slow)
	}
	if got := bars.Percentile("gateway", 99); got != 10_000 {
		t.Errorf("p99 says %g ms, want the last border: 10000", got)
	}
}
