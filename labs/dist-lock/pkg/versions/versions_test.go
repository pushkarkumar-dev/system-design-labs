package versions

import (
	"fmt"
	"testing"
	"time"
)

// Ana and Ben take money out of the same account with 100 in it. Something goes
// wrong, and this is how it ends in every version.
func TestTheSameAccidentWithEveryVersion(t *testing.T) {
	stories := []struct {
		name string
		play func(b Bank) string
		want map[string]string
	}{
		{
			"nothing goes wrong",
			func(b Bank) string {
				take(t, b, "ana", 10)
				if b.Acquire("ana") && b.Acquire("ben") {
					return "both have the lock"
				}
				b.Release("ana")
				take(t, b, "ben", 20)
				return result(b)
			},
			map[string]string{"v0": "70", "v1": "70", "v2": "70", "v3": "70"},
		},
		{
			"Ana crashes with the lock, and a minute later Ben comes",
			func(b Bank) string {
				b.Acquire("ana")
				b.Sleep(time.Minute)
				if !b.Acquire("ben") {
					return "Ben waits for ever"
				}
				return "Ben gets the lock"
			},
			map[string]string{"v0": "Ben waits for ever", "v1": "Ben gets the lock", "v2": "Ben gets the lock", "v3": "Ben gets the lock"},
		},
		{
			"Ana stands still for 6 seconds before she saves",
			func(b Bank) string {
				b.Acquire("ana")
				left := read(t, b, "ana") - 10
				b.Sleep(6 * time.Second)
				if !b.Acquire("ben") {
					return "Ben waits, " + save(b, "ana", left)
				}
				save(b, "ben", read(t, b, "ben")-20)
				b.Release("ben")
				return save(b, "ana", left)
			},
			map[string]string{
				"v0": "Ben waits, 90",
				"v1": "90", // the 20 of Ben are lost, and nobody noticed
				"v2": "80, ana was turned away",
				"v3": "80, ana was turned away",
			},
		},
		{
			"she asks if she still has the lock, and stands still after that",
			func(b Bank) string {
				b.Acquire("ana")
				left := read(t, b, "ana") - 10
				if !b.StillMine("ana") {
					t.Error("Ana has the lock and does not know it")
				}
				b.Sleep(6 * time.Second)
				if !b.Acquire("ben") {
					return "Ben waits, " + save(b, "ana", left)
				}
				save(b, "ben", read(t, b, "ben")-20)
				return save(b, "ana", left)
			},
			map[string]string{"v0": "Ben waits, 90", "v1": "90", "v2": "80, ana was turned away", "v3": "80, ana was turned away"},
		},
		{
			"she saves while Ben has read the balance and not saved yet",
			func(b Bank) string {
				b.Acquire("ana")
				left := read(t, b, "ana") - 10
				b.Sleep(6 * time.Second)
				if !b.Acquire("ben") {
					return "Ben waits, " + save(b, "ana", left)
				}
				bens := read(t, b, "ben") - 20
				ana := save(b, "ana", left)
				return ana + ", then " + save(b, "ben", bens)
			},
			// v1: Ana was told that it worked, and then Ben saves over it.
			// v2 and v3: nothing is saved yet, and she is turned away already
			map[string]string{
				"v0": "Ben waits, 90",
				"v1": "90, then 80",
				"v2": "100, ana was turned away, then 80",
				"v3": "100, ana was turned away, then 80",
			},
		},
		{
			"she needs 12 seconds and asks for more time every 3",
			func(b Bank) string {
				b.Acquire("ana")
				left := read(t, b, "ana") - 10
				for range 4 {
					b.Sleep(3 * time.Second)
					if b.Acquire("ben") || !b.Renew("ana") {
						return "Ana has lost the lock"
					}
				}
				return "Ben waits, " + save(b, "ana", left)
			},
			map[string]string{"v0": "Ben waits, 90", "v1": "Ben waits, 90", "v2": "Ben waits, 90", "v3": "Ben waits, 90"},
		},
		{
			"she comes too late to give the lock back",
			func(b Bank) string {
				b.Acquire("ana")
				b.Sleep(6 * time.Second)
				if !b.Acquire("ben") {
					return "Ben waits"
				}
				if b.Release("ana") || !b.StillMine("ben") {
					return "Ana gives away the lock of Ben"
				}
				return "Ben keeps the lock"
			},
			map[string]string{"v0": "Ben waits", "v1": "Ben keeps the lock", "v2": "Ben keeps the lock", "v3": "Ben keeps the lock"},
		},
		{
			"the lock server starts again while Ana has the lock",
			func(b Bank) string {
				for range 4 {
					take(t, b, "cem", 5)
				}
				b.Acquire("ana") // the balance is 80, and this is the fifth lock
				left := read(t, b, "ana") - 10
				b.Restart()
				if !b.Acquire("ben") {
					return "Ben waits, " + save(b, "ana", left)
				}
				balance, err := b.Read("ben")
				if err != nil {
					return "Ben has the lock and is turned away, " + save(b, "ana", left)
				}
				return save(b, "ben", balance-20) + ", then " + save(b, "ana", left)
			},
			map[string]string{
				"v0": "60, then 70", // both have the lock, and the 20 of Ben are lost
				"v1": "60, then 70",
				"v2": "Ben has the lock and is turned away, 70", // Ben has token 1, and 5 was there already
				"v3": "Ben waits, 70",
			},
		},
	}
	for _, story := range stories {
		for _, version := range All {
			b := version.Open()
			got := story.play(b)
			b.Close()
			if want := story.want[version.Name]; got != want {
				t.Errorf("%s, %s: got %q, want %q", story.name, version.Name, got, want)
			}
		}
	}
}

// Whatever happens to the lock, the database of v2 and v3 loses no money
// silently: what is missing on the account is what the workers were told.
func TestNoMoneyIsLostSilently(t *testing.T) {
	days := map[string]int{"v1": 300, "v2": 300, "v3": 20} // Redis takes longer
	lost := map[string]int{}
	for _, version := range All[1:] {
		for seed := range days[version.Name] {
			b := version.Open()
			lost[version.Name] += randomDay(b, seed)
			b.Close()
		}
	}
	if lost["v1"] == 0 {
		t.Error("v1 has lost nothing. Then this test shows nothing")
	}
	for _, name := range []string{"v2", "v3"} {
		if lost[name] != 0 {
			t.Errorf("%s loses %d", name, lost[name])
		}
	}
	t.Logf("v1 has lost %d in %d days", lost["v1"], days["v1"])
}

func take(t *testing.T, b Bank, worker string, amount int) {
	t.Helper()
	if !b.Acquire(worker) {
		t.Fatalf("%s does not get the lock", worker)
	}
	if err := b.Save(worker, read(t, b, worker)-amount); err != nil {
		t.Fatal(err)
	}
	if !b.Release(worker) {
		t.Fatalf("%s cannot give the lock back", worker)
	}
}

func read(t *testing.T, b Bank, worker string) int {
	t.Helper()
	balance, err := b.Read(worker)
	if err != nil {
		t.Fatal(err)
	}
	return balance
}

// save says what the balance is afterwards.
func save(b Bank, worker string, balance int) string {
	if err := b.Save(worker, balance); err != nil {
		return fmt.Sprintf("%d, %s was turned away", b.Balance(), worker)
	}
	return result(b)
}

func result(b Bank) string { return fmt.Sprint(b.Balance()) }
