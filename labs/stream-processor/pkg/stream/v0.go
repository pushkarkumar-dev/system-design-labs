package stream

import "time"

// ArrivalWindows is v0: an event counts in the minute in which it arrives. The
// processor looks at its own clock and at nothing else.
//
// What is left open: a slow event lands in the wrong minute. And if the same
// events are read again tomorrow, the sums are different.
type ArrivalWindows struct {
	size time.Duration
	sums sums
}

func NewArrivalWindows(size time.Duration) *ArrivalWindows {
	return &ArrivalWindows{size: size}
}

// Add takes an event and the time on the clock. It returns the windows that
// have ended.
func (w *ArrivalWindows) Add(e Event, now time.Time) []Result {
	ended := w.sums.endedBy(now)
	start := now.Truncate(w.size)
	w.sums.add(start, w.size, e)
	return ended
}

// Tick closes windows when no event comes.
func (w *ArrivalWindows) Tick(now time.Time) []Result {
	return w.sums.endedBy(now)
}
