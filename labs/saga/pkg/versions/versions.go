// Package versions puts every version of the coordinator into the same world:
// three shops, a disk, and a plug that somebody can pull at any moment.
package versions

import (
	"context"
	"math/rand/v2"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/orderlog"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/shops"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/v0"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/v1"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/v2"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/v3"
)

// All are the positions of the switch on the page.
var All = []string{"v0", "v1", "v2", "v3"}

// Crashed is what the customer sees when the plug is pulled: nothing.
const Crashed shops.State = "crashed"

// World is the coordinator and everything around it.
type World struct {
	*shops.Shops

	// Pull is the moment when the plug is pulled: "before card", "after card",
	// "before undo card", "after undo card", "before line", "after line". PullAt is
	// the number of the moment instead, starting from 1.
	Pull    string
	PullAt  int
	Moments []string // all that have happened

	version string
	disk    orderlog.Memory
	log     *orderlog.Log // nil in v0
	run     func(ctx context.Context, order shops.Order) (shops.State, error)
}

func New(version string) *World {
	w := &World{Shops: shops.New(), version: version}
	for _, shop := range w.All() {
		shop.Moment = w.moment
	}
	w.Restart()
	return w
}

type plugPulled struct{}

func (w *World) moment(name string) {
	w.Moments = append(w.Moments, name)
	if name == w.Pull || len(w.Moments) == w.PullAt {
		w.Pull, w.PullAt = "", 0
		panic(plugPulled{})
	}
}

// Order sends an order to the coordinator.
func (w *World) Order(order shops.Order) (state shops.State) {
	defer func() {
		if reason := recover(); reason == (plugPulled{}) {
			state = Crashed
		} else if reason != nil {
			panic(reason)
		}
	}()
	state, err := w.run(context.Background(), order)
	if err != nil {
		panic(err)
	}
	return state
}

// Restart starts a new coordinator. All that it knows is on the disk.
func (w *World) Restart() {
	if w.version == "v0" {
		w.run = func(ctx context.Context, order shops.Order) (shops.State, error) {
			return v0.Run(ctx, w.Steps(), order), nil
		}
		return
	}
	log, err := orderlog.Open(w)
	if err != nil {
		panic(err)
	}
	w.log = log
	switch w.version {
	case "v1":
		w.run = v1.New(log, w.Steps()).Run
	case "v2":
		w.run = v2.New(log, w.Steps()).Run
	case "v3":
		w.run = v3.New(log, w.Steps(), w.how()).Run
	default:
		panic("there is no version " + w.version)
	}
	for _, order := range log.Unfinished() {
		if w.Order(order) == Crashed {
			return
		}
	}
}

// how is the usual one, but nobody has to wait, and the chance is always the
// same.
func (w *World) how() v3.How {
	how := v3.Usual
	how.Sleep = func(ctx context.Context, d time.Duration) error { return ctx.Err() }
	how.Random = rand.New(rand.NewPCG(1, 1)).Int64N
	return how
}

// Append and Lines make the world the disk of the coordinator. So the plug can be
// pulled right before and right after a line is written.
func (w *World) Append(line []byte) error {
	w.moment("before line")
	err := w.disk.Append(line)
	w.moment("after line")
	return err
}

func (w *World) Lines() ([][]byte, error) { return w.disk.Lines() }

// State is what the log says about an order. In v0 there is no log.
func (w *World) State(id string) shops.State {
	if w.log == nil {
		return ""
	}
	state, _ := w.log.Look(id)
	return state
}

// Log is what is on the disk, one line for each event.
func (w *World) Log() (lines []string) {
	all, _ := w.disk.Lines()
	for _, line := range all {
		lines = append(lines, string(line))
	}
	return lines
}
