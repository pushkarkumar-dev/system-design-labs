package ratelimit

// What can go wrong only when the count is somewhere else.

import (
	"net"
	"testing"
	"time"
)

func TestV3AServerWithAWrongClockChangesNothing(t *testing.T) {
	m := redisWithClock(t)
	right, wrong := shared(t, m, limit), shared(t, m, limit)
	in := 0
	for range 150 {
		if right.Allow("ana", at(0)).Allowed {
			in++
		}
		if wrong.Allow("ana", at(90)).Allowed {
			in++
		}
	}
	if in != 100 {
		t.Errorf("two servers whose clocks are 90 s apart let %d through, want 100", in)
	}
}

func TestV3WithoutRedisSomebodyHasToDecide(t *testing.T) {
	m := redisWithClock(t)
	open := NewSharedWindow(m.Addr(), limit, time.Second, true)
	closed := NewSharedWindow(m.Addr(), limit, time.Second, false)
	defer open.Close()
	defer closed.Close()
	m.Close()
	if a := open.Allow("ana", at(0)); !a.Allowed || a.Err == nil {
		t.Errorf("fail open: want a yes that says that nobody counted, got %+v", a)
	}
	if a := closed.Allow("ana", at(0)); a.Allowed || a.Err == nil {
		t.Errorf("fail closed: want a no that says why, got %+v", a)
	}
	if got := send(open, 150, at(0)); got != 150 {
		t.Errorf("fail open let %d of 150 through", got)
	}
}

// A Redis that is gone says so at once. One that hangs says nothing.
func TestV3DoesNotWaitForARedisThatHangs(t *testing.T) {
	silent, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer silent.Close()
	l := NewSharedWindow(silent.Addr().String(), limit, 50*time.Millisecond, true)
	defer l.Close()

	before := time.Now()
	a := l.Allow("ana", at(0))
	if took := time.Since(before); took > 2*time.Second {
		t.Errorf("patience for 50 ms, and the request had to wait %v", took)
	}
	if !a.Allowed || a.Err == nil {
		t.Errorf("want a yes that says that nobody counted, got %+v", a)
	}
}

func TestV3ACallerWhoStaysAwayIsForgotten(t *testing.T) {
	m := redisWithClock(t)
	l := shared(t, m, limit)
	l.Allow("ana", at(0))
	if len(m.Keys()) != 1 {
		t.Fatalf("want one window in Redis, got %v", m.Keys())
	}
	m.FastForward(61 * time.Second)
	if len(m.Keys()) != 0 {
		t.Errorf("nobody asked for 61 seconds, and Redis still has %v", m.Keys())
	}
}
