package ring

import (
	"fmt"
	"slices"
	"testing"
)

var five = []string{"cache.01", "cache.02", "cache.03", "cache.04", "cache.05"}

func with(r Router, names ...string) Router {
	for _, name := range names {
		r.Add(Node{Name: name})
	}
	return r
}

func someKeys(n int) []string {
	keys := make([]string, n)
	for i := range keys {
		keys[i] = fmt.Sprintf("key:%d", i)
	}
	return keys
}

func ownerOfEach(r Router, keys []string) map[string]string {
	owner := map[string]string{}
	for _, key := range keys {
		owner[key] = r.Owner(key)
	}
	return owner
}

func moved(before, after map[string]string) int {
	n := 0
	for key := range before {
		if before[key] != after[key] {
			n++
		}
	}
	return n
}

func sum(load map[string]int) int {
	total := 0
	for _, n := range load {
		total += n
	}
	return total
}

// The versions with a ring, each without servers.
func rings() map[string]func() Router {
	return map[string]func() Router{
		"v1": func() Router { return NewRing() },
		"v2": func() Router { return NewVNodeRing(100) },
		"v3": func() Router { return NewCopyRing(100, 2) },
	}
}

func all() map[string]func() Router {
	versions := rings()
	versions["v0"] = func() Router { return NewRemainder() }
	return versions
}

// The numbers come from Python's hashlib. A client in any language has to get
// the same ones, or it looks for its keys on the wrong servers.
func TestHashIsTheSameEverywhere(t *testing.T) {
	for text, want := range map[string]uint32{"user:42": 1457184536, "key:0": 3750144898, "": 3558706393} {
		if got := Hash(text); got != want {
			t.Errorf("Hash(%q) = %d, want %d", text, got, want)
		}
	}
}

func TestNoServers(t *testing.T) {
	for name, empty := range all() {
		if got := empty().Owner("a"); got != "" {
			t.Errorf("%s: no servers, but the key belongs to %q", name, got)
		}
	}
	if got := NewCopyRing(100, 2).Owners("a"); len(got) != 0 {
		t.Errorf("v3: no servers, but the key belongs to %v", got)
	}
}

func TestAddingAServerTwice(t *testing.T) {
	keys := someKeys(2_000)
	for name, empty := range all() {
		once := ownerOfEach(with(empty(), five...), keys)
		twice := ownerOfEach(with(empty(), slices.Concat(five, five)...), keys)
		if n := moved(once, twice); n != 0 {
			t.Errorf("%s: %d keys moved although no server is new", name, n)
		}
	}
}

// ── v0 ──────────────────────────────────────────────────────────────────────

func TestV0MovesMostKeys(t *testing.T) {
	keys := someKeys(10_000)
	r := with(NewRemainder(), five...)
	before := ownerOfEach(r, keys)
	r.Add(Node{Name: "cache.06"})

	// 5 of 6 keys move: 8,333 on average.
	if n := moved(before, ownerOfEach(r, keys)); n < 8_100 || n > 8_600 {
		t.Errorf("%d of 10,000 keys moved, want about 8,333", n)
	}
}

func TestV0TheOrderMatters(t *testing.T) {
	keys := someKeys(10_000)
	mine := with(NewRemainder(), "a", "b", "c", "d", "e")
	yours := with(NewRemainder(), "b", "c", "d", "e", "a")
	if n := moved(ownerOfEach(mine, keys), ownerOfEach(yours, keys)); n != 10_000 {
		t.Errorf("%d keys are somewhere else, want all of them", n)
	}
}

// ── v1 and everything after it ──────────────────────────────────────────────

func TestOnlyTheNewServerGetsKeys(t *testing.T) {
	keys := someKeys(10_000)
	for name, empty := range rings() {
		r := with(empty(), five...)
		before := ownerOfEach(r, keys)

		r.Add(Node{Name: "cache.06"})
		for key, owner := range ownerOfEach(r, keys) {
			if owner != before[key] && owner != "cache.06" {
				t.Fatalf("%s: %s moved from %s to %s, but only cache.06 is new", name, key, before[key], owner)
			}
		}

		r.Remove("cache.06")
		if n := moved(before, ownerOfEach(r, keys)); n != 0 {
			t.Errorf("%s: cache.06 came and went, and %d keys are not back", name, n)
		}
	}
}

