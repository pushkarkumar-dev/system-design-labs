package main

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/dns-resolver/pkg/dns"
	"github.com/pushkar1005/system-design-labs/labs/dns-resolver/pkg/world"
)

// Go has its own client for DNS. It must be able to talk to our server.
func TestGoAsksOurServer(t *testing.T) {
	r := dns.New(2, world.New().Network, world.Root)
	udp, err := net.ListenPacket("udp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer udp.Close()
	tcp, err := net.Listen("tcp", udp.LocalAddr().String())
	if err != nil {
		t.Fatal(err)
	}
	defer tcp.Close()
	go answerUDP(udp, r)
	go answerTCP(tcp, r)

	for _, kind := range []string{"udp", "tcp"} {
		client := net.Resolver{PreferGo: true, Dial: func(ctx context.Context, _, _ string) (net.Conn, error) {
			return new(net.Dialer).DialContext(ctx, kind, udp.LocalAddr().String())
		}}
		all, err := client.LookupHost(t.Context(), "mail.example.com.")
		slices.Sort(all)
		if err != nil || !slices.Equal(all, []string{"192.0.2.25", "192.0.2.26"}) {
			t.Errorf("%s: %v %v", kind, all, err)
		}
		alias, err := client.LookupCNAME(t.Context(), "www.shop.test.")
		if alias != "www.example.com." || err != nil {
			t.Errorf("%s: %s %v", kind, alias, err)
		}
		_, err = client.LookupHost(t.Context(), "wwww.example.com.")
		var wrong *net.DNSError
		if !errors.As(err, &wrong) || !wrong.IsNotFound {
			t.Errorf("%s: a name that does not exist: %v", kind, err)
		}
	}
}

func TestAdminPages(t *testing.T) {
	r := dns.New(2, world.New().Network, world.Root)
	server := httptest.NewServer(adminPages(r))
	defer server.Close()
	get := func(path string, value any) {
		t.Helper()
		reply, err := http.Get(server.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		defer reply.Body.Close()
		if err := json.NewDecoder(reply.Body).Decode(value); err != nil {
			t.Fatal(err)
		}
	}

	www := dns.Question{Name: "www.example.com.", Type: dns.A}
	r.Resolve(www)
	r.Resolve(www)
	var stats dns.Stats
	if get("/stats", &stats); stats != (dns.Stats{Questions: 2, Sent: 3}) {
		t.Errorf("%+v", stats)
	}
	var notes []dns.Note
	get("/notes", &notes)
	var names []string
	for _, note := range notes {
		names = append(names, note.Name+" "+note.Says)
	}
	want := []string{"com. ask 198.51.100.2", "example.com. ask 192.0.2.53", "www.example.com. 192.0.2.80"}
	if !slices.Equal(names, want) {
		t.Errorf("got %q, want %q", names, want)
	}

	question, _ := http.NewRequest("DELETE", server.URL+"/notes", nil)
	if reply, err := http.DefaultClient.Do(question); err != nil || reply.StatusCode != 204 {
		t.Errorf("%v %v", reply, err)
	}
	if get("/notes", &notes); len(notes) != 0 {
		t.Errorf("still there: %+v", notes)
	}
}
