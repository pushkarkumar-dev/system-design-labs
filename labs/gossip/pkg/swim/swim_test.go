package swim

import (
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"slices"
	"testing"
	"time"
)

var versions = []string{"v0", "v1", "v2", "v3"}

// cluster starts some nodes and waits until everybody knows everybody.
func cluster(t *testing.T, version string, size int, seed uint64) *Sim {
	t.Helper()
	s := NewSim(version, size, seed)
	if _, ok := s.RunUntil(30*time.Second, s.AllRight); !ok {
		t.Fatalf("%s, seed %d: after 30 seconds not everybody knows everybody", version, seed)
	}
	return s
}

// waitFor lets time pass until all others have a node on their list like this.
func waitFor(t *testing.T, s *Sim, limit time.Duration, about string, status Status) time.Duration {
	t.Helper()
	others := len(s.running())
	if s.nodes[about].up {
		others--
	}
	took, ok := s.RunUntil(limit, func() bool { return s.Count(about, status) == others })
	if !ok {
		t.Fatalf("%s: after %v only %d of %d nodes have %s as %s",
			s.version, limit, s.Count(about, status), others, about, status)
	}
	return took
}

func TestEverybodyKnowsEverybody(t *testing.T) {
	for _, version := range versions {
		for seed := range uint64(5) {
			s := cluster(t, version, 12, seed)
			waitFor(t, s, 15*time.Second, s.Add(), Alive) // one more
		}
	}
}

// ── v0 ──────────────────────────────────────────────────────────────────────

func TestV0ADeadNodeStaysOnTheLists(t *testing.T) {
	s := cluster(t, "v0", 8, 1)
	dead := s.Addrs()[3]
	s.Crash(dead)
	s.Run(10 * time.Minute)
	if n := s.Count(dead, Alive); n != 7 {
		t.Errorf("v0 cannot find a dead node, but only %d of 7 still have it", n)
	}
}

// ── v1 ──────────────────────────────────────────────────────────────────────

func TestADeadNodeIsFound(t *testing.T) {
	for _, version := range versions[1:] {
		for seed := range uint64(5) {
			s := cluster(t, version, 8, seed)
			dead := s.Addrs()[3]
			s.Crash(dead)
			took := waitFor(t, s, 40*time.Second, dead, Dead)
			if version != "v1" && took < SuspectTime {
				t.Errorf("%s: dead after %v, but a suspect has %v to object", version, took, SuspectTime)
			}
		}
	}
}

// In a big cluster more nodes ask, so somebody notices a dead node just as fast.
func TestABigClusterIsNotSlower(t *testing.T) {
	mean := func(size int) time.Duration {
		var sum time.Duration
		for seed := range uint64(20) {
			s := cluster(t, "v1", size, seed)
			dead := s.Addrs()[size/2]
			s.Crash(dead)
			took, _ := s.RunUntil(time.Minute, func() bool { return s.Count(dead, Dead) > 0 })
			sum += took
		}
		return sum / 20
	}
	small, big := mean(5), mean(40)
	if big > small+time.Second {
		t.Errorf("the first one notices after %v with 5 nodes and after %v with 40", small, big)
	}
}

// Only the line between two nodes is broken. The helpers can still reach both.
func TestOneBrokenLineDoesNoHarm(t *testing.T) {
	for _, version := range versions[1:] {
		s := cluster(t, version, 8, 1)
		a, b := s.Addrs()[2], s.Addrs()[5]
		s.Reach = func(from, to string) bool {
			return !(from == a && to == b || from == b && to == a)
		}
		s.RunUntil(5*time.Minute, func() bool { return !s.AllRight() })
		if !s.AllRight() {
			t.Errorf("%s: %d lists have %s as gone, %d have %s", version,
				s.Count(a, Suspect)+s.Count(a, Dead), a, s.Count(b, Suspect)+s.Count(b, Dead), b)
		}
	}
}

func TestV1APauseMeansDeadForEver(t *testing.T) {
	s := cluster(t, "v1", 8, 1)
	slow := s.Addrs()[3]
	s.Pause(slow)
	waitFor(t, s, 30*time.Second, slow, Dead)
	s.Resume(slow)
	s.Run(10 * time.Minute)
	if n := s.Count(slow, Dead); n != 7 {
		t.Errorf("v1 has no way back, but only %d of 7 have the node as dead", n)
	}
}

// ── v2 and v3 ───────────────────────────────────────────────────────────────

