package cron

import (
	"context"
	"fmt"
	"time"
)

// Node is one machine. All of them have the same jobs, and all of them run.
type Node struct {
	Name  string
	Jobs  []Job
	Store Store
	Mail  Mailbox
}

// Job is a report that goes out by mail at fixed times. Such a time, for example
// nine o'clock today, is called a tick.
type Job struct {
	Name string
	When When
	Late time.Duration // how late a report may still go out
}

// Store is what the nodes share. When it can not be reached, nobody has the
// lease, and nothing is due.
type Store interface {
	// Hold takes the lease for a node, or keeps it. It says false when another
	// node has it. Who does not ask again loses it after a while.
	Hold(node string) bool

	// Last returns the last tick of a job that is done. For a new job that is
	// now, because there is nothing to catch up.
	Last(job string) time.Time

	// Done writes down that a tick is done.
	Done(job string, tick time.Time)
}

// Mailbox is the world outside. Nobody can take back a mail that has arrived.
type Mailbox interface {
	// Send says true when the mail is there.
	Send(mail Mail) bool
}

type Mail struct {
	Job  string
	Tick time.Time
	From string
	Key  string // a mailbox takes a key only once. No key: it takes everything
}

// Run lets a node work until ctx ends. It looks once for every second, also for
// those that go by while it is busy.
func (n *Node) Run(ctx context.Context, version int) error {
	versions := []func(now time.Time){n.v0, n.v1, n.v2, n.v3}
	if version < 0 || version >= len(versions) {
		return fmt.Errorf("cron: there is no version %d", version)
	}
	second := time.Now().Truncate(time.Second)
	for {
		second = second.Add(time.Second)
		select {
		case <-ctx.Done():
			return nil
		case <-time.After(time.Until(second)):
			versions[version](second)
		}
	}
}

func (n *Node) send(job Job, tick time.Time, key string) bool {
	return n.Mail.Send(Mail{Job: job.Name, Tick: tick, From: n.Name, Key: key})
}

// due finds the first tick after the last one that is done, up to now. A tick
// from too long ago is dropped: nobody needs the report of last week.
func (job Job) due(last, now time.Time) (tick time.Time, found bool) {
	if oldest := now.Add(-job.Late); last.Before(oldest) {
		last = oldest
	}
	step := job.When.step
	t := last.Truncate(step).Add(step)
	for ; !t.After(now); t = t.Add(step) {
		if job.When.Matches(t) {
			return t, true
		}
	}
	return time.Time{}, false
}
