package discovery

import (
	"errors"
	"fmt"
	"slices"
	"sync"
	"testing"
	"time"
)

func pay(number int) Instance {
	return Instance{"payment", fmt.Sprintf("pay-%d", number), fmt.Sprintf("10.0.0.%d:8080", number)}
}

// watch is a clock that only the test turns.
type watch struct{ now time.Time }

func newWatch() *watch                 { return &watch{time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)} }
func (w *watch) clock() time.Time      { return w.now }
func (w *watch) turn(by time.Duration) { w.now = w.now.Add(by) }

func registries() map[string]simRegistry {
	return map[string]simRegistry{
		"v0": NewRegistry(),
		"v1": NewLeaseRegistry(TTL, newWatch().clock),
		"v3": NewWatchRegistry(TTL, newWatch().clock),
	}
}

func expect(t *testing.T, what string, got []Instance, want ...Instance) {
	t.Helper()
	if !slices.Equal(got, want) {
		t.Fatalf("%s:\n  got  %v\n  want %v", what, got, want)
	}
}

func TestServersComeAndGo(t *testing.T) {
	for name, r := range registries() {
		if list := r.Lookup("payment"); list == nil || len(list) != 0 {
			t.Errorf("%s: want an empty list, got %#v", name, list)
		}
		r.Register(pay(2))
		r.Register(pay(1))
		r.Register(Instance{"search", "pay-1", "10.0.0.9:8080"}) // same ID, another service
		expect(t, name+": two servers", r.Lookup("payment"), pay(1), pay(2))

		if !r.Deregister("payment", "pay-1") {
			t.Errorf("%s: pay-1 was there", name)
		}
		if r.Deregister("payment", "pay-1") {
			t.Errorf("%s: pay-1 cannot leave twice", name)
		}
		expect(t, name+": one has left", r.Lookup("payment"), pay(2))
	}
}

// A server that crashes and is back before its entry has ended must not be
// refused. It is at its new address at once, and it is not there twice.
func TestAServerThatIsBack(t *testing.T) {
	for name, r := range registries() {
		r.Register(pay(1))
		moved := Instance{"payment", "pay-1", "10.0.0.77:8080"}
		r.Register(moved)
		expect(t, name, r.Lookup("payment"), moved)
	}
}

func TestV1AnEntryEndsAfter30Seconds(t *testing.T) {
	w := newWatch()
	r := NewLeaseRegistry(TTL, w.clock)
	r.Register(pay(1))
	r.Register(pay(2))

	w.turn(20 * time.Second)
	r.Register(pay(2)) // only one of them is still alive
	w.turn(10*time.Second - 1)
	expect(t, "just before 30 seconds", r.Lookup("payment"), pay(1), pay(2))
	w.turn(1)
	expect(t, "after 30 seconds", r.Lookup("payment"), pay(2))

	r.Sweep()
	if len(r.leases) != 1 {
		t.Errorf("want 1 entry in memory, got %d", len(r.leases))
	}
	r.Register(pay(1))
	expect(t, "back again", r.Lookup("payment"), pay(1), pay(2))
}

// ── The same accident, four versions ────────────────────────────────────────

var versions = []string{"v0", "v1", "v2", "v3"}

// accident lets something happen right after a heartbeat of server 2, and counts
// the requests that fail in the two minutes after it.
func accident(version string, happen func(s *Sim)) (failed int, until time.Duration) {
	s := NewSim(version)
	if version != "v0" {
		s.RunToBeatOf(s.Server(2))
	}
	s.Good, s.Failed = 0, 0
	began := s.Now
	happen(s)
	s.Run(began.Add(2 * time.Minute).Sub(s.Now))
	if s.Failed == 0 {
		return 0, 0
	}
	return s.Failed, s.Last.Sub(began)
}

func TestAServerCrashes(t *testing.T) {
	want := map[string]struct{ from, to time.Duration }{
		"v0": {2*time.Minute - time.Second, 2 * time.Minute}, // for ever
		"v1": {TTL - time.Second, TTL},
		"v2": {TTL, TTL + Refresh},
		"v3": {TTL - time.Second, TTL + SweepEvery},
	}
	for _, version := range versions {
		_, until := accident(version, func(s *Sim) { s.Crash(s.Server(2)) })
		if until < want[version].from || until > want[version].to {
			t.Errorf("%s: requests fail until %v after the crash, want %v to %v",
				version, until, want[version].from, want[version].to)
		}
	}
}

