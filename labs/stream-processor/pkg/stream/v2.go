package stream

import (
	"errors"
	"time"
)

// Windows is v2: it waits a little for slow events. The watermark says how far
// everything is here, probably: the newest event, minus a lag. A window closes
// when the watermark reaches its end.
//
// With a lag of 5 seconds, the window from 12:00 to 12:01 closes when the first
// event of 12:01:05 arrives. If none comes, it stays open for ever. A longer
// lag loses fewer events, and every result comes later.
//
// Windows may overlap: with a size of 5 minutes and a step of 1 minute, every
// event counts in 5 of them. These are hopping windows. With a step as long as
// the window, each event counts once.
//
// Flink can also keep a closed window for a while and correct its result. That
// is another setting, and this lab does not have it.
//
// What is left open: all sums are in memory. A crash in the middle of a minute
// takes them away.
type Windows struct {
	Settings
	newest time.Time // the latest event so far
	sums   sums
}

type Settings struct {
	Size time.Duration // length of a window
	Step time.Duration // from the start of one window to the next
	Lag  time.Duration // how long to wait for slow events
}

// Check finds settings that make no sense. With a step longer than the window,
// some events would belong to none.
func (s Settings) Check() error {
	if s.Step <= 0 || s.Step > s.Size || s.Lag < 0 {
		return errors.New("the step must be more than 0 and not longer than the window, and the lag 0 or more")
	}
	return nil
}

func NewWindows(s Settings) *Windows {
	return &Windows{Settings: s}
}

// Add returns the windows that have ended. If late is true, all windows of this
// event were closed, and it is not counted.
func (w *Windows) Add(e Event) (ended []Result, late bool) {
	late = true
	for _, start := range w.startsOf(e.Time) {
		if start.Add(w.Size).After(w.Watermark()) {
			w.sums.add(start, w.Size, e)
			late = false
		}
	}
	if e.Time.After(w.newest) {
		w.newest = e.Time
	}
	return w.sums.endedBy(w.Watermark()), late
}

// Watermark says: no event before this time is expected any more.
func (w *Windows) Watermark() time.Time {
	return w.newest.Add(-w.Lag)
}

// startsOf lists the windows that an event belongs to, the newest first.
func (w *Windows) startsOf(t time.Time) []time.Time {
	var starts []time.Time
	start := t.Truncate(w.Step)
	for start.Add(w.Size).After(t) {
		starts = append(starts, start)
		start = start.Add(-w.Step)
	}
	return starts
}
