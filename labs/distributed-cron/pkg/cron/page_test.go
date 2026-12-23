package cron

import (
	"context"
	"fmt"
	"os"
	"runtime"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"
)

// The machine on the page of this lab is a copy of this code in JavaScript, so
// that it runs in a browser. page_cases.txt has visits to that machine: when the
// visitor killed a node, froze it or filled the mailbox, and which letters came.
// Here the real nodes live through the same visits, second by second.
func TestThePage(t *testing.T) {
	data, err := os.ReadFile("../../tests/page_cases.txt")
	if err != nil {
		t.Fatal(err)
	}
	visits, expressions := 0, 0
	for text := range strings.SplitSeq(strings.TrimSpace(string(data)), "\n\n") {
		lines := strings.Split(text, "\n")
		switch kind, rest, _ := strings.Cut(lines[0], " "); kind {
		case "visit":
			visits++
			t.Run(rest, func(t *testing.T) {
				synctest.Test(t, func(t *testing.T) { replay(t, rest, lines[1:]) })
			})
		case "when":
			expressions++
			checkExpression(t, rest, lines[1:])
		}
	}
	if visits != 16 || expressions != 90 {
		t.Errorf("%d visits and %d expressions, want 16 and 90", visits, expressions)
	}
}

// visit is three nodes that the test holds in its hands.
type visit struct {
	*testing.T
	version int
	notes   *Notes
	gate    *gate
	inbox   *stamps
	hands   [3]*hand
	stop    [3]context.CancelFunc
}

func replay(t *testing.T, head string, lines []string) {
	var version, lease int
	var from, to string
	if _, err := fmt.Sscanf(head, "v%d lease %d from %s to %s", &version, &lease, &from, &to); err != nil {
		t.Fatal(err)
	}
	v := &visit{T: t, version: version, inbox: &stamps{came: make(map[string][]string)}}
	v.notes, _ = OpenNotes("")
	v.notes.LeaseTime = time.Duration(lease) * time.Second
	v.gate = &gate{Store: v.notes}
	for i := range v.gate.turn {
		v.gate.turn[i] = make(chan struct{})
	}

	// A moment after every full second. All nodes are at the gate then.
	now := clock(t, from).Add(time.Microsecond)
	time.Sleep(time.Until(now))
	for i := range 3 {
		v.start(i)
	}
	for end := clock(t, to).Add(time.Second); now.Before(end); now = now.Add(time.Second) {
		time.Sleep(time.Until(now))
		v.serve()
		for strings.HasPrefix(lines[0], short(now)+" ") {
			_, blow, _ := strings.Cut(lines[0], " ")
			v.strike(blow)
			v.serve()
			lines = lines[1:]
		}
	}
	for _, line := range lines {
		tick, want, _ := strings.Cut(strings.TrimPrefix(line, "= "), " ")
		got := v.inbox.came[tick]
		slices.Sort(got)
		if strings.Join(got, " ") != want {
			t.Errorf("%s: %q, on the page %q", tick, got, want)
		}
	}
	for _, stop := range v.stop {
		stop()
	}
}

// strike does one thing from the list.
func (v *visit) strike(blow string) {
	what, rest, _ := strings.Cut(blow, " ")
	i := 0
	if rest != "" && rest[0] >= '1' && rest[0] <= '3' {
		i = int(rest[0] - '1')
	}
	switch {
	case what == "kill":
		v.stop[i]()
	case what == "start":
		v.start(i)
	case what == "freeze":
		v.hands[i].trap.Store(rest[2:])
	case what == "wake":
		v.hands[i].trap.Store("")
		if v.hands[i].frozen.Load() {
			v.hands[i].wake <- struct{}{}
		}
	case blow == "mailbox full":
		v.inbox.full.Store(true)
	case blow == "mailbox works":
		v.inbox.full.Store(false)
	case blow == "store away":
		v.gate.cut.Store(true)
	case blow == "store back":
		v.gate.cut.Store(false)
	default:
		v.Fatalf("what is %q?", blow)
	}
}

