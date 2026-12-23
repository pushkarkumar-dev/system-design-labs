package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/crdt/pkg/v3"
)

func post(t *testing.T, url string, body any) (int, string) {
	t.Helper()
	message, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	answer, err := http.Post(url, "application/json", strings.NewReader(string(message)))
	if err != nil {
		t.Fatal(err)
	}
	defer answer.Body.Close()
	text, _ := io.ReadAll(answer.Body)
	return answer.StatusCode, strings.TrimSpace(string(text))
}

// syncWith is what a phone does: send my copy, merge the answer.
func syncWith(t *testing.T, url string, phone *v3.List) {
	t.Helper()
	status, text := post(t, url+"/sync", phone)
	if status != 200 {
		t.Fatalf("%s got %d: %s", phone.Phone, status, text)
	}
	answer := v3.New("")
	if err := json.Unmarshal([]byte(text), answer); err != nil {
		t.Fatal(err)
	}
	phone.Merge(answer)
}

func TestTwoPhonesMeetAtTheServer(t *testing.T) {
	web := httptest.NewServer(newServer("server"))
	defer web.Close()
	ana, ben := v3.New("ana"), v3.New("ben")

	ana.Add("milk")
	syncWith(t, web.URL, ana)
	syncWith(t, web.URL, ben)
	ana.Remove("milk")
	ben.Add("eggs")
	syncWith(t, web.URL, ana)
	syncWith(t, web.URL, ben)
	syncWith(t, web.URL, ana)

	status, text := post(t, web.URL+"/add", map[string]string{"item": "bread"})
	if want := `{"phone":"server","tags":{"ben:1":"eggs","server:1":"bread"},"seen":{"ana":1,"ben":1,"server":1}}`; status != 200 || text != want {
		t.Errorf("the server has %s, want %s", text, want)
	}
	for _, phone := range []*v3.List{ana, ben} {
		if got := phone.Items(); !slices.Equal(got, []string{"eggs"}) {
			t.Errorf("%s has %v", phone.Phone, got)
		}
	}
}

func TestWhatTheServerRefuses(t *testing.T) {
	web := httptest.NewServer(newServer("server"))
	defer web.Close()
	for _, c := range []struct {
		path   string
		body   any
		status int
	}{
		{"/add", map[string]string{"item": ""}, 400},
		{"/add", "milk", 400},
		{"/sync", map[string]any{"tags": map[string]string{"ana": "milk"}}, 400},
		{"/sync", v3.New("server"), 409}, // two phones with one name
		{"/sync", &v3.List{Phone: "ana", Seen: map[string]int{"server": 7}}, 409},
	} {
		if status, text := post(t, web.URL+c.path, c.body); status != c.status {
			t.Errorf("%s %v: %d %s, want %d", c.path, c.body, status, text, c.status)
		}
	}
}

// Run with -race: many phones talk to the one list of the server at once.
func TestManyPhonesAtOnce(t *testing.T) {
	web := httptest.NewServer(newServer("server"))
	defer web.Close()
	var done sync.WaitGroup
	for i := range 20 {
		done.Add(1)
		go func() {
			defer done.Done()
			phone := v3.New(fmt.Sprintf("phone-%02d", i))
			for n := range 5 {
				phone.Add(fmt.Sprintf("item %d of %s", n, phone.Phone))
				syncWith(t, web.URL, phone)
			}
		}()
	}
	done.Wait()
	last := v3.New("last")
	syncWith(t, web.URL, last)
	if got := len(last.Items()); got != 100 {
		t.Errorf("the server has %d items, want 100", got)
	}
}
