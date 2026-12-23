package orchestrator

import (
	"context"
	"fmt"
	"os"
	"strconv"
	"strings"
	"testing"
)

// The page runs its own small cluster and robots in the browser
// (src/live/labs/container-orchestrator/cluster.js). check.mjs beside it writes
// random days into testdata/page_cases.txt, with every pod after every move.
// This test plays the same days with the real Cluster and the real robots.

type played struct {
	cluster *Cluster
	v0      *V0
	v1      *V1
	v2      *V2
	v3      *V3
	line    <-chan Change // nil: the robot does not listen
	inbox   []Change
}

func newDay(version int) *played {
	room := Resources{CPU: 300, MemoryMB: 300}
	c := NewCluster(Node{Name: "n1", Capacity: room}, Node{Name: "n2", Capacity: room}, Node{Name: "n3", Capacity: room})
	day := &played{cluster: c}
	switch version {
	case 0:
		day.v0 = &V0{cluster: c}
	case 1:
		day.v1 = &V1{cluster: c}
	case 2:
		day.v2 = &V2{cluster: c}
	case 3:
		day.v3 = &V3{V2: V2{cluster: c}, queue: NewQueue()}
	}
	return day
}

// read takes every message that waits. A closed line stays readable until it
// is empty.
func (d *played) read() {
	for d.line != nil {
		select {
		case change, open := <-d.line:
			if !open {
				d.line = nil
				return
			}
			d.inbox = append(d.inbox, change)
		default:
			return
		}
	}
}

// turn is what the robot does with everything that waits for it.
func (d *played) turn(t *testing.T) {
	switch {
	case d.v1 != nil:
		d.v1.LookAtAll()
		return
	case d.v2 != nil:
		d.v2.LookAtAll()
		return
	}
	d.read()
	if d.line == nil {
		if line, err := d.cluster.Watch(context.Background()); err == nil {
			d.line = line
			if d.v3 != nil {
				d.v3.queue.Add(d.cluster.Names()...)
			}
		}
	}
	for moves := 0; ; moves++ {
		if moves > 10000 {
			t.Fatal("the robot never comes to rest")
		}
		d.read()
		if len(d.inbox) > 0 {
			change := d.inbox[0]
			d.inbox = d.inbox[1:]
			if d.v0 != nil {
				d.v0.handle(change)
			} else {
				d.v3.queue.Add(change.Deployment)
			}
			continue
		}
		if d.v3 == nil || d.v3.queue.Len() == 0 {
			return
		}
		name, _ := d.v3.queue.Take()
		d.v3.reconcile(name)
		d.v3.queue.Done(name)
	}
}

func (d *played) move(t *testing.T, words []string) {
	c := d.cluster
	switch words[0] {
	case "apply":
		n := make([]int, 3)
		for i := range n {
			n[i], _ = strconv.Atoi(words[3+i])
		}
		// Apply refuses a wish with both limits at 0, and so does the page.
		_ = c.Apply(Deployment{Name: words[1], Image: words[2], Replicas: n[0], MaxSurge: n[1], MaxUnavailable: n[2],
			Request: Resources{CPU: 100, MemoryMB: 100}})
	case "tick":
		c.Tick()
	case "robot":
		d.turn(t)
	case "crash":
		c.Crash(words[1])
	case "crashnode":
		c.CrashNode(words[1])
	case "back":
		for _, node := range c.nodes {
			if node.Name == words[1] {
				node.Down = false
			}
		}
	case "cut":
		c.CutLine()
	case "mend":
		c.MendLine()
	default:
		t.Fatalf("unknown move %q", words[0])
	}
}

func (d *played) state() string {
	var pods []string
	for _, p := range d.cluster.pods {
		node := p.Node
		if node == "" {
			node = "-"
		}
		pods = append(pods, fmt.Sprintf("%s/%s/%s/%s", p.Name, p.Image, p.Status, node))
	}
	if pods == nil {
		pods = []string{"no pods"}
	}
	return fmt.Sprintf("= %s looks %d", strings.Join(pods, " "), d.cluster.Looks())
}

func TestThePageDoesWhatThisDoes(t *testing.T) {
	raw, err := os.ReadFile("../../testdata/page_cases.txt")
	if err != nil {
		t.Fatal(err)
	}
	var day *played
	var name, last string
	days, moves := 0, 0
	for line := range strings.Lines(string(raw)) {
		line = strings.TrimSpace(line)
		words := strings.Fields(line)
		switch {
		case line == "" || strings.HasPrefix(line, "#"):
		case words[0] == "case":
			version, err := strconv.Atoi(strings.TrimPrefix(words[1], "v"))
			if err != nil {
				t.Fatal(err)
			}
			day, name = newDay(version), line
			days++
		case words[0] == "=":
			if got := day.state(); got != line {
				t.Fatalf("%s, move %d (%s):\nthe page %s\nGo       %s", name, moves, last, line, got)
			}
		default:
			day.move(t, words)
			last = line
			moves++
		}
	}
	if days != 16 || moves < 1000 {
		t.Fatalf("only %d days and %d moves: the file is not the one check.mjs writes", days, moves)
	}
}
