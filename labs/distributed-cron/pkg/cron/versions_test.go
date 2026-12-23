package cron

import (
	"context"
	"fmt"
	"runtime"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"
)

// The nodes run for real here, each in its own goroutine. Only the clock is not
// real: inside synctest.Test the time jumps forward as soon as everybody sleeps.

// lab is three nodes, one store and one mailbox. It begins at 8:58, and there is
// a report at nine.
type lab struct {
	*testing.T
	version int
	jobs    []Job
	notes   *Notes
	line    *line // between the nodes and the store
	door    *door // in front of the mailbox
	inbox   Inbox
	stop    map[string]context.CancelFunc
}

func begin(t *testing.T, version int, expressions ...string) *lab {
	if len(expressions) == 0 {
		expressions = []string{"0 9 * * *"}
	}
	l := &lab{T: t, version: version, stop: make(map[string]context.CancelFunc)}
	l.notes, _ = OpenNotes("")
	l.line = &line{Store: l.notes}
	l.door = &door{Mailbox: &l.inbox}
	for i, text := range expressions {
		l.jobs = append(l.jobs, Job{Name: fmt.Sprint("report-", i+1), When: parse(t, text, "UTC"), Late: time.Hour})
	}
	l.until("08:58:00")
	for i := range 3 {
		l.start(fmt.Sprint("node-", i+1), l.door)
		l.pass(time.Second)
	}
	return l
}

func (l *lab) start(name string, mail Mailbox) {
	ctx, cancel := context.WithCancel(l.Context())
	l.stop[name] = cancel
	node := &Node{Name: name, Jobs: l.jobs, Store: l.line, Mail: mail}
	go node.Run(ctx, l.version)
}

func (l *lab) pass(d time.Duration) {
	time.Sleep(d)
	synctest.Wait()
}

// until lets the time pass until the clock shows this, and a bit.
func (l *lab) until(clock string) {
	l.Helper()
	now := time.Now().UTC()
	then, err := time.Parse("2006-01-02 15:04:05", now.Format("2006-01-02 ")+clock)
	if err != nil {
		l.Fatal(err)
	}
	l.pass(then.Add(500 * time.Millisecond).Sub(now))
}

// ticks counts the mails for each tick of a job.
func (l *lab) ticks(job string) map[string]int {
	n := make(map[string]int)
	for _, mail := range l.inbox.Mails() {
		if mail.Job == job {
			n[mail.Tick.UTC().Format("15:04")]++
		}
	}
	return n
}

// line can be cut. Then the store does not answer any more.
type line struct {
	Store
	cut atomic.Bool
}

func (l *line) Hold(node string) bool { return !l.cut.Load() && l.Store.Hold(node) }

// door can be shut. Then the mailbox takes nothing.
type door struct {
	Mailbox
	shut atomic.Bool
}

func (d *door) Send(mail Mail) bool { return !d.shut.Load() && d.Mailbox.Send(mail) }

// trap is what happens to a node in the middle of its work, once.
type trap struct {
	Mailbox
	before, after func()
	sprung        bool
}

func (p *trap) Send(mail Mail) bool {
	if p.sprung {
		return p.Mailbox.Send(mail)
	}
	p.sprung = true
	p.before()
	sent := p.Mailbox.Send(mail)
	p.after()
	return sent
}

func nothing() {}

func each(t *testing.T, versions []int, f func(t *testing.T, version int)) {
	for _, v := range versions {
		t.Run(fmt.Sprint("v", v), func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				// The clock stops when the test ends. Give everybody time to go home.
				t.Cleanup(func() { time.Sleep(time.Hour) })
				f(t, v)
			})
		})
	}
}

var all = []int{0, 1, 2, 3}

// TestTheTable does the same things to all four versions, and counts the mails
// for nine o'clock. See it with: go test -v -run TestTheTable ./pkg/cron
func TestTheTable(t *testing.T) {
	// node-1 starts first, so it has the lease.
	first := func(l *lab, mail Mailbox) {
		l.stop["node-1"]()
		l.pass(time.Second)
		l.start("node-1", mail)
	}
	for _, event := range []struct {
		name string
		do   func(l *lab)
		want [4]int // mails, for v0 to v3
	}{
		{"nothing special", func(l *lab) {}, [4]int{3, 1, 1, 1}},
		{"node-1 dies five seconds before nine", func(l *lab) {
			l.until("08:59:55")
			l.stop["node-1"]()
		}, [4]int{2, 0, 1, 1}},
		{"node-1 freezes for a minute, before the mail", func(l *lab) {
			first(l, &trap{Mailbox: &l.inbox, before: func() { time.Sleep(time.Minute) }, after: nothing})
		}, [4]int{3, 1, 2, 1}},
		{"node-1 dies after the mail, before the note", func(l *lab) {
			first(l, &trap{Mailbox: &l.inbox, before: nothing, after: runtime.Goexit})
		}, [4]int{3, 1, 2, 1}},
		{"the store is away from 8:59 to 9:05", func(l *lab) {
			l.until("08:59:00")
			l.line.cut.Store(true)
			l.until("09:05:00")
			l.line.cut.Store(false)
		}, [4]int{3, 0, 1, 1}},
		{"all three are off from 8:59 to 9:20", func(l *lab) {
			l.until("08:59:00")
			for name, stop := range l.stop {
				stop()
				defer l.start(name, l.door)
			}
			l.until("09:20:00")
		}, [4]int{0, 0, 1, 1}},
		{"the mailbox takes nothing from 8:59 to 9:05", func(l *lab) {
			l.until("08:59:00")
			l.door.shut.Store(true)
			l.until("09:05:00")
			l.door.shut.Store(false)
		}, [4]int{0, 0, 1, 1}},
	} {
		row := fmt.Sprintf("%-48s", event.name)
		for version := range 4 {
			got := 0
			synctest.Test(t, func(t *testing.T) {
				t.Cleanup(func() { time.Sleep(time.Hour) })
				l := begin(t, version)
				event.do(l)
				l.until("09:30:00")
				got = l.ticks("report-1")["09:00"]
			})
			if got != event.want[version] {
				t.Errorf("%s, v%d: %d mails, want %d", event.name, version, got, event.want[version])
			}
			row += fmt.Sprintf("v%d: %d   ", version, got)
		}
		t.Log(row)
	}
}

