// The runner runs a pipeline from a file, or waits for pipelines over HTTP.
//
//	go run ./cmd/runner run examples/shop.json
//	go run ./cmd/runner serve
//
// The server runs every command that it gets, and it does not know who asks. So
// it listens on this machine only, unless you say something else with -addr. A
// website in your browser is on this machine too: server.go keeps it out.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/cicd-engine/pkg/cicd"
)

func main() {
	log.SetFlags(0)
	flags := flag.NewFlagSet("runner", flag.ExitOnError)
	version := flags.Int("version", 2, "0: one after the other, 1: together, 2: together, with a cache")
	workers := flags.Int("workers", 3, "how many steps run at the same time (versions 1 and 2)")
	addr := flags.String("addr", "127.0.0.1:8090", "where the server listens")
	if len(os.Args) < 2 {
		log.Fatal("use: runner run <pipeline.json>, or: runner serve")
	}
	_ = flags.Parse(os.Args[2:])

	engine := pick(*version, *workers)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	switch {
	case os.Args[1] == "run" && flags.NArg() == 1:
		runFile(ctx, engine, flags.Arg(0))
	case os.Args[1] == "serve":
		serve(ctx, engine, *addr)
	default:
		log.Fatal("use: runner run <pipeline.json>, or: runner serve")
	}
}

func pick(version, workers int) cicd.Engine {
	switch version {
	case 0:
		return cicd.NewSequential(cicd.Shell)
	case 1:
		return cicd.NewParallel(cicd.Shell, workers)
	default:
		return cicd.NewCached(cicd.Shell, workers)
	}
}

func runFile(ctx context.Context, engine cicd.Engine, file string) {
	data, err := os.ReadFile(file)
	if err != nil {
		log.Fatal(err)
	}
	var pipeline cicd.Pipeline
	if err := json.Unmarshal(data, &pipeline); err != nil {
		log.Fatalf("%s: %v", file, err)
	}
	start := time.Now()
	report, err := engine.Run(ctx, pipeline)
	if err != nil {
		log.Fatal(err)
	}
	for _, step := range report.Steps {
		fmt.Printf("%-10s %-9s %5d ms\n", step.Step, step.Status, step.Ms)
		if step.Status == cicd.Failed {
			fmt.Printf("           %s", step.Log)
		}
	}
	fmt.Printf("%s: %s after %d ms\n", report.Pipeline, report.Status, time.Since(start).Milliseconds())
	if report.Status != cicd.Passed {
		os.Exit(1)
	}
}

func serve(ctx context.Context, engine cicd.Engine, addr string) {
	server := &http.Server{Addr: addr, Handler: guard(addr, routes(engine)), ReadHeaderTimeout: 5 * time.Second}
	go func() {
		<-ctx.Done()
		_ = server.Close() // the runs that are under way are cancelled
	}()
	log.Printf("send pipelines to http://%s/pipelines", addr)
	if err := server.ListenAndServe(); err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