func (v *visit) start(i int) {
	ctx, cancel := context.WithCancel(v.Context())
	v.stop[i] = cancel
	v.hands[i] = &hand{Mailbox: v.inbox, ctx: ctx, wake: make(chan struct{})}
	node := &Node{
		Name:  fmt.Sprint("node-", i+1),
		Jobs:  []Job{{Name: "report", When: parse(v.T, "* * * * *", "UTC"), Late: time.Hour}},
		Store: v.gate,
		Mail:  v.hands[i],
	}
	go node.Run(ctx, v.version)
}

// serve lets the nodes at the gate ask the store, one after the other: first the
// one that had the lease last. On the page it is the same.
func (v *visit) serve() {
	synctest.Wait()
	v.notes.mu.Lock()
	last := max(0, strings.Index("123", strings.TrimPrefix(v.notes.Leases["cron"].Holder, "node-")))
	v.notes.mu.Unlock()
	for k := range 3 {
		i := (last + k) % 3
		for v.gate.waits[i].CompareAndSwap(true, false) {
			v.gate.turn[i] <- struct{}{}
			synctest.Wait()
		}
	}
}

// gate stands between the nodes and the store.
type gate struct {
	Store
	cut   atomic.Bool
	waits [3]atomic.Bool
	turn  [3]chan struct{}
}

func (g *gate) Hold(node string) bool {
	i := node[len(node)-1] - '1'
	g.waits[i].Store(true)
	<-g.turn[i]
	return !g.cut.Load() && g.Store.Hold(node)
}

// hand is between a node and the mailbox. The node can freeze here: with the
// letter still in its "hand", or when the letter is "out".
type hand struct {
	Mailbox
	ctx    context.Context
	trap   atomic.Value
	frozen atomic.Bool
	wake   chan struct{}
}

func (h *hand) Send(mail Mail) bool {
	h.freeze("hand")
	ok := h.Mailbox.Send(mail)
	if ok {
		h.freeze("out")
	}
	return ok
}

func (h *hand) freeze(at string) {
	if !h.trap.CompareAndSwap(at, "") {
		return
	}
	h.frozen.Store(true)
	select {
	case <-h.wake:
		h.frozen.Store(false)
	case <-h.ctx.Done():
		runtime.Goexit() // killed in its sleep
	}
}

// stamps is the mailbox. It writes down when each letter came, and from whom.
type stamps struct {
	Inbox
	full atomic.Bool
	mu   sync.Mutex
	came map[string][]string
}

func (s *stamps) Send(mail Mail) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.full.Load() {
		return false
	}
	before := len(s.Mails())
	ok := s.Inbox.Send(mail)
	if len(s.Mails()) > before {
		tick := short(mail.Tick)
		s.came[tick] = append(s.came[tick], strings.TrimPrefix(mail.From, "node-")+"@"+short(time.Now()))
	}
	return ok
}

// short writes 9:05:00, as on the page.
func short(t time.Time) string {
	return strings.TrimPrefix(t.UTC().Format("15:04:05"), "0")
}

func clock(t *testing.T, text string) time.Time {
	t.Helper()
	then, err := time.Parse("2006-01-02 15:04:05", time.Now().UTC().Format("2006-01-02 ")+text)
	if err != nil {
		t.Fatal(err)
	}
	return then
}

func checkExpression(t *testing.T, text string, lines []string) {
	t.Helper()
	when, err := Parse(text, time.UTC)
	if refused := lines[0] == "refused"; refused || err != nil {
		if !refused || err == nil {
			t.Errorf("%q: the error is %v, on the page: %s", text, err, lines[0])
		}
		return
	}
	const form = "2006-01-02T15:04:05"
	last, err := time.Parse(form, strings.TrimPrefix(lines[0], "after "))
	if err != nil {
		t.Fatal(err)
	}
	job := Job{When: when, Late: 5 * 366 * 24 * time.Hour}
	for _, line := range lines[1:] {
		tick, _ := job.due(last, last.Add(job.Late))
		if got := "= " + tick.Format(form); got != line {
			t.Errorf("%q after %v: %s, on the page %s", text, last, got, line)
		}
		last = tick
	}
}
