// What does the engine itself cost? The steps do nothing here, so what is left
// is the work of the engine.
//
//	go test -run '^$' -bench . -benchmem .
package cicd_bench_test

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/cicd-engine/pkg/cicd"
)

func shop(b *testing.B) (p cicd.Pipeline) {
	data, err := os.ReadFile("examples/shop.json")
	if err == nil {
		err = json.Unmarshal(data, &p)
	}
	if err != nil {
		b.Fatal(err)
	}
	return p
}

func nothing(_ context.Context, step cicd.Step, _ map[string]string) cicd.Result {
	return cicd.Result{Step: step.Name, Status: cicd.Passed, Output: step.Name}
}

// BenchmarkRun is one run of the shop with its ten steps. In v2, all ten come
// from the cache.
func BenchmarkRun(b *testing.B) {
	for _, v := range []struct {
		name   string
		engine cicd.Engine
	}{
		{"v0-sequential", cicd.NewSequential(nothing)},
		{"v1-parallel", cicd.NewParallel(nothing, 3)},
		{"v2-cached", cicd.NewCached(nothing, 3)},
	} {
		b.Run(v.name, func(b *testing.B) {
			p := shop(b)
			for i := 0; i < b.N; i++ {
				if report, err := v.engine.Run(context.Background(), p); err != nil || report.Status != cicd.Passed {
					b.Fatal(err, report)
				}
			}
		})
	}
}

// BenchmarkShell is one step that does nothing, with a real shell: a new folder,
// a new program, and both gone again.
func BenchmarkShell(b *testing.B) {
	for i := 0; i < b.N; i++ {
		if got := cicd.Shell(context.Background(), cicd.Step{Name: "true", Command: "true"}, nil); got.Status != cicd.Passed {
			b.Fatal(got)
		}
	}
}

func BenchmarkKey(b *testing.B) {
	p := shop(b)
	needs := map[string]string{"cart": p.Steps[6].Files["cart.sh"], "users": p.Steps[5].Files["users.sh"]}
	for i := 0; i < b.N; i++ {
		cicd.Key(p.Steps[8], needs)
	}
}

// BenchmarkTopoSort puts a chain of steps in order.
func BenchmarkTopoSort(b *testing.B) {
	for _, n := range []int{100, 10_000} {
		b.Run(fmt.Sprintf("steps=%d", n), func(b *testing.B) {
			steps := []cicd.Step{{Name: "0"}}
			for i := 1; i < n; i++ {
				steps = append(steps, cicd.Step{Name: fmt.Sprint(i), Needs: []string{fmt.Sprint(i - 1)}})
			}
			b.ResetTimer()
			for i := 0; i < b.N; i++ {
				if _, err := cicd.TopoSort(steps); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}