func TestASuspectObjects(t *testing.T) {
	for _, version := range versions[2:] {
		for seed := range uint64(10) {
			s := cluster(t, version, 8, seed)
			slow := s.Addrs()[3]
			s.Pause(slow)
			s.RunUntil(30*time.Second, func() bool { return s.Count(slow, Suspect) > 0 })
			s.Run(time.Second)
			s.Resume(slow)
			s.RunUntil(20*time.Second, func() bool {
				if s.Count(slow, Dead) > 0 {
					t.Fatalf("%s, seed %d: dead, although it was away for a moment only", version, seed)
				}
				return false
			})
			if s.Count(slow, Alive) != 7 {
				t.Errorf("%s, seed %d: not everybody has it as alive again", version, seed)
			}
			if self, _ := s.Says(slow, slow); self.Incarnation == 0 {
				t.Errorf("%s, seed %d: it did not object", version, seed)
			}
		}
	}
}

// A node was away for so long that everybody has it as dead, and nobody talks
// about it any more. It still has to find its way back.
func TestALongPause(t *testing.T) {
	for _, version := range versions[2:] {
		for seed := range uint64(5) {
			s := cluster(t, version, 8, seed)
			slow := s.Addrs()[3]
			s.Pause(slow)
			s.Run(2 * time.Minute)
			if n := s.Count(slow, Dead); n != 7 {
				t.Fatalf("%s, seed %d: only %d of 7 have it as dead", version, seed, n)
			}
			s.Resume(slow)
			if _, ok := s.RunUntil(30*time.Second, s.AllRight); !ok {
				t.Errorf("%s, seed %d: it is back, but not on all lists", version, seed)
			}
		}
	}
}

// A node crashes and starts again with an empty memory. It does not know that the
// others have called it dead, and not which number it had.
func TestARestartedNodeIsWelcome(t *testing.T) {
	for _, version := range versions[2:] {
		for seed := range uint64(5) {
			s := cluster(t, version, 8, seed)
			node := s.Addrs()[3]
			for range 3 { // three times, so its number is higher than 0 and 1
				s.Crash(node)
				waitFor(t, s, 40*time.Second, node, Dead)
				s.Restart(node)
				waitFor(t, s, 30*time.Second, node, Alive)
			}
			if _, ok := s.RunUntil(30*time.Second, s.AllRight); !ok {
				t.Errorf("%s, seed %d: the node itself does not know everybody", version, seed)
			}
		}
	}
}

// The network falls into two halves. Each calls the other one dead. When the
// line works again, they have to find each other.
func TestTwoHalvesFindEachOther(t *testing.T) {
	for _, version := range versions[2:] {
		for seed := range uint64(5) {
			s := cluster(t, version, 8, seed)
			left := s.Addrs()[:4]
			s.Reach = func(from, to string) bool {
				return slices.Contains(left, from) == slices.Contains(left, to)
			}
			s.Run(2 * time.Minute)
			if n := s.Count(left[0], Dead); n != 4 {
				t.Fatalf("%s, seed %d: %d of 4 have the other half as dead", version, seed, n)
			}
			s.Reach = nil
			if _, ok := s.RunUntil(time.Minute, s.AllRight); !ok {
				t.Errorf("%s, seed %d: the halves do not find each other", version, seed)
			}
		}
	}
}

// Every tenth message gets lost. Nobody may be called dead for that.
func TestLostMessages(t *testing.T) {
	for _, version := range versions[2:] {
		for seed := range uint64(5) {
			s := cluster(t, version, 8, seed)
			s.Loss = 0.1
			s.RunUntil(5*time.Minute, func() bool {
				for _, addr := range s.Addrs() {
					if s.Count(addr, Dead) > 0 {
						t.Fatalf("%s, seed %d: %s runs, but is dead on a list", version, seed, addr)
					}
				}
				return false
			})
		}
	}
}

// Which line wins, the old one or the new one?
func TestV2WhichLineWins(t *testing.T) {
	line := func(status Status, incarnation uint64) Member {
		return Member{"cache.02:7946", status, incarnation}
	}
	for _, c := range []struct {
		old, heard Member
		wins       bool
	}{
		{line(Alive, 1), line(Alive, 1), false},
		{line(Alive, 1), line(Suspect, 1), true},
		{line(Suspect, 1), line(Alive, 1), false}, // an old list
		{line(Suspect, 1), line(Suspect, 1), false},
		{line(Suspect, 1), line(Alive, 2), true}, // it objects
		{line(Suspect, 1), line(Dead, 1), true},
		{line(Dead, 1), line(Suspect, 1), false},
		{line(Dead, 1), line(Alive, 1), false},
		{line(Dead, 1), line(Alive, 2), true},  // it is back
		{line(Alive, 2), line(Dead, 1), false}, // an old rumour
	} {
		n := NewSuspectNode("cache.01:7946", func(string, Message) {}, rand.New(rand.NewPCG(1, 1)))
		n.hear(time.Time{}, c.old)
		if got := n.hear(time.Time{}, c.heard); got != c.wins {
			t.Errorf("on the list %v, heard %v: wins %v, want %v", c.old, c.heard, got, c.wins)
		}
	}
}

