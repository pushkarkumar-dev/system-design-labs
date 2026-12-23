package stream

import "time"

// Processor is v3: v2, and a crash changes nothing. It reads events from a log,
// batch by batch, and writes the results to a table.
//
// It keeps nothing in memory from one step to the next. Everything it knows is
// in the checkpoint: which event comes next, the windows that are still open,
// and the results of the last batch. The checkpoint is one file, and it is
// replaced in one move. So all of this is saved, or nothing of it.
//
// A crash can still come between writing the results and saving the next
// checkpoint. Then the same batch is written a second time. The table knows the
// number of its last batch and ignores it.
//
// What is left open: this works because the log can be read again and the table
// remembers a number. A mail that was sent can't be sent "not again".
type Processor struct {
	settings Settings
	source   Source
	store    Store
	sink     Sink
	batch    int // events for one step
}

// Checkpoint is all that a processor knows.
type Checkpoint struct {
	Next   int64     `json:"next"`   // the event that comes next
	Newest time.Time `json:"newest"` // for the watermark
	Open   []Result  `json:"open"`   // windows that wait for more events
	Output Output    `json:"output"` // of the last batch
}

// Output is what one batch has found.
type Output struct {
	Batch int64    `json:"batch"` // 1, 2, 3 …
	Ended []Result `json:"ended"` // windows that are complete
	Late  []Event  `json:"late"`  // events that came too late
}

// Source is a log: events have numbers and can be read again.
type Source interface {
	Read(from int64, max int) ([]Event, error)
}

// Store keeps the last checkpoint. Save replaces it completely, or not at all.
type Store interface {
	Load() (Checkpoint, error)
	Save(Checkpoint) error
}

// Sink is where the results go. It has to ignore a batch that it has already.
type Sink interface {
	Write(Output) error
}

func NewProcessor(s Settings, source Source, store Store, sink Sink, batch int) *Processor {
	return &Processor{s, source, store, sink, batch}
}

// Step writes the results of the last batch, and then works on the next one.
// After a crash it does the same as always. More is false when there was no
// event to read.
func (p *Processor) Step() (more bool, err error) {
	last, err := p.store.Load()
	if err != nil {
		return false, err
	}
	err = p.sink.Write(last.Output)
	if err != nil {
		return false, err
	}
	events, err := p.source.Read(last.Next, p.batch)
	if err != nil || len(events) == 0 {
		return false, err
	}
	next := p.work(last, events)
	return true, p.store.Save(next)
}

// work goes from one checkpoint to the next.
func (p *Processor) work(last Checkpoint, events []Event) Checkpoint {
	w := NewWindows(p.settings)
	w.newest = last.Newest
	for _, r := range last.Open {
		w.sums.put(&r)
	}
	out := Output{Batch: last.Output.Batch + 1}
	for _, e := range events {
		ended, late := w.Add(e)
		out.Ended = append(out.Ended, ended...)
		if late {
			out.Late = append(out.Late, e)
		}
	}
	return Checkpoint{
		Next:   last.Next + int64(len(events)),
		Newest: w.newest,
		Open:   w.sums.list(),
		Output: out,
	}
}
