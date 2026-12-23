// Package stream adds up events by the minute, while they are still coming in.
// It is a small Flink.
//
// The hard part is that an event has two times: when it happened, and when it
// arrived. A phone without a network sends its events later, all at once.
//
// It exists in four versions, one file each. Each one solves the problem that
// the one before still has:
//
//	v0  the minute in which an event arrives
//	v1  the minute in which it happened
//	v2  a watermark: wait a little for slow events
//	v3  a checkpoint: a crash changes nothing
//
// One processor is used by one goroutine, just as one partition of a log is
// read by one reader.
package stream

import (
	"cmp"
	"slices"
	"time"
)

// Event is something that happened, for example a sale.
type Event struct {
	Time  time.Time `json:"time"` // when it happened, not when it arrived
	Key   string    `json:"key"`  // every key has its own sums
	Value int64     `json:"value"`
}

// Result is the sum of one key in one window. The window begins at Start, and
// End is the first moment that does not belong to it.
type Result struct {
	Start time.Time `json:"start"`
	End   time.Time `json:"end"`
	Key   string    `json:"key"`
	Count int       `json:"count"`
	Sum   int64     `json:"sum"`
}

// sums holds the windows that are still open.
type sums struct {
	open    map[slot]*Result
	nextEnd time.Time // when the first of them ends
}

type slot struct {
	start int64 // a time.Time is not safe as the key of a map
	key   string
}

// add counts an event in the window that begins at start.
func (s *sums) add(start time.Time, size time.Duration, e Event) {
	r := s.open[slot{start.UnixNano(), e.Key}]
	if r == nil {
		r = &Result{Start: start, End: start.Add(size), Key: e.Key}
		s.put(r)
	}
	r.Count++
	r.Sum += e.Value
}

func (s *sums) put(r *Result) {
	if len(s.open) == 0 {
		s.open = map[slot]*Result{}
		s.nextEnd = r.End
	}
	s.open[slot{r.Start.UnixNano(), r.Key}] = r
	if r.End.Before(s.nextEnd) {
		s.nextEnd = r.End
	}
}

// endedBy takes out all windows that end at this time or before.
func (s *sums) endedBy(now time.Time) []Result {
	if len(s.open) == 0 || now.Before(s.nextEnd) {
		return nil
	}
	all := s.open
	s.open = nil
	var ended []Result
	for _, r := range all {
		if r.End.After(now) {
			s.put(r)
		} else {
			ended = append(ended, *r)
		}
	}
	return sorted(ended)
}

func (s *sums) list() []Result {
	var all []Result
	for _, r := range s.open {
		all = append(all, *r)
	}
	return sorted(all)
}

// sorted puts the oldest window first, and the keys of one window in order.
func sorted(results []Result) []Result {
	slices.SortFunc(results, func(a, b Result) int {
		return cmp.Or(a.Start.Compare(b.Start), cmp.Compare(a.Key, b.Key))
	})
	return results
}
