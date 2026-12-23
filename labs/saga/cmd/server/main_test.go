package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/orderlog"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/shops"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/v3"
)

func atOnce() v3.How {
	how := v3.Usual
	how.Sleep = func(ctx context.Context, d time.Duration) error { return ctx.Err() }
	return how
}

// start opens a coordinator on this file, as the program does.
func start(t *testing.T, path string, s *shops.Shops) (*server, *httptest.Server) {
	t.Helper()
	file, err := orderlog.OpenFile(path)
	if err != nil {
		t.Fatal(err)
	}
	orders, err := orderlog.Open(file)
	if err != nil {
		t.Fatal(err)
	}
	coordinator := newServer(orders, s.Steps(), atOnce())
	web := httptest.NewServer(coordinator.routes())
	t.Cleanup(func() { web.Close(); file.Close() })
	return coordinator, web
}

type answer struct {
	State  shops.State
	Events []orderlog.Event
}

func send(t *testing.T, url, order string) (status int, a answer) {
	t.Helper()
	response, err := http.Post(url+"/orders", "application/json", strings.NewReader(order))
	if err != nil {
		t.Error(err)
		return 0, a
	}
	defer response.Body.Close()
	json.NewDecoder(response.Body).Decode(&a)
	return response.StatusCode, a
}

func TestOneOrder(t *testing.T) {
	s := shops.New()
	_, web := start(t, filepath.Join(t.TempDir(), "orders.log"), s)

	status, first := send(t, web.URL, `{"id":"order-1","price":40}`)
	if status != 200 || first.State != shops.Done || len(first.Events) != 5 {
		t.Fatalf("got %d and %+v", status, first)
	}
	_, again := send(t, web.URL, `{"id":"order-1","price":40}`)
	if len(again.Events) != 5 || s.String() != "stock 1, card 40, parcel 1" {
		t.Fatalf("sent twice: %+v, %s", again, s)
	}
	for order, want := range map[string]int{
		`{"id":"order-1","price":50}`: 409, // another order with the same number
		`{"id":"order-2"}`:            400,
		`{"price":40}`:                400,
		`order-2`:                     400,
	} {
		if status, _ := send(t, web.URL, order); status != want {
			t.Errorf("%s: got %d, want %d", order, status, want)
		}
	}
	response, _ := http.Get(web.URL + "/orders/order-2")
	if response.StatusCode != 404 {
		t.Errorf("an order that is not there: got %d", response.StatusCode)
	}
}

func TestTheSameOrderManyTimesAtOnce(t *testing.T) {
	s := shops.New()
	_, web := start(t, filepath.Join(t.TempDir(), "orders.log"), s)
	var all sync.WaitGroup
	for range 20 {
		all.Add(1)
		go func() {
			defer all.Done()
			if _, a := send(t, web.URL, `{"id":"order-1","price":40}`); a.State != shops.Done || len(a.Events) != 5 {
				t.Errorf("got %+v", a)
			}
		}()
	}
	all.Wait()
	if s.String() != "stock 1, card 40, parcel 1" {
		t.Fatal(s)
	}
}

// The coordinator dies right after the card was charged. The next one reads the
// file and finishes the order.
func TestTheNextOneFinishesIt(t *testing.T) {
	path := filepath.Join(t.TempDir(), "orders.log")
	order := shops.Order{ID: "order-1", Price: 40}
	s := shops.New()
	s.Card.Moment = func(name string) {
		if name == "after card" {
			panic("the plug is pulled")
		}
	}
	first, _ := start(t, path, s)
	func() {
		defer func() { recover() }()
		first.run(order)
	}()
	s.Card.Moment = func(string) {}
	if s.String() != "stock 1, card 40, parcel 0" {
		t.Fatal(s)
	}

	second, _ := start(t, path, s)
	for _, left := range second.orders.Unfinished() {
		second.run(left)
	}
	if state, _ := second.orders.Look("order-1"); state != shops.Done || s.String() != "stock 1, card 40, parcel 1" {
		t.Fatalf("%s: %s", state, s)
	}
}
