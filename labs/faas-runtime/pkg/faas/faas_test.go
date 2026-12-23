package faas

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"
)

// Most tests use rooms with exact times, and a clock that they turn themselves
// (testing/synctest). process_test.go does the same with real processes.
const (
	initTime  = 800 * time.Millisecond
	photoTime = 100 * time.Millisecond // to begin with a photo
	callTime  = 50 * time.Millisecond
)

// clockRooms opens rooms inside the test. They run the real Init, Handle and
// photo code, and only the time is made up.
type clockRooms struct {
	t      *testing.T
	opened atomic.Int32 // several calls can open a room at the same moment
}

type clockRoom struct {
	rooms    *clockRooms
	f        Function
	state    *State
	busy     bool
	finished bool // closed, or a call went wrong in it
}

func (b *clockRooms) Photo(f Function) ([]byte, error) {
	time.Sleep(initTime)
	var photo bytes.Buffer
	err := takePhoto(f, &photo)
	return photo.Bytes(), err
}

func (b *clockRooms) Open(f Function, version int, photo []byte) (Room, error) {
	b.opened.Add(1)
	room := &clockRoom{rooms: b, f: f}
	var err error
	switch version {
	case 2:
		time.Sleep(photoTime)
		room.state, err = fromPhoto(bytes.NewReader(photo))
	case 3:
		time.Sleep(photoTime)
		room.state, err = fromPhotoFresh(f, bytes.NewReader(photo))
	default:
		time.Sleep(initTime)
		room.state = f.Init()
	}
	return room, err
}

func (r *clockRoom) Do(ctx context.Context, input string) (string, error) {
	if r.busy || r.finished {
		r.rooms.t.Errorf("call %q goes to a room that is busy (%v) or finished (%v)", input, r.busy, r.finished)
	}
	switch input {
	case "hang":
		r.busy, r.finished = true, true
		<-ctx.Done()
		return "", ErrTimeout
	case "crash":
		r.finished = true
		return "", ErrCrashed
	}
	r.busy = true
	time.Sleep(callTime)
	r.busy = false
	return r.f.Handle(r.state, input), nil
}

func (r *clockRoom) Close() { r.finished = true }

type lab struct {
	*testing.T
	*Runtime
	rooms   *clockRooms
	mu      sync.Mutex
	slowest time.Duration
	answers []string
	errors  []error
}

func begin(t *testing.T, version int) *lab {
	rooms := &clockRooms{t: t}
	r, err := NewRuntime(version, Primes(1000), rooms, 5*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	return &lab{T: t, Runtime: r, rooms: rooms}
}

// call sends calls at the same moment, and waits for all of them.
func (l *lab) call(inputs ...string) {
	var all sync.WaitGroup
	for _, input := range inputs {
		all.Go(func() {
			begin := time.Now()
			answer, err := l.Invoke(context.Background(), input)
			l.mu.Lock()
			defer l.mu.Unlock()
			l.slowest = max(l.slowest, time.Since(begin))
			l.answers = append(l.answers, answer)
			l.errors = append(l.errors, err)
		})
	}
	all.Wait()
}

func times(n int, input string) []string {
	return strings.Split(strings.Repeat(input+" ", n-1)+input, " ")
}

func each(t *testing.T, versions []int, f func(t *testing.T, version int)) {
	for _, v := range versions {
		t.Run(fmt.Sprint("v", v), func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				t.Cleanup(func() { time.Sleep(time.Hour) }) // the clock stops when the test ends
				f(t, v)
			})
		})
	}
}

var all = []int{0, 1, 2, 3}

