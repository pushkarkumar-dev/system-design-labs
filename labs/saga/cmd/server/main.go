// The coordinator (v3) as a server. Its log is a file. So you can kill it at any
// moment and start it again, and it finishes what it has begun.
//
//	go run ./cmd/shops &
//	go run ./cmd/server -log orders.log
//
//	POST /orders       {"id":"order-1","price":40}   {"state":"done","events":[...]}
//	GET  /orders/{id}                                the same, or 404
//	GET  /health
//
// The sender makes the number of the order. When it gets no answer, it can send
// the same order again. Nothing happens twice.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"sync"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/orderlog"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/shops"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/v3"
)

func main() {
	port := flag.Int("port", 8090, "listens on 127.0.0.1 only; 0 takes a free one")
	url := flag.String("shops", "http://127.0.0.1:8092", "where the shops are")
	path := flag.String("log", "orders.log", "the file for the log")
	flag.Parse()

	file, err := orderlog.OpenFile(*path)
	if err != nil {
		log.Fatal(err)
	}
	orders, err := orderlog.Open(file)
	if err != nil {
		log.Fatal(err)
	}
	var steps []shops.Step
	for _, name := range []string{"stock", "card", "parcel"} {
		steps = append(steps, shops.NewRemote(name, *url+"/"+name, 2*time.Second))
	}
	s := newServer(orders, steps, v3.Usual)
	for _, order := range orders.Unfinished() {
		log.Printf("goes on with %s", order.ID)
		go s.run(order)
	}
	listener, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("listening on http://%s", listener.Addr())
	log.Fatal(http.Serve(listener, s.routes()))
}

type server struct {
	orders *orderlog.Log
	saga   *v3.Coordinator
	busy   sync.Map // number of an order: its lock
}

func newServer(orders *orderlog.Log, steps []shops.Step, how v3.How) *server {
	return &server{orders: orders, saga: v3.New(orders, steps, how)}
}

// run lets nobody else work on the same order. Whoever sends it a second time
// waits, and gets the same answer.
func (s *server) run(order shops.Order) error {
	lock, _ := s.busy.LoadOrStore(order.ID, new(sync.Mutex))
	lock.(*sync.Mutex).Lock()
	defer lock.(*sync.Mutex).Unlock()

	// The order goes on when the sender hangs up. So it does not get the context of their request.
	state, err := s.saga.Run(context.Background(), order)
	if err != nil {
		log.Printf("%s: %v", order.ID, err)
	} else {
		log.Printf("%s: %s", order.ID, state)
	}
	return err
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /orders", func(w http.ResponseWriter, r *http.Request) {
		var order shops.Order
		err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&order)
		if err != nil || order.ID == "" || order.Price <= 0 {
			http.Error(w, `send an order like {"id":"order-1","price":40}`, http.StatusBadRequest)
			return
		}
		err = s.run(order)
		if errors.Is(err, orderlog.ErrOtherOrder) {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		if err != nil {
			http.Error(w, "the log cannot be written", http.StatusInternalServerError)
			return
		}
		s.answer(w, order.ID)
	})
	mux.HandleFunc("GET /orders/{id}", func(w http.ResponseWriter, r *http.Request) {
		s.answer(w, r.PathValue("id"))
	})
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintln(w, "ok")
	})
	return mux
}

func (s *server) answer(w http.ResponseWriter, id string) {
	state, events := s.orders.Look(id)
	if state == "" {
		http.Error(w, "there is no such order", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"state": state, "events": events})
}
