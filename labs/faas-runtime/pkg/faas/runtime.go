package faas

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"time"
)

// Room is one place where the code of a function runs. It takes one call at a
// time.
type Room interface {
	// Do gives the room a call. After an error the room is of no use any more.
	Do(ctx context.Context, input string) (string, error)
	Close()
}

// Builder opens rooms. In process.go a room is a real process.
type Builder interface {
	// Open makes a new room for a version of the runtime. In versions 0 and 1,
	// Init runs in it. In 2 and 3 it begins with the photo.
	Open(f Function, version int, photo []byte) (Room, error)

	// Photo opens a room, takes the photo when Init is done, and closes it.
	Photo(f Function) ([]byte, error)
}

var (
	ErrTimeout = errors.New("faas: the call took too long")
	ErrCrashed = errors.New("faas: the function crashed")
)

// Runtime runs one function.
type Runtime struct {
	Function Function
	Builder  Builder
	Keep     time.Duration // how long a room waits for the next call

	version int
	photo   []byte

	mu    sync.Mutex
	free  []waiting // rooms without work. The one that was used last is at the end
	stats Stats
}

type waiting struct {
	Room
	since time.Time
}

// Stats counts what has happened.
type Stats struct {
	Calls    int
	Cold     int // new rooms where the caller had to wait for Init
	Restored int // new rooms that began with a photo
	Warm     int // calls that found a free room
	Timeouts int
	Crashes  int
	Bill     Bill
}

// NewRuntime makes everything ready for the first call. From version 2 on, the
// photo is taken here.
func NewRuntime(version int, f Function, b Builder, keep time.Duration) (*Runtime, error) {
	r := &Runtime{Function: f, Builder: b, Keep: keep, version: version}
	var err error
	switch version {
	case 0, 1:
	case 2, 3:
		r.photo, err = b.Photo(f)
	default:
		err = fmt.Errorf("faas: there is no version %d", version)
	}
	return r, err
}

// Invoke runs the function for one call.
func (r *Runtime) Invoke(ctx context.Context, input string) (string, error) {
	begin := time.Now()
	run := r.useRoomsAgain
	if r.version == 0 {
		run = r.newRoomEveryTime
	}
	output, err := run(ctx, input)
	r.count(func(s *Stats) {
		s.Calls++
		s.Bill.add(time.Since(begin), r.Function.MemoryMB) // also when it went wrong
		if errors.Is(err, ErrTimeout) {
			s.Timeouts++
		}
		if errors.Is(err, ErrCrashed) {
			s.Crashes++
		}
	})
	return output, err
}

// open makes a new room, and the caller waits for it.
func (r *Runtime) open() (Room, error) {
	r.count(func(s *Stats) {
		if r.version < 2 {
			s.Cold++
		} else {
			s.Restored++
		}
	})
	return r.Builder.Open(r.Function, r.version, r.photo)
}

// do gives a call to a room, but not for longer than the timeout.
func (r *Runtime) do(ctx context.Context, room Room, input string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, r.Function.Timeout)
	defer cancel()
	return room.Do(ctx, input)
}

func (r *Runtime) count(change func(*Stats)) {
	r.mu.Lock()
	defer r.mu.Unlock()
	change(&r.stats)
}

func (r *Runtime) Stats() Stats {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.stats
}

// Free is the number of open rooms without work.
func (r *Runtime) Free() int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return len(r.free)
}

// Close closes all rooms that have no work.
func (r *Runtime) Close() {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, room := range r.free {
		room.Close()
	}
	r.free = nil
}
