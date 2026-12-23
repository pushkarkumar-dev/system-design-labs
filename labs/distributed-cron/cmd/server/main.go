// Command server is what the nodes share: the lease and the notes, and also the
// mailbox where the reports arrive.
//
//	go run ./cmd/server
//	curl localhost:8080/mails
package main

import (
	"flag"
	"log"
	"net/http"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/distributed-cron/pkg/cron"
)

func main() {
	addr := flag.String("addr", "localhost:8080", "address to listen on")
	path := flag.String("file", "", "keep the lease and the notes in this file")
	lease := flag.Duration("lease", 15*time.Second, "how long the lease lasts when nobody asks again")
	flag.Parse()

	notes, err := cron.OpenNotes(*path)
	if err != nil {
		log.Fatal(err)
	}
	notes.LeaseTime = *lease
	log.Printf("http://%s", *addr)
	log.Fatal(http.ListenAndServe(*addr, cron.Handler(notes, &cron.Inbox{})))
}
