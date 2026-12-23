// The shopping list as a server.
//
//	go run ./cmd/server -addr 127.0.0.1:8080 -version v3
//	curl http://127.0.0.1:8080/add -d milk
//	curl http://127.0.0.1:8080/list
//
// Stop it with Ctrl-C while somebody waits for /picture/1, and see what each
// version does. It listens on this computer only.
package main

import (
	"context"
	"errors"
	"flag"
	"log"
	"net"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/http1"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/list"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/trouble"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/v3"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:8080", "where to listen")
	name := flag.String("version", "v3", "v0, v1, v2 or v3")
	work := flag.Duration("work", 2*time.Second, "how long a picture takes")
	places := flag.Int("places", 1000, "how many connections at once")
	flag.Parse()

	shop := &list.List{Work: *work}
	for _, version := range trouble.Versions {
		if version.Name != *name {
			continue
		}
		serve, stop := version.New(shop.Handle, v3.Default)
		l, err := net.Listen("tcp", *addr)
		if err != nil {
			log.Fatal(err)
		}
		log.Printf("server %s listens on http://%s", *name, l.Addr())
		if stop != nil {
			go waitForTheEnd(l, stop)
		}
		err = http1.Listen(l, *places, serve)
		if !errors.Is(err, net.ErrClosed) {
			log.Fatal(err)
		}
		log.Print("everybody has an answer, the end")
		return
	}
	log.Fatalf("there is no version %q", *name)
}

// waitForTheEnd stops the server on SIGTERM or Ctrl-C. Whoever is still working
// after 30 seconds is cut off.
func waitForTheEnd(l net.Listener, stop func()) {
	ctx, _ := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	<-ctx.Done()
	log.Print("no new requests from now on")
	stop()
	l.Close()
	time.Sleep(30 * time.Second)
	log.Fatal("somebody took too long")
}
