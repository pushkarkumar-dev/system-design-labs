package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

func send(t *testing.T, url, body string) (int, string) {
	t.Helper()
	answer, err := http.Post(url+"/message", "application/json", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	defer answer.Body.Close()
	text, _ := io.ReadAll(answer.Body)
	return answer.StatusCode, strings.TrimSpace(string(text))
}

func TestAMessageAndItsAnswer(t *testing.T) {
	web := httptest.NewServer(newServer("go", func() int64 { return 1000 }))
	defer web.Close()

	// the clock of the sender is 200 ms ahead
	status, text := send(t, web.URL,
		`{"from":"java","text":"lunch?","wall":1200,"lamport":7,"vector":{"java":3},"hybrid":{"wall":1200,"counter":2}}`)
	want := `{"from":"go","text":"read: lunch?","wall":1000,"lamport":9,"vector":{"go":2,"java":3},"hybrid":{"wall":1200,"counter":4}}`
	if status != 200 || text != want {
		t.Errorf("got %d %s\nwant %s", status, text, want)
	}
}

func TestWhatTheServerRefuses(t *testing.T) {
	web := httptest.NewServer(newServer("go", func() int64 { return 1000 }))
	defer web.Close()
	for body, want := range map[string]int{
		`{"from":"java","hybrid":{"wall":61001}}`: 409, // more than a minute ahead
		`{"from":"go"}`: 400,
		`{}`:            400,
		`lunch?`:        400,
	} {
		if status, text := send(t, web.URL, body); status != want {
			t.Errorf("%s: %d %s, want %d", body, status, text, want)
		}
	}
	// none of them has moved a clock
	_, text := send(t, web.URL, `{"from":"java","lamport":1,"vector":{"java":1}}`)
	if want := `"lamport":3,"vector":{"go":2,"java":1}`; !strings.Contains(text, want) {
		t.Errorf("got %s, want %s", text, want)
	}
}

func TestManyMessagesAtOnce(t *testing.T) {
	web := httptest.NewServer(newServer("go", func() int64 { return 1000 }))
	defer web.Close()
	var done sync.WaitGroup
	for range 50 {
		done.Add(1)
		go func() {
			defer done.Done()
			send(t, web.URL, `{"from":"java","lamport":1}`)
		}()
	}
	done.Wait()
	// 50 messages and 50 answers, and then one more of each
	if _, text := send(t, web.URL, `{"from":"java"}`); !strings.Contains(text, `"vector":{"go":102}`) {
		t.Errorf("got %s, want 102 events of the server", text)
	}
}
