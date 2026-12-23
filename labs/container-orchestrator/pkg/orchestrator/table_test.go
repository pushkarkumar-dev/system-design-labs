package orchestrator

import (
	"fmt"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

// TestTheTable does the same things to all four versions, and writes down what
// happened. See it with: go test -v -run TestTheTable ./pkg/orchestrator
//
// Three pods are wanted, on three nodes with room for two each. An update may
// have one pod more and one pod less.
func TestTheTable(t *testing.T) {
	events := []struct {
		name string
		do   func(r *run)
		want [4]string // for v0 to v3
	}{
		{"one pod dies", func(r *run) {
			r.Crash(r.Pods("shop")[0].Name)
		}, [4]string{"3 ready, fewest 2", "3 ready, fewest 2", "3 ready, fewest 2", "3 ready, fewest 2"}},
		{"a node dies, with two pods", func(r *run) {
			r.CrashNode("n1")
		}, [4]string{"3 ready, fewest 1", "3 ready, fewest 1", "3 ready, fewest 1", "3 ready, fewest 1"}},
		{"two pods die while the wire is cut", func(r *run) {
			r.CutLine()
			r.Crash(r.Pods("shop")[0].Name)
			r.Crash(r.Pods("shop")[1].Name)
			r.pass(3)
			r.MendLine()
		}, [4]string{"1 ready, fewest 1", "3 ready, fewest 1", "3 ready, fewest 1", "3 ready, fewest 1"}},
		{"a new image", func(r *run) {
			r.apply(shop("shop:2"))
		}, [4]string{"3 ready, fewest 0", "3 ready, fewest 0", "3 ready, fewest 2", "3 ready, fewest 2"}},
		{"a new image that does not work", func(r *run) {
			r.apply(shop("shop:broken"))
		}, [4]string{"0 ready, fewest 0", "0 ready, fewest 0", "2 ready, fewest 2", "2 ready, fewest 2"}},
		{"nothing", func(r *run) {}, [4]string{"3 ready, fewest 3", "3 ready, fewest 3", "3 ready, fewest 3", "3 ready, fewest 3"}},
	}
	t.Logf("%-36s%-30s%-30s%-30s%s", "a minute after:", "v0", "v1", "v2", "v3")
	for _, event := range events {
		var row strings.Builder
		for version := range 4 {
			var got string
			var looks int
			synctest.Test(t, func(t *testing.T) {
				t.Cleanup(func() { time.Sleep(time.Minute) })
				r := start(t, version, shop("shop:1"), node("n1", 2), node("n2", 2), node("n3", 2))
				before := r.Looks()
				event.do(r)
				synctest.Wait()
				r.fewest = min(r.fewest, count(r.Pods("shop"), Ready))
				r.pass(60)
				got = fmt.Sprintf("%d ready, fewest %d", count(r.Pods("shop"), Ready), r.fewest)
				looks = r.Looks() - before
			})
			if got != event.want[version] {
				t.Errorf("%s, v%d: %s, want %s", event.name, version, got, event.want[version])
			}
			// The looks are only shown: in v3, two messages can become one look or two.
			fmt.Fprintf(&row, "%-30s", fmt.Sprintf("%s, %d looks", got, looks))
		}
		t.Logf("%-36s%s", event.name, row.String())
	}
}
