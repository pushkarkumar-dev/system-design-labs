package pubsub

// The page of this lab runs a small copy of the broker in the browser. The file
// page_cases.txt has what that copy was asked and what it answered. Here the
// real broker gets the same questions.

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"
)

// box is one subscriber: the tube of v1, or the inbox of v2 and v3.
type box struct {
	clock   *clock
	start   time.Time
	publish func(Message) string
	tube    *Tube
	inbox   *Inbox
	held    map[string]Message // the last delivery of each name and try
}

func newBox(version int) *box {
	x := &box{clock: newClock(), held: map[string]Message{}}
	x.start = x.clock.Now()
	o := Options{Limit: 4}
	if version == 1 {
		b := NewTubeBroker()
		x.publish, x.tube = b.Publish, b.Subscribe("orders", o)
		return x
	}
	b := NewInboxBroker(x.clock)
	if version == 3 {
		b = NewKeyBroker(x.clock)
	}
	x.publish, x.inbox = b.Publish, b.Subscribe("orders", o)
	return x
}

func yesNo(ok bool) string {
	if ok {
		return "yes"
	}
	return "too late"
}

func (x *box) waiting() int {
	if x.tube != nil {
		return len(x.tube.C)
	}
	return x.inbox.Stats().Open
}

// ask does one line of the file and gives the answer of the real broker.
func (x *box) ask(f []string) string {
	switch f[0] {
	case "publish": // publish m1 0 = in
		key := f[2]
		if key == "-" {
			key = ""
		}
		before := x.waiting()
		x.publish(Message{Topic: "orders", Body: f[1], Key: key})
		if x.waiting() > before {
			return "in"
		}
		return "dropped"
	case "pull":
		var m Message
		ok := false
		if x.tube != nil {
			select {
			case m = <-x.tube.C:
				ok = true
			default:
			}
		} else {
			m, ok = x.inbox.Pull()
		}
		if !ok {
			return "nothing"
		}
		name := fmt.Sprintf("%s:%d", m.Body, m.Try)
		x.held[name] = m
		return name
	case "ack": // ack m1 2 = yes
		return yesNo(x.inbox.Ack(x.held[f[1]+":"+f[2]]))
	case "retry":
		return yesNo(x.inbox.Retry(x.held[f[1]+":"+f[2]]))
	case "waiting":
		return strconv.Itoa(x.waiting())
	case "dead":
		var names []string
		x.inbox.mu.Lock()
		defer x.inbox.mu.Unlock()
		for _, m := range x.inbox.dead {
			names = append(names, m.Body)
		}
		return strings.Join(names, " ")
	}
	return "unknown question"
}

func TestTheBrokerOnThePageDoesWhatThisOneDoes(t *testing.T) {
	text, err := os.ReadFile("testdata/page_cases.txt")
	if err != nil {
		t.Fatal(err)
	}
	cases, questions := 0, 0
	var x *box
	var name string
	for n, line := range strings.Split(string(text), "\n") {
		f := strings.Fields(line)
		switch {
		case len(f) == 0 || f[0] == "#":
		case f[0] == "case":
			version, _ := strconv.Atoi(strings.TrimPrefix(f[1], "v"))
			x, name = newBox(version), line
			cases++
		case f[0] == "at":
			ms, _ := strconv.Atoi(f[1])
			now := x.start.Add(time.Duration(ms) * time.Millisecond)
			if x.clock.Now().After(now) {
				t.Fatalf("line %d: the time goes back", n+1)
			}
			x.clock.turn(now.Sub(x.clock.Now()))
		default:
			question, want, _ := strings.Cut(line, " = ")
			questions++
			if got := x.ask(strings.Fields(question)); got != want {
				t.Fatalf("%s, line %d, %q: the page says %q, the real broker %q", name, n+1, question, want, got)
			}
		}
	}
	if cases < 30 || questions < 500 {
		t.Fatalf("only %d cases and %d questions: the file is cut short", cases, questions)
	}
}