func TestTheOrderDoesNotMatterOnARing(t *testing.T) {
	keys := someKeys(10_000)
	// The hashes of the last two names are the same number, 2909141214.
	names := append(slices.Clone(five), "node-25148", "node-26591")
	backwards := slices.Clone(names)
	slices.Reverse(backwards)

	for name, empty := range rings() {
		mine, yours := with(empty(), names...), with(empty(), backwards...)
		if n := moved(ownerOfEach(mine, keys), ownerOfEach(yours, keys)); n != 0 {
			t.Errorf("%s: two clients with the same servers disagree about %d keys", name, n)
		}
	}
}

func TestTwoServersOnTheSamePlace(t *testing.T) {
	if Hash("node-25148") != Hash("node-26591") {
		t.Fatal("this test needs two names with the same hash")
	}
	keys := someKeys(10_000)
	r := with(NewRing(), "node-25148", "node-26591", "cache.01")
	r.Remove("node-25148")

	want := ownerOfEach(with(NewRing(), "node-26591", "cache.01"), keys)
	if n := moved(want, ownerOfEach(r, keys)); n != 0 {
		t.Errorf("one of the two left and took the other one's place away: %d keys are wrong", n)
	}
}

func TestWhoGetsTheKeysOfADeadServer(t *testing.T) {
	keys := someKeys(10_000)
	for name, heirs := range map[string]int{"v1": 1, "v2": 4, "v3": 4} {
		r := with(rings()[name](), five...)
		before := ownerOfEach(r, keys)
		r.Remove("cache.05")
		after := ownerOfEach(r, keys)

		got := map[string]int{}
		for _, key := range keys {
			switch {
			case before[key] == "cache.05":
				got[after[key]]++
			case before[key] != after[key]:
				t.Fatalf("%s: %s moved, but its server is alive", name, key)
			}
		}
		if len(got) != heirs {
			t.Errorf("%s: %d servers took over, want %d: %v", name, len(got), heirs, got)
		}
	}
}

// ── v2 ──────────────────────────────────────────────────────────────────────

// Fifty clusters with other names, so that no lucky ring decides.
func TestV2IsMuchFairerThanV1(t *testing.T) {
	keys := someKeys(5_000)
	var v1, v2 float64
	for i := range 50 {
		names := []string{}
		for j := range 5 {
			names = append(names, fmt.Sprintf("cluster-%d.cache-%d", i, j))
		}
		v1 += Spread(Load(with(NewRing(), names...), names, keys)) / 50
		v2 += Spread(Load(with(NewVNodeRing(100), names...), names, keys)) / 50
	}
	t.Logf("average spread: %.2f with one mark, %.2f with 100", v1, v2)
	if v1 < 0.6 || v2 > 0.12 {
		t.Errorf("spread %.2f with one mark and %.2f with 100, want more than 0.6 and less than 0.12", v1, v2)
	}
}

func TestV2TakesAFewKeysFromEveryServer(t *testing.T) {
	keys := someKeys(10_000)
	r := with(NewVNodeRing(100), five...)
	before := Load(r, five, keys)
	r.Add(Node{Name: "cache.06"})
	after := Load(r, five, keys)

	for _, name := range five {
		if after[name] >= before[name] {
			t.Errorf("%s gave nothing to the new server", name)
		}
	}
	// 1 of 6 keys moves: 1,667 on average over many rings.
	if n := after["cache.06"]; n < 1_300 || n > 2_000 {
		t.Errorf("%d of 10,000 keys moved, want about 1,667", n)
	}
}

