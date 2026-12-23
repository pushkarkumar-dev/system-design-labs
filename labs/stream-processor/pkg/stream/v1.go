package stream

import "time"

// EventWindows is v1: an event counts in the minute in which it happened. The
// same events give the same sums, today and tomorrow.
//
// The clock on the wall is no help now: nobody can say from it whether all
// events of a minute are here. So the first event of the next minute closes
// the one before.
//
// What is left open: that is too early. An event that is only two seconds slow
// finds its window closed.
type EventWindows struct {
	size  time.Duration
	start time.Time // of the newest window
	sums  sums
}

func NewEventWindows(size time.Duration) *EventWindows {
	return &EventWindows{size: size}
}

// Add returns the windows that have ended. If late is true, the window of this
// event was closed, and it is not counted.
func (w *EventWindows) Add(e Event) (ended []Result, late bool) {
	start := e.Time.Truncate(w.size)
	if start.Before(w.start) {
		return nil, true
	}
	w.start = start
	ended = w.sums.endedBy(start)
	w.sums.add(start, w.size, e)
	return ended, false
}
