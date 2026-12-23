// Command node is one machine that runs the cron. Start the server first, and
// then some nodes, each in its own terminal:
//
//	go run ./cmd/node -name node-1 -version 2
//	go run ./cmd/node -name node-2 -version 2
//
// The report is due every 20 seconds, so that there is something to see.
package main

import (
	"context"
	"flag"
	"log"
	"net/http"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/distributed-cron/pkg/cron"
)

func main() {
	name := flag.String("name", "node-1", "every node needs its own name")
	version := flag.Int("version", 3, "0, 1, 2 or 3")
	store := flag.String("store", "http://localhost:8080", "where the server is")
	text := flag.String("cron", "*/20 * * * * *", "when the report is due")
	zone := flag.String("zone", "Local", "the time zone of the report, for example Europe/Berlin")
	work := flag.Duration("work", 2*time.Second, "how long it takes to make a report")
	flag.Parse()

	location, err := time.LoadLocation(*zone)
	if err != nil {
		log.Fatal(err)
	}
	when, err := cron.Parse(*text, location)
	if err != nil {
		log.Fatal(err)
	}
	remote := &cron.Remote{URL: *store, HTTP: http.Client{Timeout: 5 * time.Second}}
	node := &cron.Node{
		Name:  *name,
		Jobs:  []cron.Job{{Name: "report", When: when, Late: time.Hour}},
		Store: remote,
		Mail:  worker{remote, *work},
	}
	log.SetPrefix(*name + " ")
	log.Printf("starts with v%d", *version)
	log.Fatal(node.Run(context.Background(), *version))
}

// worker makes the report before it sends it. That is time enough to stop this
// program in the middle.
type worker struct {
	cron.Mailbox
	work time.Duration
}

func (w worker) Send(mail cron.Mail) bool {
	log.Printf("makes the report for %s", mail.Tick.Format(time.TimeOnly))
	time.Sleep(w.work)
	sent := w.Mailbox.Send(mail)
	log.Printf("sent the report for %s: %v", mail.Tick.Format(time.TimeOnly), sent)
	return sent
}
