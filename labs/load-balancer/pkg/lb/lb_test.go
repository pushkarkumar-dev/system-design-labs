package lb_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/load-balancer/pkg/lb"
)

const seed = 1

// run plays ten quiet seconds, then the trouble, and then the rest of a minute.
// It counts what the clients saw from the start of the trouble.
func run(version string, trouble func(*lb.Sim)) *lb.Sim {
	s := lb.NewSim(version, 70, seed)
	s.Run(10 * time.Second)
	s.Good, s.Failed, s.Second = 0, 0, 0
	for _, server := range s.Servers {
		server.Got = 0
	}
	start := s.Now
	trouble(s)
	s.Run(start + time.Minute - s.Now)
	return s
}

func oneSlow(s *lb.Sim) { s.Server(2).Work = 500 * time.Millisecond }
func oneDies(s *lb.Sim) { s.Crash(s.Server(2)) }

func storm(s *lb.Sim) {
	work := func(d time.Duration) {
		for _, server := range s.Servers {
			server.Work = d
		}
	}
	work(time.Second)
	s.Run(5 * time.Second)
	work(100 * time.Millisecond)
}

func halfErrors(s *lb.Sim) {
	for _, server := range s.Servers {
		server.Errors = 0.5
	}
}

func TestOneAfterTheOtherLetsASlowServerFillUp(t *testing.T) {
	s := run("v0", oneSlow)
	if s.Server(2).Inside() < 500 || s.Server(1).Inside() > 10 {
		t.Errorf("v0: %v", s)
	}
	if s := run("v1", oneSlow); s.Failed != 0 || s.Server(2).Got > s.Server(1).Got/2 {
		t.Errorf("v1 should send less to the slow server: %d, %d, %v", s.Server(1).Got, s.Server(2).Got, s)
	}
}

func TestTheShortestQueueIsADeadServer(t *testing.T) {
	s := run("v1", oneDies)
	if got, all := s.Server(2).Got, s.Good+s.Failed; got < all*7/10 {
		t.Errorf("v1: the dead server got %d of %d", got, all)
	}
}

func TestSecondTryGoesToAnotherServer(t *testing.T) {
	s := run("v2", oneDies)
	if s.Failed != 0 || s.Second == 0 {
		t.Errorf("v2: %d second tries, %v", s.Second, s)
	}
}

func TestSecondTriesKeepAStormGoing(t *testing.T) {
	s := run("v2", storm)
	s.Good, s.Failed = 0, 0
	s.Run(time.Minute)
	if s.Good != 0 || s.Server(1).Inside() < 100 {
		t.Errorf("v2 was expected to stay under: %v", s)
	}
	if s := run("v1", storm); s.Server(1).Inside() > 10 {
		t.Errorf("v1 has no second tries and recovers: %v", s)
	}
}

func TestFuseAndJarEndTheStorm(t *testing.T) {
	s := run("v3", storm)
	s.Good, s.Failed = 0, 0
	s.Run(time.Minute)
	if s.Failed != 0 {
		t.Errorf("v3: %v", s)
	}
}

// clock is a v3 balancer whose time only the test moves.
func clock(urls ...string) (*lb.Breaker, *time.Duration) {
	var now time.Duration
	b := lb.NewBreaker(urls...)
	b.Now = func() time.Duration { return now }
	return b, &now
}

// fail lets requests end badly until the server is out.
func fail(b *lb.Breaker, server *lb.Server) {
	for !server.Out {
		server.Open++
		b.Done(server, lb.Bad)
	}
}

func picked(b *lb.Breaker, server *lb.Server, times int) (got int) {
	for range times {
		s := b.Pick()
		if s == server {
			got++
			continue // its request stays open
		}
		b.Done(s, lb.Good)
	}
	return got
}

func TestFuseBlowsAfterFiveFailuresInARow(t *testing.T) {
	b, _ := clock("one", "two")
	one := b.Servers()[0]
	for _, how := range []lb.Result{lb.Bad, lb.Bad, lb.Bad, lb.Bad, lb.Good, lb.Bad, lb.Bad, lb.Bad, lb.Bad} {
		one.Open++
		b.Done(one, how)
	}
	if one.Out {
		t.Fatal("four in a row are not enough")
	}
	one.Open++
	b.Done(one, lb.Bad)
	if !one.Out || picked(b, one, 100) != 0 {
		t.Errorf("after five it should get nothing: %+v", *one)
	}
}

