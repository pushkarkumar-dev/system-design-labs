// cmd/demo sends the same hundred customers through the shop four times, and
// prints what each version can say about them afterwards.
//
//	go run ./cmd/demo                    Fay takes a cake, and Gus takes wine
//	go run ./cmd/demo -item eggs         Fay takes eggs, and stock crashes
//	go run ./cmd/demo -forgets orders    a cake and wine, and orders loses the trace
//
// The clock jumps instead of waiting, so every run prints the same.
package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"log"
	"strings"

	"github.com/pushkar1005/system-design-labs/labs/observability/pkg/obs"
	"github.com/pushkar1005/system-design-labs/labs/observability/pkg/shop"
)

var (
	item    = flag.String("item", "cake", "what Fay buys: cake is slow, eggs make stock crash, bread is fine")
	forgets = flag.String("forgets", "", "a service that does not hand the trace on: gateway or orders")
)

func main() {
	flag.Parse()
	if *item != "cake" && *item != "eggs" && *item != "bread" {
		log.Fatal("Fay buys cake, eggs or bread here. For ice she waits until she gives up: try it with cmd/server")
	}
	fmt.Printf("A hundred customers. 98 buy bread. Fay buys %s, and Gus buys wine.\n", *item)

	average := obs.NewAverage()
	sell(average)
	fmt.Println("\nv0, the average time of each service")
	for _, service := range []string{"gateway", "orders", "stock"} {
		fmt.Printf("  %-8s %7.1f ms\n", service, average.Mean(service))
	}

	bars := obs.NewHistogram(obs.Borders)
	sell(bars)
	fmt.Println("\nv1, the bars of the gateway")
	printBars(bars)
	fmt.Printf("  failed: %d\n", bars.Failed("gateway"))
	fmt.Printf("  99 of 100 were at least this fast: %.0f ms\n", bars.Percentile("gateway", 99))

	lines := obs.NewLog(io.Discard, 10_000)
	sell(lines)
	fmt.Println("\nv2, the lines with their names on them")
	for _, name := range []string{"fay", "gus"} {
		for _, r := range lines.Find(func(r obs.Request) bool { return r.Customer == name }) {
			fmt.Printf("  %s  %-8s %5.0f ms   status %d\n", name, r.Service, r.Ms, r.Status)
		}
	}

	tracing := obs.NewTracing(obs.NewHistogram(obs.Borders), obs.NewLog(io.Discard, 10_000), counter())
	sell(tracing)
	fmt.Println("\nv3, their traces")
	for _, name := range []string{"fay", "gus"} {
		first := tracing.Log.Find(func(r obs.Request) bool { return r.Customer == name && r.Service == "gateway" })
		spans := tracing.Trace(first[0].Trace)
		for depth, r := range spans { // each service calls one other
			service := strings.Repeat("  ", depth) + r.Service
			fmt.Printf("  %s  %-12s %5.0f ms, %5.0f of its own   status %d\n", name, service, r.Ms, obs.Own(spans, r), r.Status)
		}
		fmt.Printf("  %s  look at: %s\n", name, obs.Slowest(spans).Service)
	}
}

// sell sends the customers through a new shop, one after the other.
func sell(v obs.Version) {
	s, err := shop.Open(v, obs.NewJumpClock())
	if err != nil {
		log.Fatal(err)
	}
	defer s.Close()
	s.Forgets = *forgets
	for i := 1; i <= 100; i++ {
		customer, buys := fmt.Sprintf("customer-%d", i), "bread"
		switch i {
		case 60:
			customer, buys = "fay", *item
		case 61:
			customer, buys = "gus", "wine"
		}
		if _, err := s.Buy(context.Background(), customer, buys); err != nil {
			log.Fatal(err)
		}
	}
}

func printBars(h *obs.Histogram) {
	for i, n := range h.Bars("gateway") {
		if n == 0 {
			continue
		}
		name := "more"
		if i < len(obs.Borders) {
			name = fmt.Sprintf("up to %g ms", obs.Borders[i])
		}
		fmt.Printf("  %-13s %3d  %s\n", name, n, strings.Repeat("#", (n+1)/2))
	}
}

// counter makes IDs that are the same in every run.
func counter() func(bytes int) string {
	n := 0
	return func(bytes int) string {
		n++
		return fmt.Sprintf("%0*x", 2*bytes, n)
	}
}