// The five seconds of a suspect begin when we hear of it. Hearing it again must
// not start them again, or nobody would ever be dead.
func TestV2TheTimeOfASuspectRunsOnce(t *testing.T) {
	n := NewSuspectNode("cache.01:7946", func(string, Message) {}, rand.New(rand.NewPCG(1, 1)))
	now := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	suspect := Member{"cache.02:7946", Suspect, 0}
	for range 49 {
		n.Receive(now, Message{From: "cache.03:7946", Kind: "list", News: []Member{suspect}})
		n.Tick(now)
		now = now.Add(100 * time.Millisecond)
	}
	if m, _ := n.Member(suspect.Addr); m.Status != Suspect {
		t.Fatalf("after 4.9 s it is %s", m.Status)
	}
	n.Tick(now.Add(100 * time.Millisecond))
	if m, _ := n.Member(suspect.Addr); m.Status != Dead {
		t.Errorf("after 5 s it is still %s", m.Status)
	}
}

// ── v3 ──────────────────────────────────────────────────────────────────────

// When nothing happens, nobody has news. And a message does not grow with the
// cluster, as it does in v2.
func TestV3MessagesStaySmall(t *testing.T) {
	weigh := func(version string, size int) (perMessage, longest int) {
		s := cluster(t, version, size, 1)
		s.Run(20 * time.Second) // the news of the start die out
		s.Weigh = true
		sent := s.Sent
		s.Run(10 * time.Second)
		return s.Bytes / (s.Sent - sent), s.Longest
	}
	for _, size := range []int{10, 60} {
		all, _ := weigh("v2", size)
		news, longest := weigh("v3", size)
		t.Logf("%d nodes: %d bytes for a message in v2, %d in v3, the longest %d", size, all, news, longest)
		if longest > 1400 {
			t.Errorf("%d nodes: a message has %d bytes and does not fit into a packet", size, longest)
		}
		if size == 60 && news*5 > all {
			t.Errorf("%d nodes: %d bytes in v3, but want much less than the %d of v2", size, news, all)
		}
	}
}

func TestV3NewsAreForgotten(t *testing.T) {
	s := cluster(t, "v3", 12, 1)
	s.Crash(s.Addrs()[3])
	s.Run(time.Minute)
	for _, addr := range s.running() {
		if n := s.nodes[addr].Node.(*PiggybackNode); len(n.rumors) > 0 {
			t.Errorf("%s still has %d news, although nothing has happened for long", addr, len(n.rumors))
		}
	}
}

// ── What travels over the network ───────────────────────────────────────────

func TestMessageAsJSON(t *testing.T) {
	for want, m := range map[string]Message{
		`{"kind":"ping","seq":7}`: {From: "x", Kind: "ping", Seq: 7},
		`{"kind":"ask","seq":7,"target":"cache.03:7946"}`: {
			Kind: "ask", Seq: 7, Target: "cache.03:7946",
		},
		`{"kind":"list","news":[{"addr":"cache.02:7946","status":"suspect","incarnation":3}]}`: {
			Kind: "list", News: []Member{{"cache.02:7946", Suspect, 3}},
		},
	} {
		got, err := json.Marshal(m)
		if err != nil || string(got) != want {
			t.Errorf("got  %s (%v)\nwant %s", got, err, want)
		}
		var back Message
		if err := json.Unmarshal(got, &back); err != nil || fmt.Sprint(back.News) != fmt.Sprint(m.News) {
			t.Errorf("%s comes back as %v (%v)", want, back, err)
		}
	}
	var m Member
	if json.Unmarshal([]byte(`{"addr":"a:1","status":"zombie"}`), &m) == nil {
		t.Error("a zombie is no status")
	}
}

func TestNoSuchVersion(t *testing.T) {
	if _, err := New("v9", "a:1", nil, nil); err == nil {
		t.Error("want an error")
	}
}

// What a hundred servers send while nothing happens. The page shows these two
// numbers.
func TestWhatItCostsWhenNothingHappens(t *testing.T) {
	for _, c := range []struct {
		version  string
		at, most int
	}{{"v2", 33_000, 37_000}, {"v3", 700, 1300}} {
		s := cluster(t, c.version, 100, 1)
		s.Run(20 * time.Second)
		s.Weigh = true
		s.Run(10 * time.Second)
		each := s.Bytes / 10 / 100
		t.Logf("%s: %d bytes a second from every one of 100 servers", c.version, each)
		if each < c.at || each > c.most {
			t.Errorf("%s: %d bytes a second, the page says %d to %d", c.version, each, c.at, c.most)
		}
	}
}
