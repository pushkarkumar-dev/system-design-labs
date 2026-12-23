package ratelimit

// The page of this lab shows the four limiters, written once more in JavaScript.
// It has written down who came when, and what its doors said. Here the real ones
// are asked the same, so the page can not drift away from the code.

import (
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
)

func TestEachDoesWhatThePageShows(t *testing.T) {
	text, err := os.ReadFile("testdata/page_cases.txt")
	if err != nil {
		t.Fatal(err)
	}
	if n := strings.Count(string(text), "\n"); n < 1000 {
		t.Errorf("only %d lines: is the file still what it should be?", n)
	}
	for _, one := range strings.Split(strings.TrimSpace(string(text)), "\n\n") {
		if name, lines, _ := strings.Cut(one, "\n"); strings.HasPrefix(name, "case ") {
			t.Run(name[5:], func(t *testing.T) { askTheSame(t, strings.Split(lines, "\n")) })
		}
	}
}

func askTheSame(t *testing.T, lines []string) {
	var version, n int
	if _, err := fmt.Sscanf(lines[0], "version %d doors %d", &version, &n); err != nil {
		t.Fatal(err)
	}
	m := redisWithClock(t)
	doors := openDoors(t, version, n, m)
	for _, line := range lines[1:] {
		switch line {
		case "restart":
			doors = openDoors(t, version, n, m)
			continue
		case "dark":
			m.Close()
			continue
		}
		var ms, door, number int64
		var said string
		if _, err := fmt.Sscanf(line, "%d %d %s %d", &ms, &door, &said, &number); err != nil {
			t.Fatalf("%q: %v", line, err)
		}
		now := start.Add(time.Duration(ms) * time.Millisecond)
		if version == 3 {
			m.SetTime(now)
		}
		a, got := doors[door].Allow("bot", now), ""
		switch {
		case a.Allowed && a.Err != nil:
			got = "silent 0"
		case a.Allowed:
			got = fmt.Sprint("in ", a.Remaining)
		default:
			got = fmt.Sprint("no ", a.RetryAfter.Milliseconds())
		}
		if want := fmt.Sprint(said, " ", number); got != want {
			t.Fatalf("at %d ms the page says %q, and the code says %q", ms, want, got)
		}
	}
}

// openDoors gives n servers that nobody has asked anything yet. They let ten in.
func openDoors(t *testing.T, version, n int, m *miniredis.Miniredis) []Limiter {
	all := make([]Limiter, n)
	for i := range all {
		switch version {
		case 0:
			all[i] = NewFixedWindow(10)
		case 1:
			all[i] = NewTokenBucket(10, 10)
		case 2:
			all[i] = NewSlidingWindow(10)
		default:
			s := NewSharedWindow(m.Addr(), 10, time.Minute, true)
			t.Cleanup(func() { s.Close() })
			all[i] = s
		}
	}
	return all
}
