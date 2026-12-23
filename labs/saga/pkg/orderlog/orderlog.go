// Package orderlog writes down what happens to each order, one line for each
// event. After a crash, the lines on the disk are all that the coordinator knows.
package orderlog

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"sync"

	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/shops"
)

// ErrOtherOrder means that two orders have the same number.
var ErrOtherOrder = errors.New("there is another order with this number")

// Event is one line of the log.
type Event struct {
	Order   string      `json:"order"`
	What    string      `json:"what"` // begin, done, failed, undone, stuck, end
	Price   int         `json:"price,omitempty"`
	Step    string      `json:"step,omitempty"`
	Receipt string      `json:"receipt,omitempty"`
	Why     string      `json:"why,omitempty"`
	State   shops.State `json:"state,omitempty"`
}

// Past is what the log knows about one order. It grows with every new line.
type Past struct {
	Order  shops.Order
	Done   map[string]string // step: its receipt
	Failed string            // the step that has failed
	Undone map[string]bool   // step: undone
	State  shops.State
	events []Event
}

// Log writes each event to the disk first. Then it puts it into the Past of the
// order. After a restart, the same lines make the same Past again.
type Log struct {
	mu   sync.Mutex
	disk Disk
	past map[string]*Past
	ids  []string // in the order in which they came
}

// Open reads what is on the disk already.
func Open(disk Disk) (*Log, error) {
	l := &Log{disk: disk, past: map[string]*Past{}}
	lines, err := disk.Lines()
	if err != nil {
		return nil, err
	}
	for i, line := range lines {
		var e Event
		if err := json.Unmarshal(line, &e); err != nil {
			return nil, fmt.Errorf("line %d of the log is damaged: %w", i+1, err)
		}
		l.apply(e)
	}
	return l, nil
}

func (l *Log) write(e Event) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	line, err := json.Marshal(e)
	if err != nil {
		return err
	}
	if err := l.disk.Append(line); err != nil {
		return err
	}
	l.apply(e)
	return nil
}

func (l *Log) apply(e Event) {
	p := l.past[e.Order]
	if p == nil {
		p = &Past{
			Order: shops.Order{ID: e.Order, Price: e.Price},
			Done:  map[string]string{}, Undone: map[string]bool{},
		}
		l.past[e.Order] = p
		l.ids = append(l.ids, e.Order)
	}
	p.events = append(p.events, e)
	p.State = shops.Open
	switch e.What {
	case "done":
		p.Done[e.Step] = e.Receipt
	case "failed":
		p.Failed = e.Step
	case "undone":
		p.Undone[e.Step] = true
	case "end":
		p.State = e.State
	}
}

// Begin gives back what has happened to this order before. A new order gets its
// first line.
func (l *Log) Begin(order shops.Order) (*Past, error) {
	if p := l.find(order.ID); p != nil {
		if p.Order != order {
			return nil, fmt.Errorf("%w: %+v", ErrOtherOrder, p.Order)
		}
		return p, nil
	}
	if err := l.write(Event{Order: order.ID, What: "begin", Price: order.Price}); err != nil {
		return nil, err
	}
	return l.find(order.ID), nil
}

func (l *Log) find(id string) *Past {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.past[id]
}

// Done writes down what a shop has answered: it is done, or it has failed.
func (l *Log) Done(order shops.Order, step shops.Step, receipt string, err error) error {
	if err != nil {
		return l.write(Event{Order: order.ID, What: "failed", Step: step.Name(), Why: err.Error()})
	}
	return l.write(Event{Order: order.ID, What: "done", Step: step.Name(), Receipt: receipt})
}

// Undone does the same for an undo.
func (l *Log) Undone(order shops.Order, step shops.Step, err error) error {
	if err != nil {
		return l.write(Event{Order: order.ID, What: "stuck", Step: step.Name(), Why: err.Error()})
	}
	return l.write(Event{Order: order.ID, What: "undone", Step: step.Name()})
}

// End is the last line of an order. Only an order that needs a person can go on
// after it.
func (l *Log) End(order shops.Order, state shops.State) (shops.State, error) {
	return state, l.write(Event{Order: order.ID, What: "end", State: state})
}

// Finished says that there is nothing left to do.
func (p *Past) Finished() bool { return p.State == shops.Done || p.State == shops.Undone }

// Unfinished are the orders that still have something to do.
func (l *Log) Unfinished() []shops.Order {
	l.mu.Lock()
	defer l.mu.Unlock()
	var open []shops.Order
	for _, id := range l.ids {
		if !l.past[id].Finished() {
			open = append(open, l.past[id].Order)
		}
	}
	return open
}

// Look is for everybody who only wants to read. An order that is not there has
// no state.
func (l *Log) Look(id string) (shops.State, []Event) {
	l.mu.Lock()
	defer l.mu.Unlock()
	p := l.past[id]
	if p == nil {
		return "", nil
	}
	return p.State, slices.Clone(p.events)
}
