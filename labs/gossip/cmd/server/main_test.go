package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"dev.pushkar/gossip/pkg/swim"
)

func start(t *testing.T) (addr string, api *httptest.Server) {
	node, err := swim.Listen("v3", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	api = httptest.NewServer(routes(node, "v3"))
	t.Cleanup(api.Close)
	return node.Addr(), api
}

func get(t *testing.T, url string, answer any) {
	t.Helper()
	resp, err := http.Get(url)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("%s: %s", url, resp.Status)
	}
	if err := json.NewDecoder(resp.Body).Decode(answer); err != nil {
		t.Fatal(err)
	}
}

func TestAPI(t *testing.T) {
	addr, api := start(t)
	other, _ := start(t)

	for body, want := range map[string]int{
		`{"addr":"` + other + `"}`: http.StatusOK,
		`{"addr":""}`:              http.StatusBadRequest,
		`{"addr":"nonsense"}`:      http.StatusBadRequest,
		`hello`:                    http.StatusBadRequest,
	} {
		resp, err := http.Post(api.URL+"/join", "application/json", strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.StatusCode != want {
			t.Errorf("join %s: got %s, want %d", body, resp.Status, want)
		}
	}

	var members []swim.Member
	get(t, api.URL+"/members", &members)
	if len(members) != 2 {
		t.Errorf("want two members, got %v", members)
	}
	var stats statsResponse
	get(t, api.URL+"/stats", &stats)
	want := statsResponse{SelfAddr: addr, Version: "v3", MemberCount: 2, AliveCount: 2}
	if stats != want {
		t.Errorf("got  %+v\nwant %+v", stats, want)
	}
	health := map[string]any{}
	get(t, api.URL+"/health", &health)
	if health["status"] != "ok" || health["aliveCount"] != 2.0 {
		t.Errorf("strange health: %v", health)
	}
}
