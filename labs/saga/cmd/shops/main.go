// The three shops as a program of its own. They go on when the coordinator
// crashes.
//
//	go run ./cmd/shops
//	curl localhost:8092                                           # what has really happened
//	curl -d '{"do":["lost answer"]}' localhost:8092/card/trouble  # for the next order
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"

	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/shops"
)

func main() {
	port := flag.Int("port", 8092, "listens on 127.0.0.1 only; 0 takes a free one")
	flag.Parse()

	s := shops.New()
	mux := http.NewServeMux()
	for _, shop := range s.All() {
		path := "/" + shop.Name()
		mux.Handle(path+"/", http.StripPrefix(path, shop))
	}
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]int{
			"stock": s.Stock.Taken(), "card": s.Card.Taken(), "parcel": s.Parcel.Taken(),
		})
	})
	listener, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("the shops are open on http://%s", listener.Addr())
	log.Fatal(http.Serve(listener, mux))
}
