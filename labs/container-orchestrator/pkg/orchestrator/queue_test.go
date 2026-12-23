package orchestrator

import (
	"fmt"
	"slices"
	"sync"
	"testing"
	"testing/synctest"
	"time"
)

func TestANameWaitsOnlyOnce(t *testing.T) {
	q := NewQueue()
	for range 1000 {
		q.Add("shop")
	}
	q.Add("cart", "shop")
	if q.Len() != 2 {
		t.Fatalf("%d names wait, want 2", q.Len())
	}
	first, _ := q.Take()
	second, _ := q.Take()
	if first != "shop" || second != "cart" {
		t.Errorf("got %s and %s, want shop first", first, second)
	}
}

// Two workers on the same deployment would both see one pod missing, and both
// would start one. The old queue allowed that.
func TestANameThatIsBusyWaitsUntilItIsDone(t *testing.T) {
	q := NewQueue()
	q.Add("shop")
	q.Take()
	q.Add("shop") // changed again while a worker looks at it
	if q.Len() != 0 {
		t.Fatal("a second worker could take shop now")
	}
	q.Done("shop")
	if q.Len() != 1 {
		t.Error("shop changed during the look, and the change is lost")
	}
}

func TestAFastLineOfChangesNeedsFewLooks(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		q := NewQueue()
		looks := 0
		go func() {
			for {
				name, ok := q.Take()
				if !ok {
					return
				}
				looks++
				time.Sleep(time.Second) // a look takes a second
				q.Done(name)
			}
		}()
		for range 100 {
			q.Add("shop")
			time.Sleep(20 * time.Millisecond) // 100 changes in two seconds
		}
		time.Sleep(time.Minute)
		q.Close()
		if looks != 3 {
			t.Errorf("%d looks for 100 changes in 2 seconds, want 3: at 0 s, 1 s and 2 s", looks)
		}
	})
}

// Many workers and many names, for the race detector.
func TestNoTwoWorkersHaveTheSameName(t *testing.T) {
	q := NewQueue()
	var mu sync.Mutex
	var busy []string
	var workers, adders sync.WaitGroup
	for range 8 {
		workers.Go(func() {
			for {
				name, ok := q.Take()
				if !ok {
					return
				}
				mu.Lock()
				if slices.Contains(busy, name) {
					t.Errorf("two workers have %s", name)
				}
				busy = append(busy, name)
				mu.Unlock()

				mu.Lock()
				busy = slices.DeleteFunc(busy, func(s string) bool { return s == name })
				mu.Unlock()
				q.Done(name)
			}
		})
	}
	for i := range 4 {
		adders.Go(func() {
			for j := range 500 {
				q.Add(fmt.Sprint("app-", (i+j)%5))
			}
		})
	}
	adders.Wait()
	q.Close()
	workers.Wait()
}
