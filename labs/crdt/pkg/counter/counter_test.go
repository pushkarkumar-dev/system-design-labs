package counter

import (
	"fmt"
	"math/rand/v2"
	"sync"
	"testing"
)

func TestTwoPhonesCountApartAndMeet(t *testing.T) {
	ana, ben := New(), New()
	ana.Add("ana", 3)
	ben.Add("ben", 2)
	ana.Merge(ben)
	ben.Merge(ana)
	if ana.Total() != 5 || ben.Total() != 5 {
		t.Errorf("Ana has %d and Ben has %d, want 5", ana.Total(), ben.Total())
	}
}

// Adding up the two numbers instead of taking the larger one would count this
// sync three times.
func TestTheSameSyncThreeTimes(t *testing.T) {
	ana, ben := New(), New()
	ana.Add("ana", 3)
	for range 3 {
		ben.Merge(ana)
	}
	if ben.Total() != 3 {
		t.Errorf("Ben has %d, want 3", ben.Total())
	}
}

func TestAnOldCopyCannotTurnTheCounterBack(t *testing.T) {
	ana, ben := New(), New()
	ana.Add("ana", 1)
	old := ana.Copy()
	ana.Add("ana", 1)
	ben.Merge(ana)
	ben.Merge(old)
	if ben.Total() != 2 {
		t.Errorf("Ben has %d, want 2", ben.Total())
	}
}

func TestTheOrderDoesNotMatter(t *testing.T) {
	copies := make([]*Counter, 10)
	for i := range copies {
		copies[i] = New()
		copies[i].Add(fmt.Sprint("phone ", i), i)
	}
	for seed := uint64(0); seed < 50; seed++ {
		all := New()
		for _, i := range rand.New(rand.NewPCG(seed, 1)).Perm(len(copies)) {
			all.Merge(copies[i])
		}
		if all.Total() != 45 {
			t.Fatalf("seed %d gives %d, want 45", seed, all.Total())
		}
	}
}

// Every phone has a copy of its own, so ten of them count at the same time
// without a lock.
func TestTenPhonesAtTheSameTime(t *testing.T) {
	phones := make([]*Counter, 10)
	var done sync.WaitGroup
	for i := range phones {
		phones[i] = New()
		done.Add(1)
		go func() {
			defer done.Done()
			for range 100 {
				phones[i].Add(fmt.Sprint("phone ", i), 1)
			}
		}()
	}
	done.Wait()
	all := New()
	for _, phone := range phones {
		all.Merge(phone)
	}
	if all.Total() != 1000 {
		t.Errorf("the total is %d, want 1000", all.Total())
	}
}

func TestCountingDown(t *testing.T) {
	c := New()
	c.Add("ana", -1)
	if c.Total() != 0 {
		t.Errorf("a counter that only goes up went to %d", c.Total())
	}

	ana, ben := NewUpDown(), NewUpDown()
	ana.Add("ana", 2)
	ben.Add("ben", -5)
	for range 2 {
		ana.Merge(ben)
		ben.Merge(ana)
	}
	if ana.Total() != -3 || ben.Total() != -3 {
		t.Errorf("Ana has %d and Ben has %d, want -3", ana.Total(), ben.Total())
	}
}

// A hundred phones know each other's numbers. Then some of them count on. How
// many numbers does the next sync send?
func TestTheSmallMessage(t *testing.T) {
	for busy, want := range map[int]int{0: 0, 1: 1, 10: 10, 100: 100} {
		all := New()
		for i := range 100 {
			all.Add(fmt.Sprint("phone ", i), 1)
		}
		known := all.Copy()
		for i := range busy {
			all.Add(fmt.Sprint("phone ", i), 1)
		}

		news := all.Since(known)
		if news.Size() != want || all.Size() != 100 {
			t.Errorf("%d busy phones: the small message has %d numbers, want %d", busy, news.Size(), want)
		}
		// it is enough, and it may come twice
		known.Merge(news)
		known.Merge(news)
		if known.Total() != all.Total() {
			t.Errorf("%d busy phones: the other side has %d, want %d", busy, known.Total(), all.Total())
		}
	}
}