// TestTheTable does the same things to all four versions, and writes down what
// happened. See it with: go test -v -run TestTheTable ./pkg/faas
func TestTheTable(t *testing.T) {
	for _, event := range []struct {
		name string
		do   func(l *lab)
		want [4]string // for v0 to v3
	}{
		{"ten calls, one after the other", func(l *lab) {
			for range 10 {
				l.call("7")
			}
		}, [4]string{
			"10 init, 0 photo, 0 warm, slowest 850ms, 0 wrong, 0 same ticket",
			"1 init, 0 photo, 9 warm, slowest 850ms, 0 wrong, 0 same ticket",
			"0 init, 1 photo, 9 warm, slowest 150ms, 0 wrong, 0 same ticket",
			"0 init, 1 photo, 9 warm, slowest 150ms, 0 wrong, 0 same ticket",
		}},
		{"three rooms are open, ten calls at once", func(l *lab) {
			l.call(times(3, "7")...)
			l.slowest = 0
			l.call(times(10, "7")...)
		}, [4]string{
			"13 init, 0 photo, 0 warm, slowest 850ms, 0 wrong, 0 same ticket",
			"10 init, 0 photo, 3 warm, slowest 850ms, 0 wrong, 0 same ticket",
			"0 init, 10 photo, 3 warm, slowest 150ms, 0 wrong, 11 same ticket",
			"0 init, 10 photo, 3 warm, slowest 150ms, 0 wrong, 0 same ticket",
		}},
		{"a call after a quiet hour", func(l *lab) {
			l.call("7")
			time.Sleep(time.Hour)
			l.slowest = 0
			l.call("7")
		}, [4]string{
			"2 init, 0 photo, 0 warm, slowest 850ms, 0 wrong, 0 same ticket",
			"2 init, 0 photo, 0 warm, slowest 850ms, 0 wrong, 0 same ticket",
			"0 init, 2 photo, 0 warm, slowest 150ms, 0 wrong, 1 same ticket",
			"0 init, 2 photo, 0 warm, slowest 150ms, 0 wrong, 0 same ticket",
		}},
		{"one call hangs, then five more", func(l *lab) {
			l.call("7", "hang")
			l.slowest = 0
			for range 5 {
				l.call("7")
			}
		}, [4]string{
			"7 init, 0 photo, 0 warm, slowest 850ms, 1 wrong, 0 same ticket",
			"2 init, 0 photo, 5 warm, slowest 50ms, 1 wrong, 0 same ticket",
			"0 init, 2 photo, 5 warm, slowest 50ms, 1 wrong, 0 same ticket",
			"0 init, 2 photo, 5 warm, slowest 50ms, 1 wrong, 0 same ticket",
		}},
		{"one call crashes, then five more", func(l *lab) {
			l.call("crash")
			l.slowest = 0
			for range 5 {
				l.call("7")
			}
		}, [4]string{
			"6 init, 0 photo, 0 warm, slowest 850ms, 1 wrong, 0 same ticket",
			"2 init, 0 photo, 4 warm, slowest 850ms, 1 wrong, 0 same ticket",
			"0 init, 2 photo, 4 warm, slowest 150ms, 1 wrong, 0 same ticket",
			"0 init, 2 photo, 4 warm, slowest 150ms, 1 wrong, 0 same ticket",
		}},
	} {
		row := fmt.Sprintf("%-42s", event.name)
		for version := range 4 {
			var got string
			synctest.Test(t, func(t *testing.T) {
				t.Cleanup(func() { time.Sleep(time.Hour) })
				l := begin(t, version)
				event.do(l)
				s, wrong, twice := l.Stats(), 0, len(l.answers)
				different := map[string]bool{}
				for i, answer := range l.answers {
					if l.errors[i] != nil {
						wrong++
						twice--
						continue
					}
					different[answer] = true
				}
				twice -= len(different)
				got = fmt.Sprintf("%d init, %d photo, %d warm, slowest %v, %d wrong, %d same ticket", s.Cold, s.Restored, s.Warm, l.slowest, wrong, twice)
			})
			if got != event.want[version] {
				t.Errorf("%s, v%d: %s, want %s", event.name, version, got, event.want[version])
			}
			row += fmt.Sprintf("\n    v%d: %s", version, got)
		}
		t.Log(row)
	}
}

