// The stock room as a server, version v3. The Java client talks to it.
//
//	go run ./cmd/server -addr 127.0.0.1:7070 -walk 2s
//
// It listens on this computer only: there is no login.
package main

import (
	"context"
	"flag"
	"log"
	"net"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/rpc"
	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/stock"
	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/v3"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:7070", "where to listen")
	walk := flag.Duration("walk", 2*time.Second, "how long Stock.CountAll takes")
	flag.Parse()

	room := stock.Room{Walk: func(ctx context.Context) error {
		begin := time.Now()
		err := stock.Takes(*walk)(ctx)
		if err != nil {
			log.Printf("Stock.CountAll stopped after %v: %v", time.Since(begin).Round(time.Millisecond), err)
		}
		return err
	}}
	server := v3.NewServer(room.Service())

	l, err := net.Listen("tcp", *addr)
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("the stock room listens on %s", l.Addr())
	log.Fatal(rpc.Listen(l, server.Serve))
}