func TestV2ABigServerGetsMore(t *testing.T) {
	keys := someKeys(10_000)
	r := with(NewVNodeRing(100), five...)
	r.Add(Node{Name: "cache.01", Weight: 2}) // instead of its 100 marks, not on top of them

	load := Load(r, five, keys)
	others := float64(sum(load)-load["cache.01"]) / 4
	if ratio := float64(load["cache.01"]) / others; ratio < 1.6 || ratio > 2.4 {
		t.Errorf("twice as big, but %.1f times the keys: %v", ratio, load)
	}
}

// ── v3 ──────────────────────────────────────────────────────────────────────

func TestV3CopiesAreOnDifferentServers(t *testing.T) {
	r := NewCopyRing(100, 3)
	with(r, five...)
	for _, key := range someKeys(10_000) {
		owners := r.Owners(key)
		if len(owners) != 3 || owners[0] != r.Owner(key) {
			t.Fatalf("%s is on %v, want three servers and %s first", key, owners, r.Owner(key))
		}
		if owners[0] == owners[1] || owners[1] == owners[2] || owners[0] == owners[2] {
			t.Fatalf("%s has two copies on one server: %v", key, owners)
		}
	}
}

func TestV3FewerServersThanCopies(t *testing.T) {
	r := NewCopyRing(100, 3)
	with(r, "cache.01", "cache.02")
	if got := r.Owners("a"); len(got) != 2 {
		t.Errorf("two servers, and the key is on %v", got)
	}
}

func TestV3TheSecondServerIsTheNextOwner(t *testing.T) {
	keys := someKeys(2_000)
	for _, dead := range five {
		before, after := NewCopyRing(100, 2), NewCopyRing(100, 2)
		with(before, five...)
		with(after, five...)
		after.Remove(dead)
		for _, key := range keys {
			owners := before.Owners(key)
			if owners[0] == dead && after.Owner(key) != owners[1] {
				t.Fatalf("%s: %s dies, the copy is on %s, but %s is asked", key, dead, owners[1], after.Owner(key))
			}
		}
	}
}

// ── a cluster with data ─────────────────────────────────────────────────────

func full(r Router, keys []string) *Cluster {
	c := NewCluster(r)
	for _, name := range five {
		c.Join(Node{Name: name})
	}
	for _, key := range keys {
		c.Put(key)
	}
	return c
}

func TestADeadServerTakesItsKeysAlong(t *testing.T) {
	keys := someKeys(10_000)
	for _, dead := range five {
		v2 := full(NewVNodeRing(100), keys)
		had := v2.Load(keys)[dead]
		v2.Crash(dead)
		if n := v2.Missing(keys); n != had {
			t.Errorf("v2: %s had %d keys and dies, and %d keys are missing", dead, had, n)
		}

		v3 := full(NewCopyRing(100, 2), keys)
		v3.Crash(dead)
		if n := v3.Missing(keys); n != 0 {
			t.Errorf("v3: %s dies, and %d keys are missing in spite of the copies", dead, n)
		}
	}
}

func TestANewServerStartsEmpty(t *testing.T) {
	keys := someKeys(10_000)
	v2 := full(NewVNodeRing(100), keys)
	v2.Join(Node{Name: "cache.06"})
	if n, its := v2.Missing(keys), v2.Load(keys)["cache.06"]; n != its {
		t.Errorf("v2: cache.06 answers for %d keys, and %d are missing", its, n)
	}

	// The server that had the key is now the second one, and it still has it.
	v3 := full(NewCopyRing(100, 2), keys)
	v3.Join(Node{Name: "cache.06"})
	if n := v3.Missing(keys); n != 0 {
		t.Errorf("v3: %d keys are missing", n)
	}
}

func TestServersWithoutKeysCount(t *testing.T) {
	r := with(NewVNodeRing(100), five...)
	load := Load(r, five, []string{"a"})
	if len(load) != 5 {
		t.Fatalf("five servers, but the load has %d: %v", len(load), load)
	}
	// One server has 1 key, four have 0. The average is 0.2, the deviation 0.4.
	if got := Spread(load); got < 1.99 || got > 2.01 {
		t.Errorf("Spread = %.2f, want 2", got)
	}
	if got := Spread(Load(r, five, nil)); got != 0 {
		t.Errorf("without keys the spread is %v, want 0", got)
	}
}
