package discovery

import (
	"bufio"
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func serve(t *testing.T) (*WatchRegistry, *httptest.Server, Remote) {
	registry := NewWatchRegistry(TTL, time.Now)
	server := httptest.NewServer(Handler(registry))
	t.Cleanup(func() {
		server.CloseClientConnections()
		server.Close()
	})
	return registry, server, Remote(server.URL)
}

func TestOverHTTP(t *testing.T) {
	_, _, remote := serve(t)
	odd := Instance{"pay/ment", "a b/1", "10.0.0.5:8080"}
	for _, inst := range []Instance{pay(1), pay(2), pay(1), odd} {
		if err := remote.Register(inst); err != nil {
			t.Fatal(err)
		}
	}
	list, err := remote.Lookup("payment")
	if err != nil {
		t.Fatal(err)
	}
	expect(t, "two servers", list, pay(1), pay(2))
	list, _ = remote.Lookup("pay/ment")
	expect(t, "an odd name", list, odd)

	if err := remote.Deregister("payment", "pay-1"); err != nil {
		t.Error(err)
	}
	if err := remote.Deregister("payment", "pay-1"); err == nil || !strings.Contains(err.Error(), "404") {
		t.Errorf("want 404 for a server that is not there, got %v", err)
	}
	if err := remote.Register(Instance{"payment", "pay-3", ""}); err == nil || !strings.Contains(err.Error(), "400") {
		t.Errorf("want 400 without an address, got %v", err)
	}
}

// Go writes a list that was never made as null, and a Java program falls over it.
func TestAnEmptyListIsAList(t *testing.T) {
	_, server, _ := serve(t)
	answer, err := http.Get(server.URL + "/services/nobody/watch")
	if err != nil {
		t.Fatal(err)
	}
	defer answer.Body.Close()
	line, _ := bufio.NewReader(answer.Body).ReadString('\n')
	if line != "data: []\n" {
		t.Errorf("nobody has registered, and the watcher gets %q", line)
	}
}

// The first list has to come right away, not with the first change.
func TestWatchOverHTTP(t *testing.T) {
	registry, _, remote := serve(t)
	registry.Register(pay(1))
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	lists := make(chan []Instance)
	go remote.Watch(ctx, "payment", func(list []Instance) { lists <- list })

	expect(t, "the first list", <-lists, pay(1))
	registry.Register(pay(2))
	expect(t, "after a change", <-lists, pay(1), pay(2))
	registry.Deregister("payment", "pay-1")
	registry.Deregister("payment", "pay-2")
	for list := <-lists; len(list) > 0; list = <-lists {
	}
}

// The connection breaks, and a server leaves before the caller is back.
func TestFollowConnectsAgain(t *testing.T) {
	reconnect = time.Millisecond
	registry, server, remote := serve(t)
	registry.Register(pay(1))
	registry.Register(pay(2))
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	caller := &WatchingCaller{}
	go remote.Follow(ctx, "payment", caller)

	until := func(want string) {
		for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); time.Sleep(time.Millisecond) {
			a, _ := caller.Next()
			b, _ := caller.Next()
			if a.ID+" "+b.ID == want || b.ID+" "+a.ID == want {
				return
			}
		}
		t.Fatalf("the caller never got %s", want)
	}
	until("pay-1 pay-2")
	server.CloseClientConnections()
	registry.Deregister("payment", "pay-2")
	until("pay-1 pay-1")
}