func TestAServerStopsProperly(t *testing.T) {
	for _, version := range versions {
		failed, until := accident(version, func(s *Sim) { s.Stop(s.Server(2)) })
		if version == "v2" && until > Refresh {
			t.Errorf("v2: the caller uses a list that is older than %v", Refresh)
		}
		if version != "v2" && failed > 0 {
			t.Errorf("%s: the server said goodbye, and %d requests fail", version, failed)
		}
	}
}

func TestOneLostHeartbeatDoesNoHarm(t *testing.T) {
	for _, version := range versions {
		failed, _ := accident(version, func(s *Sim) {
			s.Server(2).Mute = true
			s.Run(2 * Beat)
			s.Server(2).Mute = false
		})
		if failed > 0 {
			t.Errorf("%s: %d requests fail", version, failed)
		}
	}
}

func TestTheRegistryIsDown(t *testing.T) {
	for _, version := range versions {
		failed, _ := accident(version, func(s *Sim) {
			s.Down = true
			s.Run(time.Minute)
			s.Down = false
		})
		asks := version == "v0" || version == "v1"
		if asks && failed < 600 {
			t.Errorf("%s: only %d requests fail, but the caller cannot ask for a minute", version, failed)
		}
		if !asks && failed > 0 {
			t.Errorf("%s: %d requests fail, although the caller has a list", version, failed)
		}
	}
}

// The registry starts again and knows nobody. The callers of v2 and v3 must not
// throw away their list for that.
func TestTheRegistryHasForgottenEverything(t *testing.T) {
	for _, version := range versions {
		failed, until := accident(version, func(s *Sim) { s.RestartRegistry() })
		switch {
		case version == "v0" && failed != 1200:
			t.Errorf("v0: nobody registers again, and still only %d of 1,200 requests fail", failed)
		case version == "v1" && (failed == 0 || until > Beat):
			t.Errorf("v1: %d requests fail until %v, want some, until the next heartbeat", failed, until)
		case (version == "v2" || version == "v3") && failed > 0:
			t.Errorf("%s: %d requests fail", version, failed)
		}
	}
}

func TestANewServerGetsWork(t *testing.T) {
	for _, version := range versions {
		s := NewSim(version)
		server := s.Add()
		s.Run(2 * time.Second)
		if version != "v2" && server.Requests == 0 {
			t.Errorf("%s: no request in two seconds", version)
		}
		s.Run(Refresh)
		if server.Requests == 0 {
			t.Errorf("%s: no request in %v", version, Refresh+2*time.Second)
		}
	}
}

// ── v3 ──────────────────────────────────────────────────────────────────────

// newest returns what is in the channel, and fails when there is nothing.
func newest(t *testing.T, lists <-chan []Instance) []Instance {
	t.Helper()
	select {
	case list := <-lists:
		return list
	default:
		t.Fatal("the registry has not said anything")
		return nil
	}
}

func silent(t *testing.T, lists <-chan []Instance) {
	t.Helper()
	select {
	case list := <-lists:
		t.Fatalf("nothing has changed, but the registry sends %v", list)
	default:
	}
}

func TestV3TellsAboutEveryChange(t *testing.T) {
	w := newWatch()
	r := NewWatchRegistry(TTL, w.clock)
	r.Register(pay(1))
	lists, _ := r.Watch("payment")
	expect(t, "it starts with the list", newest(t, lists), pay(1))

	r.Register(pay(2))
	expect(t, "a new server", newest(t, lists), pay(1), pay(2))
	w.turn(Beat)
	r.Register(pay(2))
	r.Register(Instance{"search", "s-1", "10.0.0.9:8080"})
	silent(t, lists) // a heartbeat, and another service

	w.turn(TTL - Beat)
	silent(t, lists)
	r.Sweep()
	expect(t, "pay-1 did not register again", newest(t, lists), pay(2))
	r.Deregister("payment", "pay-2")
	expect(t, "pay-2 has left", newest(t, lists))
}