// The old program ran the first tick twice, and also ticks from before it was
// started.
func TestEveryTickOnceAndNoneFromBefore(t *testing.T) {
	each(t, []int{1, 2, 3}, func(t *testing.T, version int) {
		l := begin(t, version, "* * * * *")
		l.until("09:10:00")
		got := l.ticks("report-1")
		if len(got) != 12 || got["08:58"] != 0 {
			t.Errorf("ticks %v, want each from 8:59 to 9:10", got)
		}
		for tick, mails := range got {
			if mails != 1 {
				t.Errorf("%d mails for %s", mails, tick)
			}
		}
	})
}

// The old program caught up only once in its life. After that, every tick
// during a change of the leader was lost.
func TestEveryNewLeaderCatchesUpWithEveryJob(t *testing.T) {
	each(t, []int{2, 3}, func(t *testing.T, version int) {
		l := begin(t, version, "0 9 * * *", "1 9 * * *", "5 9 * * *")
		l.until("08:59:55")
		l.stop["node-1"]()
		for _, clock := range []string{"09:00:55", "09:04:55"} { // the leader dies again and again
			l.until(clock)
			dead := l.notes.Holder()
			l.stop[dead]()
			l.pass(2 * time.Second)
			l.start(dead+"-again", &l.inbox)
		}
		l.until("09:10:00")
		for i, tick := range []string{"09:00", "09:01", "09:05"} {
			if got := l.ticks(l.jobs[i].Name); len(got) != 1 || got[tick] != 1 {
				t.Errorf("%s: %v, want one mail for %s", l.jobs[i].Name, got, tick)
			}
		}
	})
}

func TestAReportThatIsTooLateIsDropped(t *testing.T) {
	each(t, []int{2, 3}, func(t *testing.T, version int) {
		l := begin(t, version, "0 * * * *") // every full hour, not more than an hour late
		for _, stop := range l.stop {
			stop()
		}
		l.until("13:20:00")
		l.start("node-9", &l.inbox)
		l.until("13:30:00")
		if got := l.ticks("report-1"); len(got) != 1 || got["13:00"] != 1 {
			t.Errorf("after four hours without a node: %v, want only the report for 13:00", got)
		}
	})
}

// A report that takes 90 seconds to make, and one is due in every minute.
func TestASlowJobLosesNoTick(t *testing.T) {
	each(t, all, func(t *testing.T, version int) {
		l := &lab{T: t, version: version, stop: map[string]context.CancelFunc{}}
		l.notes, _ = OpenNotes("")
		l.notes.LeaseTime = 10 * time.Minute // longer than the longest job
		l.line = &line{Store: l.notes}
		l.jobs = []Job{{Name: "report-1", When: parse(t, "0-4 9 * * *", "UTC"), Late: time.Hour}}
		l.until("08:59:00")
		l.start("node-1", slow{&l.inbox})
		l.until("09:30:00")
		if got := l.ticks("report-1"); len(got) != 5 {
			t.Errorf("got %v, want 09:00 to 09:04", got)
		}
	})
}

type slow struct{ Mailbox }

func (s slow) Send(mail Mail) bool {
	time.Sleep(90 * time.Second)
	return s.Mailbox.Send(mail)
}

// A mail that did not go out is not done.
func TestTheMailboxIsFull(t *testing.T) {
	each(t, []int{2, 3}, func(t *testing.T, version int) {
		l := begin(t, version)
		for _, stop := range l.stop {
			stop()
		}
		l.start("node-9", &full{Mailbox: &l.inbox, times: 100})
		l.until("09:01:00")
		if got := l.ticks("report-1"); len(got) != 0 {
			t.Errorf("the mailbox takes nothing, and has %v", got)
		}
		l.until("09:30:00")
		if got := l.ticks("report-1"); got["09:00"] != 1 {
			t.Errorf("the mailbox works again: %v, want one mail for 09:00", got)
		}
	})
}

type full struct {
	Mailbox
	times int
}

func (f *full) Send(mail Mail) bool {
	if f.times--; f.times >= 0 {
		return false
	}
	return f.Mailbox.Send(mail)
}

func TestThereIsNoVersion4(t *testing.T) {
	if (&Node{}).Run(t.Context(), 4) == nil {
		t.Error("Run says nothing")
	}
}
