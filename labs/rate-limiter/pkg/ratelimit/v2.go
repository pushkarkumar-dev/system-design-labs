package ratelimit

import (
	"sync"
	"time"
)

// Sixty seconds need 61 counters: the current second is not over yet, and the
// oldest one has not left completely. With 60 counters, 100 requests at 0.9 s
// and 100 more at 60.0 s would all get a yes.
const counters = 61

// SlidingWindow is v2: one small counter for each second, and the sum of all
// of them is what somebody used in the last 60 seconds. There is no moment at
// which everything goes back to zero.
//
// What is wrong with it: the counters are in the memory of this server. Four
// servers allow four times the limit, and a restart forgets everything.
type SlidingWindow struct {
	limit   int
	mu      sync.Mutex
	windows map[string]*window
}

// window is a ring: a new second takes the place of the one 61 seconds ago.
type window struct {
	second [counters]int64 // which second a counter is for
	used   [counters]int
}

func NewSlidingWindow(limit int) *SlidingWindow {
	return &SlidingWindow{limit: limit, windows: map[string]*window{}}
}

func (s *SlidingWindow) Allow(key string, now time.Time) Answer {
	s.mu.Lock()
	defer s.mu.Unlock()

	w := s.windowOf(key)
	second := now.Unix()
	used, oldest := w.sum(second)
	if used >= s.limit {
		return no(leaves(oldest).Sub(now))
	}
	w.add(second)
	return yes(s.limit - used - 1)
}

// sum adds up the last 60 seconds, and finds the oldest one that counts.
func (w *window) sum(second int64) (used int, oldest int64) {
	oldest = second
	for i := range counters {
		if w.used[i] > 0 && second-w.second[i] < counters {
			used += w.used[i]
			oldest = min(oldest, w.second[i])
		}
	}
	return used, oldest
}

// add counts one request in its second.
func (w *window) add(second int64) {
	i := second % counters
	if w.second[i] != second {
		w.second[i] = second
		w.used[i] = 0
	}
	w.used[i]++
}

// leaves is the moment at which a second does not count any more.
func leaves(second int64) time.Time {
	return time.Unix(second+counters, 0)
}

func (s *SlidingWindow) windowOf(key string) *window {
	w, known := s.windows[key]
	if !known {
		w = &window{}
		s.windows[key] = w
	}
	return w
}