func TestHalfOpenFuseLetsExactlyOneRequestThrough(t *testing.T) {
	b, now := clock("one", "two")
	one := b.Servers()[0]
	fail(b, one)

	*now = lb.Rest - time.Millisecond
	if got := picked(b, one, 100); got != 0 {
		t.Fatalf("no test before the rest is over, got %d", got)
	}
	*now = lb.Rest
	if got := picked(b, one, 100); got != 1 {
		t.Fatalf("one test, and only one: got %d", got)
	}
	b.Done(one, lb.Bad) // the test fails: rest again
	if got := picked(b, one, 100); got != 0 || !one.Out {
		t.Fatalf("after a bad test it rests again, got %d", got)
	}
	*now += lb.Rest
	if got := picked(b, one, 100); got != 1 {
		t.Fatalf("one more test: got %d", got)
	}
	b.Done(one, lb.Good)
	if one.Out || one.Fails != 0 {
		t.Errorf("a good answer brings it back: %+v", *one)
	}
}

func TestALateAnswerDoesNotMendTheFuse(t *testing.T) {
	b, _ := clock("one", "two")
	one := b.Servers()[0]
	one.Open = 1 // a request from before
	fail(b, one)
	b.Done(one, lb.Good)
	if !one.Out {
		t.Errorf("only the test may bring it back: %+v", *one)
	}
}

func TestTheJarHasALid(t *testing.T) {
	b, _ := clock("one", "two")
	for range 100_000 { // a quiet night
		b.Done(b.Pick(), lb.Good)
	}
	tries := 0
	for b.Again(b.Servers()[0]) != nil && tries < 1000 {
		tries++
	}
	if tries != lb.MaxCoins {
		t.Errorf("%d second tries in a row, the jar holds %d", tries, lb.MaxCoins)
	}
}

func TestOneRequestInFiveComesTwiceAtMost(t *testing.T) {
	s := run("v3", halfErrors)
	if most := int(lb.MaxCoins + lb.CoinsPerRequest*float64(s.Good+s.Failed) + 1); s.Second > most {
		t.Errorf("%d second tries, at most %d are allowed", s.Second, most)
	}
	if v2 := run("v2", halfErrors); v2.Second < 2*s.Second {
		t.Errorf("v2 has no budget: %d against %d", v2.Second, s.Second)
	}
}

/* ---------- over HTTP ---------- */

// server is a real server that answers with a status, and counts.
func server(t *testing.T, status int, wait time.Duration) (string, *atomic.Int32) {
	var got atomic.Int32
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got.Add(1)
		time.Sleep(wait)
		w.WriteHeader(status)
		w.Write([]byte(http.StatusText(status)))
	}))
	t.Cleanup(s.Close)
	return s.URL, &got
}

// ask sends some requests through a v2 balancer and returns the statuses.
func ask(t *testing.T, method string, times int, urls ...string) (statuses map[int]int) {
	balancer, err := lb.New("v2", urls...)
	if err != nil {
		t.Fatal(err)
	}
	front := httptest.NewServer(lb.NewProxy(balancer))
	defer front.Close()
	statuses = map[int]int{}
	for range times {
		var body strings.Reader
		body.Reset("")
		if method == http.MethodPost {
			body.Reset("one order")
		}
		r, err := http.NewRequest(method, front.URL, &body)
		if err != nil {
			t.Fatal(err)
		}
		resp, err := front.Client().Do(r)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		statuses[resp.StatusCode]++
	}
	return statuses
}

func TestTheClientDoesNotSeeTheFirstFailure(t *testing.T) {
	bad, got := server(t, 500, 0)
	good, _ := server(t, 200, 0)
	if s := ask(t, http.MethodGet, 10, bad, good); s[200] != 10 || got.Load() == 0 {
		t.Errorf("statuses %v, the bad server got %d", s, got.Load())
	}
}

func TestADeadServerIsTriedAgainSomewhereElse(t *testing.T) {
	dead := httptest.NewServer(http.NotFoundHandler())
	dead.Close() // the connection is refused
	good, _ := server(t, 200, 0)
	if s := ask(t, http.MethodGet, 10, dead.URL, good); s[200] != 10 {
		t.Errorf("statuses %v", s)
	}
}

func TestNoAnswerInTimeIsTriedAgainSomewhereElse(t *testing.T) {
	silent, got := server(t, 200, lb.Timeout+200*time.Millisecond)
	good, _ := server(t, 200, 0)
	if s := ask(t, http.MethodGet, 1, silent, good); s[200] != 1 || got.Load() != 1 {
		t.Errorf("statuses %v, the silent server got %d", s, got.Load())
	}
}

func TestAPostDoesNotComeTwice(t *testing.T) {
	bad, gotBad := server(t, 500, 0)
	good, gotGood := server(t, 200, 0)
	s := ask(t, http.MethodPost, 10, bad, good)
	if sum := gotBad.Load() + gotGood.Load(); sum != 10 || s[500] != int(gotBad.Load()) {
		t.Errorf("statuses %v, the servers got %d requests", s, sum)
	}
}