// A caller that has no time gets the newest list, not all of them, and the
// registry does not wait for it.
func TestV3ASlowCaller(t *testing.T) {
	r := NewWatchRegistry(TTL, newWatch().clock)
	lists, _ := r.Watch("payment")
	for i := range 100 {
		r.Register(Instance{"payment", "pay-1", fmt.Sprintf("10.0.0.%d:8080", i)})
	}
	expect(t, "the newest", newest(t, lists), Instance{"payment", "pay-1", "10.0.0.99:8080"})
	silent(t, lists)
}

// Between the end of a lease and the next sweep the registry knows more than the
// callers. Whatever happens in that second, in the end they have the right list.
func TestV3BetweenTwoSweeps(t *testing.T) {
	happen := map[string]func(r *WatchRegistry){
		"nothing":            func(*WatchRegistry) {},
		"it is taken out":    func(r *WatchRegistry) { r.Deregister("payment", "pay-1") },
		"it is back":         func(r *WatchRegistry) { r.Register(pay(1)) },
		"another one beats":  func(r *WatchRegistry) { r.Register(pay(2)) },
		"somebody looks":     func(r *WatchRegistry) { r.Lookup("payment") },
		"another caller":     func(r *WatchRegistry) { r.Watch("payment") },
		"a caller, and back": func(r *WatchRegistry) { r.Watch("payment"); r.Register(pay(1)) },
	}
	for name, do := range happen {
		w := newWatch()
		r := NewWatchRegistry(TTL, w.clock)
		r.Register(pay(1))
		w.turn(Beat)
		r.Register(pay(2))
		early, _ := r.Watch("payment")
		has := newest(t, early)
		w.turn(TTL - Beat) // the lease of pay-1 has ended
		late, _ := r.Watch("payment")
		hasLate := newest(t, late)

		do(r)
		r.Sweep()
		select {
		case has = <-early:
		default:
		}
		select {
		case hasLate = <-late:
		default:
		}
		expect(t, name, has, r.Lookup("payment")...)
		expect(t, name+", second caller", hasLate, r.Lookup("payment")...)
	}
}

// Callers come and go while servers register. Nothing may crash, and no change
// may get lost between the first list and the ones after it.
func TestV3ManyAtOnce(t *testing.T) {
	r := NewWatchRegistry(TTL, time.Now)
	stay := make([]<-chan []Instance, 20)
	var all sync.WaitGroup
	for i := range 20 {
		all.Add(3)
		go func() {
			defer all.Done()
			for range 50 {
				r.Register(pay(i))
				r.Deregister("payment", pay(i).ID)
			}
			r.Register(pay(i))
		}()
		go func() {
			defer all.Done()
			for range 50 {
				_, stop := r.Watch("payment")
				stop()
			}
		}()
		go func() {
			defer all.Done()
			stay[i], _ = r.Watch("payment")
		}()
	}
	all.Wait()
	want := r.Lookup("payment")
	if len(want) != 20 {
		t.Fatalf("want 20 servers, got %d", len(want))
	}
	for _, lists := range stay {
		expect(t, "what a caller knows in the end", newest(t, lists), want...)
	}
	if n := len(r.watchers["payment"]); n != 20 {
		t.Errorf("20 callers have stayed, but the registry has %d", n)
	}
}

func TestNobodyIsThere(t *testing.T) {
	none := func(string) ([]Instance, error) { return nil, nil }
	callers := map[string]Caller{
		"v0": NewAskingCaller("payment", none),
		"v2": NewPollingCaller("payment", none, time.Now),
		"v3": &WatchingCaller{},
	}
	for name, caller := range callers {
		if _, err := caller.Next(); !errors.Is(err, ErrNobody) {
			t.Errorf("%s: want ErrNobody, got %v", name, err)
		}
	}
}

func TestOneAfterTheOther(t *testing.T) {
	caller := &WatchingCaller{}
	caller.Update([]Instance{pay(1), pay(2), pay(3)})
	var got []Instance
	for range 6 {
		inst, _ := caller.Next()
		got = append(got, inst)
	}
	expect(t, "six requests", got, pay(1), pay(2), pay(3), pay(1), pay(2), pay(3))
}
