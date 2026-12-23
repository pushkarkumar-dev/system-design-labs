package queue

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"
)

// The page of this lab runs a small copy of the queue in the browser. The file
// page_cases.txt has what that copy was asked and what it answered. Here the
// real queue is asked the same, in the same order and at the same time.
//
// "node tools/labs_check.mjs message-queue --write" makes the file.
func TestPage_TheCopyInTheBrowserGivesTheSameAnswers(t *testing.T) {
	text, err := os.ReadFile("testdata/page_cases.txt")
	if err != nil {
		t.Fatal(err)
	}
	cases := strings.Split(string(text), "\n\n")[1:]
	if len(cases) < 30 {
		t.Fatalf("only %d cases", len(cases))
	}
	for _, lines := range cases {
		name, rest, _ := strings.Cut(lines, "\n")
		t.Run(name, func(t *testing.T) { replay(t, name, strings.Split(strings.TrimSpace(rest), "\n")) })
	}
}

func replay(t *testing.T, name string, lines []string) {
	p := &asked{
		t:        t,
		version:  int(name[len("case v")] - '0'),
		clock:    newClock(),
		ids:      map[string]string{},
		receipts: map[string]string{},
	}
	for i, line := range lines {
		question, want, _ := strings.Cut(line, " = ")
		words := strings.Fields(question)
		if got := p.answer(words[0], words[1:], want); got != want {
			t.Fatalf("line %d, %q: the page says %q, the real queue %q", i+3, question, want, got)
		}
	}
}

// asked is the queue that gets the questions. The page has its own names for
// messages and receipts, 7 and r12. The maps say which real ones they are.
type asked struct {
	t        *testing.T
	version  int
	clock    *clock
	ms       int
	queue    Queue
	dead     *RetryQueue
	ids      map[string]string // the ID of the real queue: the page's name for it
	receipts map[string]string // the page's name for a receipt: the real one
}

func (p *asked) open(hide time.Duration, tries int) {
	switch p.version {
	case 0:
		p.queue = NewPopQueue()
	case 1:
		p.queue = NewHidingQueue(hide, p.clock)
	case 2:
		p.dead = NewRetryQueue(hide, tries, nil, p.clock)
		p.queue = NewRetryQueue(hide, tries, p.dead, p.clock)
	default:
		dead := NewGroupQueue(hide, tries, nil, p.clock)
		p.dead = &dead.RetryQueue
		p.queue = NewGroupQueue(hide, tries, dead, p.clock)
	}
}

func (p *asked) answer(question string, args []string, want string) string {
	n := func(i int) int {
		v, err := strconv.Atoi(args[i])
		if err != nil {
			p.t.Fatal(err)
		}
		return v
	}
	seconds := func(i int) time.Duration { return time.Duration(n(i)) * time.Second }
	inTime := func(yes bool) string {
		if yes {
			return "yes"
		}
		return "too late"
	}
	switch question {
	case "sizes":
		p.open(seconds(0), n(1))
		return ""
	case "at":
		p.clock.turn(time.Duration(n(0)-p.ms) * time.Millisecond)
		p.ms = n(0)
		return ""
	case "send":
		return p.send(args[0], args[1], seconds(2), want)
	case "take":
		return p.take(n(0), strings.Fields(want))
	case "done":
		return inTime(p.queue.Delete(p.receipts[args[0]]))
	case "more":
		q := p.queue.(interface {
			ChangeVisibility(string, time.Duration) bool
		})
		return inTime(q.ChangeVisibility(p.receipts[args[0]], seconds(1)))
	case "dead":
		var all []string
		for _, m := range p.dead.messages {
			all = append(all, p.ids[m.ID])
		}
		return strings.Join(all, " ")
	case "waiting":
		return fmt.Sprint(p.waiting())
	}
	p.t.Fatalf("unknown question %q", question)
	return ""
}

func (p *asked) send(group, key string, delay time.Duration, name string) string {
	word := func(s string) string { return strings.TrimPrefix(s, "-") } // "-" is an empty one
	var id string
	switch q := p.queue.(type) {
	case *GroupQueue:
		id = q.SendWith("job", Options{Group: word(group), Key: word(key), Delay: delay})
	case *RetryQueue:
		id = q.SendLater("job", delay)
	default:
		id = q.Send("job")
	}
	if _, known := p.ids[id]; known {
		return "known"
	}
	p.ids[id] = name
	return name
}

// take gives the names of the messages, and how often each was handed out.
// The names of the receipts come from the page: only the page makes them up.
func (p *asked) take(max int, want []string) string {
	var all []string
	for i, m := range p.queue.Receive(max) {
		receipt := "-"
		if i < len(want) {
			receipt = strings.Split(want[i], ":")[1]
		}
		p.receipts[receipt] = m.Receipt
		all = append(all, fmt.Sprintf("%s:%s:%d", p.ids[m.ID], receipt, m.Receives))
	}
	if len(all) == 0 {
		return "nothing"
	}
	return strings.Join(all, " ")
}

func (p *asked) waiting() int {
	switch q := p.queue.(type) {
	case *PopQueue:
		return len(q.messages)
	case *HidingQueue:
		ready := 0
		for _, m := range q.messages {
			if !m.hiddenUntil.After(p.clock.Now()) {
				ready++
			}
		}
		return ready
	case *RetryQueue:
		return q.Counts().Ready
	}
	return p.queue.(*GroupQueue).Counts().Ready
}
