// The demo pushes the same changes to the three versions, and prints what each
// version did.
//
//	go run ./cmd/demo
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/cicd-engine/pkg/cicd"
)

// push is one change of the shop: in one file of one step, old becomes new.
type push struct {
	what, step, file, old, new string
}

func main() {
	data, err := os.ReadFile("examples/shop.json")
	if err != nil {
		log.Fatal(err)
	}
	pushes := []push{
		{what: "the first push"},
		{what: "nothing has changed"},
		{what: "a comment in utils", step: "utils", file: "utils.sh", old: "in cents", new: "in cent"},
		{what: "a new function in utils", step: "utils", file: "utils.sh", old: "tax()", new: "free() { echo 0; }\ntax()"},
		{what: "the text of the page", step: "web", file: "index.html", old: "Bread", new: "Our bread"},
		{what: "utils rounds up", step: "utils", file: "utils.sh", old: "$1 * 107 / 100", new: "($1 * 107 + 99) / 100"},
		{what: "a mistake in prices", step: "prices", file: "prices.sh", old: "250", new: "25"},
	}
	for _, v := range []struct {
		name   string
		engine cicd.Engine
	}{
		{"v0, one after the other", cicd.NewSequential(cicd.Shell)},
		{"v1, three workers", cicd.NewParallel(cicd.Shell, 3)},
		{"v2, three workers and a cache", cicd.NewCached(cicd.Shell, 3)},
	} {
		fmt.Printf("\n%s\n", v.name)
		for _, p := range pushes {
			var shop cicd.Pipeline
			if err := json.Unmarshal(data, &shop); err != nil {
				log.Fatal(err)
			}
			for i := range shop.Steps {
				if shop.Steps[i].Name == p.step {
					shop.Steps[i].Files[p.file] = strings.Replace(shop.Steps[i].Files[p.file], p.old, p.new, 1)
				}
			}
			start := time.Now()
			report, err := v.engine.Run(context.Background(), shop)
			if err != nil {
				log.Fatal(err)
			}
			fmt.Printf("  %-24s %4.1f s  %s\n", p.what, time.Since(start).Seconds(), summary(report))
		}
	}
}

// summary counts how the steps ended: ran, from the cache, and so on.
func summary(r cicd.Report) string {
	count := map[string]int{}
	broken := ""
	for _, step := range r.Steps {
		switch {
		case step.Cached:
			count["cached"]++
		case step.Status == cicd.Passed:
			count["ran"]++
		default:
			count[string(step.Status)]++
		}
		if step.Status == cicd.Failed {
			broken = fmt.Sprintf(" (%s: %s)", step.Step, strings.TrimSpace(step.Log))
		}
	}
	var parts []string
	for _, kind := range []string{"ran", "cached", "failed", "cancelled", "skipped"} {
		if count[kind] > 0 {
			parts = append(parts, fmt.Sprintf("%d %s", count[kind], kind))
		}
	}
	return strings.Join(parts, ", ") + broken
}
