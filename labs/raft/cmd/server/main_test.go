package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"runtime"
	"strings"
	"testing"
	"time"

	"dev.pushkar/raft/pkg/raft"
	"dev.pushkar/raft/pkg/sim"
)

// The clock of the cluster is moved by the test and not by the wall.
func start(t *testing.T, version int) (*server, int) {
	t.Helper()
	s := &server{cluster: sim.Run(version, 3, 1), patient: time.Minute}
	if !s.cluster.Until(1000, func() bool { return s.cluster.Leader() != raft.Nobody }) {
		t.Fatal("no leader")
	}
	s.pass(100)
	return s, s.cluster.Leader()
}

// call sends one request. While it waits for the cluster, time passes, at most so
// many milliseconds. After that the client goes away.
func call(s *server, id int, method, path, body string, ms int) (int, map[string]any) {
	ctx, leave := context.WithCancel(context.Background())
	defer leave()
	r := httptest.NewRequest(method, path, strings.NewReader(body)).WithContext(ctx)
	w, done := httptest.NewRecorder(), make(chan struct{})
	go func() { s.handler(id).ServeHTTP(w, r); close(done) }()
	for {
		select {
		case <-done:
			var m map[string]any
			json.Unmarshal(w.Body.Bytes(), &m)
			return w.Code, m
		default:
		}
		if !s.waiting() {
			runtime.Gosched()
		} else if ms--; ms >= 0 {
			s.pass(1)
		} else {
			leave()
			<-done
		}
	}
}

func (s *server) waiting() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.cluster.Waiting() > 0
}

func TestACommandIsAnsweredWhenItIsSafe(t *testing.T) {
	s, leader := start(t, 3)
	code, a := call(s, leader, "POST", "/command", `{"cmd":"SET x 1"}`, 1000)
	if code != 200 || a["committed"] != true || a["nodeId"] != float64(leader) {
		t.Errorf("%d %v", code, a)
	}
	code, a = call(s, leader, "POST", "/command", `{"cmd":"GET x"}`, 1000)
	if code != 200 || a["value"] != "1" {
		t.Errorf("%d %v", code, a)
	}
	// Whoever leads next has it too.
	call(s, leader, "POST", "/stop", "", 1000)
	s.pass(1000)
	if s.cluster.State(s.cluster.Leader()).Data["x"] != "1" {
		t.Error("the new leader does not have the command")
	}
}

func TestAFollowerSendsTheClientToTheLeader(t *testing.T) {
	s, leader := start(t, 3)
	code, a := call(s, leader%3+1, "POST", "/command", `{"cmd":"SET x 1"}`, 1000)
	if code != 503 || a["committed"] != false || a["error"] != "not the leader" || a["leader"] != float64(leader) {
		t.Errorf("%d %v, the leader is %d", code, a, leader)
	}
}

func TestWithoutAMajorityTheAnswerIsUnknown(t *testing.T) {
	s, leader := start(t, 3)
	call(s, leader, "POST", "/cut", "", 1000)
	code, a := call(s, leader, "POST", "/command", `{"cmd":"SET x 1"}`, 2000)
	if code != 504 || a["committed"] != false || !strings.HasPrefix(a["error"].(string), "unknown") {
		t.Errorf("%d %v", code, a)
	}
	call(s, leader, "POST", "/heal", "", 1000)
	s.pass(1000)
	if code, a = call(s, s.cluster.Leader(), "POST", "/command", `{"cmd":"SET x 2"}`, 1000); code != 200 {
		t.Errorf("after the cut: %d %v", code, a)
	}
}

func TestANodeThatIsOffDoesNotAnswer(t *testing.T) {
	s, leader := start(t, 3)
	call(s, leader, "POST", "/stop", "", 1000)
	for _, path := range []string{"/state", "/log", "/health"} {
		if code, a := call(s, leader, "GET", path, "", 1000); code != 503 {
			t.Errorf("%s: %d %v", path, code, a)
		}
	}
	if code, _ := call(s, leader, "POST", "/command", `{"cmd":"SET x 1"}`, 1000); code != 503 {
		t.Errorf("/command: %d", code)
	}
	if code, a := call(s, leader, "POST", "/start", "", 1000); code != 200 || a["on"] != true {
		t.Errorf("/start: %d %v", code, a)
	}
	s.pass(1000)
	if code, a := call(s, leader, "GET", "/state", "", 1000); code != 200 || a["id"] != float64(leader) {
		t.Errorf("/state: %d %v", code, a)
	}
}

func TestABadCommandDoesNotGetIntoTheLog(t *testing.T) {
	s, leader := start(t, 3)
	for _, body := range []string{`{"cmd":"HELLO"}`, `{"cmd":""}`, `{`, `{"cmd":"SET x"}`} {
		if code, a := call(s, leader, "POST", "/command", body, 1000); code != 400 {
			t.Errorf("%s: %d %v", body, code, a)
		}
	}
	if last := s.cluster.State(leader).Last(); last != 1 {
		t.Errorf("the log has %d entries", last)
	}
	if code, _ := call(s, leader, "GET", "/command", "", 1000); code != http.StatusMethodNotAllowed {
		t.Errorf("GET /command: %d", code)
	}
}