// The old pool did not take a room out of the list. After three calls in a row
// it had the same room three times, and gave it to two callers at once. Here
// clockRoom complains when that happens.
func TestARoomHasOneCallAtATime(t *testing.T) {
	each(t, []int{1, 2, 3}, func(t *testing.T, version int) {
		l := begin(t, version)
		for range 3 {
			l.call("7")
		}
		if l.Free() != 1 || l.rooms.opened.Load() != 1 {
			t.Fatalf("%d free and %d opened, want the same one room three times", l.Free(), l.rooms.opened.Load())
		}
		l.call(times(3, "7")...)
		if l.Free() != 3 || l.rooms.opened.Load() != 3 {
			t.Errorf("%d free and %d opened, want 3", l.Free(), l.rooms.opened.Load())
		}
		l.call(times(3, "7")...)
		if l.rooms.opened.Load() != 3 {
			t.Errorf("three free rooms for three calls, but %d were opened", l.rooms.opened.Load())
		}
	})
}

func TestThreeRoomsAndTenCalls(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		t.Cleanup(func() { time.Sleep(time.Hour) })
		l := begin(t, 1)
		l.call(times(3, "7")...)
		before := l.Stats()
		l.call(times(10, "7")...)
		after := l.Stats()
		if warm, cold := after.Warm-before.Warm, after.Cold-before.Cold; warm != 3 || cold != 7 {
			t.Errorf("%d warm and %d cold, want 3 and 7", warm, cold)
		}
	})
}

func TestARoomWithoutWorkIsClosed(t *testing.T) {
	each(t, []int{1, 2, 3}, func(t *testing.T, version int) {
		l := begin(t, version)
		l.call(times(3, "7")...)
		time.Sleep(4 * time.Minute)
		l.call("7") // keeps one of them open
		time.Sleep(90 * time.Second)
		if l.Free() != 1 {
			t.Errorf("%d rooms are open, want only the one that was used", l.Free())
		}
		time.Sleep(4 * time.Minute)
		if l.Free() != 0 {
			t.Errorf("%d rooms are open after a long break", l.Free())
		}
	})
}

// A room where something went wrong is never used again. The old runtime put it
// back while the call before was still running in it.
func TestAfterAMistakeTheRoomIsClosed(t *testing.T) {
	each(t, all, func(t *testing.T, version int) {
		l := begin(t, version)
		l.call("hang")
		l.call("crash")
		if !errors.Is(l.errors[0], ErrTimeout) || !errors.Is(l.errors[1], ErrCrashed) {
			t.Errorf("got %v", l.errors)
		}
		if l.Free() != 0 {
			t.Errorf("%d rooms are open", l.Free())
		}
		l.call("7")
		if l.errors[2] != nil {
			t.Errorf("the next call: %v", l.errors[2])
		}
		if s := l.Stats(); s.Timeouts != 1 || s.Crashes != 1 || s.Calls != 3 {
			t.Errorf("the counters say %+v", s)
		}
	})
}

// The old Invoke gave every function an empty input.
func TestTheFunctionGetsItsInput(t *testing.T) {
	each(t, all, func(t *testing.T, version int) {
		l := begin(t, version)
		for i, c := range []struct{ input, want string }{
			{"7", "7 is a prime"}, {"9", "9 is not a prime"}, {"997", "997 is a prime"}, {"1", "1 is not a prime"},
			{"1001", "give me a number"}, {"x", "give me a number"}, {"-1", "give me a number"},
		} {
			l.call(c.input)
			if !strings.HasPrefix(l.answers[i], c.want) {
				t.Errorf("%s: %q, want %q", c.input, l.answers[i], c.want)
			}
		}
	})
}

func TestThereIsNoVersion4(t *testing.T) {
	if _, err := NewRuntime(4, Primes(10), nil, 0); err == nil {
		t.Error("NewRuntime says nothing")
	}
}
