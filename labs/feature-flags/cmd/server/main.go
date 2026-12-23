// The server has the flags. Apps get them from it, and people change them.
//
//	go run ./cmd/server
//	curl 'localhost:9090/flags/new-checkout/evaluate?user=alice'
//	curl -N localhost:9090/flags/stream
//	curl -u ana: -X PATCH localhost:9090/flags/new-checkout -d '{"rules": [{"percent": 50, "on": true}]}'
//	curl 'localhost:9090/log?flag=new-checkout'
package main

import (
	"context"
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/feature-flags/pkg/flags"
)

func main() {
	log.SetFlags(0)
	addr := flag.String("addr", "127.0.0.1:9090", "where the server listens")
	file := flag.String("file", "flags.log", "the file with all changes; empty: only in memory")
	flag.Parse()

	store, err := flags.Open(*file, time.Now)
	if err != nil {
		log.Fatal(err)
	}
	if len(store.Log("")) == 0 {
		for _, f := range []flags.Flag{
			{Name: "new-checkout", Note: "one page instead of three", Rules: []flags.Rule{{Percent: 10, On: true}}},
			{Name: "dark-mode", On: true},
			{Name: "beta-users", Note: "for the people who test for us", Rules: []flags.Rule{
				{Users: []string{"alice"}, On: true}, {Domain: "example.com", On: true},
			}},
		} {
			if err := store.Put(f, "setup"); err != nil {
				log.Fatal(err)
			}
		}
	}

	server := &http.Server{Addr: *addr, Handler: flags.Routes(store), ReadHeaderTimeout: 5 * time.Second}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	go func() {
		<-ctx.Done()
		_ = store.Close() // hangs up all lines, or Shutdown would wait for them for ever
		_ = server.Shutdown(context.Background())
	}()
	log.Printf("%d flags on http://%s/flags, changes in %q", len(store.All()), *addr, *file)
	if err := server.ListenAndServe(); err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
