// Package tests asks whether the page of this lab shows the truth.
//
// The page has a small Raft of its own, written in JavaScript. page_cases.txt
// says what it did to its five servers, in the four episodes and under traffic,
// and what they knew afterwards. Here the same is done to the real code. Both
// throw the same dice, so they have to agree on everything: who leads, who voted
// for whom, every entry, every clock.
//
// After a change on either side:
//
//	node tools/labs_check.mjs raft --write
//	go test ./tests/
package tests

import (
	"fmt"
	"hash/fnv"
	"os"
	"slices"
	"strconv"
	"strings"
	"testing"

	"dev.pushkar/raft/pkg/raft"
	"dev.pushkar/raft/pkg/sim"
)

func TestThePageRunsTheSameRaft(t *testing.T) {
	text, err := os.ReadFile("page_cases.txt")
	if err != nil {
		t.Fatal(err)
	}
	cases := strings.Split(strings.TrimSpace(string(text)), "\n\n")[1:]
	if len(cases) < 20 {
		t.Fatalf("only %d cases", len(cases))
	}
	for _, one := range cases {
		lines := strings.Split(one, "\n")
		t.Run(strings.TrimPrefix(lines[0], "case "), func(t *testing.T) { replay(t, lines[1:]) })
	}
}

// replay does what the page did, line by line.
func replay(t *testing.T, lines []string) {
	var version, seed, delay, jitter, loss, perMessage, snapshotEvery int
	if _, err := fmt.Sscanf(lines[0], "version %d seed %d delay %d jitter %d loss %d permessage %d snapshotevery %d",
		&version, &seed, &delay, &jitter, &loss, &perMessage, &snapshotEvery); err != nil {
		t.Fatal(err)
	}
	c := sim.New(version, 5, uint32(seed))
	c.Delay, c.Jitter, c.Loss, c.PerMessage, c.SnapshotEvery = delay, jitter, loss, perMessage, snapshotEvery
	c.StartAll()
	var asked []*sim.Request
	for i, line := range lines[1:] {
		word, rest, _ := strings.Cut(line, " ")
		if word == "look" || word == "told" {
			if got := map[string]string{"look": look(c), "told": told(asked)}[word]; got != rest {
				t.Fatalf("at the end the page has\n%s\nand the real servers\n%s", rest, got)
			}
			continue
		}
		if word == "ask" {
			id, cmd, _ := strings.Cut(rest, " ")
			asked = append(asked, c.Ask(number(t, id), cmd))
			continue
		}
		words := strings.Fields(rest)
		if word == "pass" {
			c.Pass(number(t, words[0]))
			if sum(look(c)) != words[1] {
				t.Fatalf("line %d, %q: after %d ms the page is somewhere else. The real servers:\n%s", i+3, line, c.Now, look(c))
			}
			continue
		}
		ids := make([]int, len(words))
		for k, w := range words {
			ids[k] = number(t, w)
		}
		act(t, c, word, ids)
	}
}

func act(t *testing.T, c *sim.Cluster, word string, ids []int) {
	switch word {
	case "cut":
		c.Cut(ids[0], ids[1])
	case "join":
		c.Join(ids[0], ids[1])
	case "split":
		c.Split(ids...)
	case "heal":
		c.Heal()
	case "start":
		c.Start(ids[0])
	case "stop":
		c.Stop(ids[0])
	case "startAll":
		c.StartAll()
	case "stopAll":
		c.StopAll()
	default:
		t.Fatalf("what is %q?", word)
	}
}

func number(t *testing.T, s string) int {
	n, err := strconv.Atoi(s)
	if err != nil {
		t.Fatal(err)
	}
	return n
}

// look puts everything that the servers know into one line, as check.mjs does.
func look(c *sim.Cluster) string {
	var parts []string
	for id := 1; id <= 5; id++ {
		if !c.IsUp(id) {
			parts = append(parts, fmt.Sprintf("%d:off", id))
			continue
		}
		s := c.State(id)
		var log, data []string
		for _, e := range s.Log {
			log = append(log, fmt.Sprintf("%d/%d/%s", e.Term, e.ID, e.Cmd))
		}
		for key, value := range s.Data {
			data = append(data, key+"="+value)
		}
		slices.Sort(data)
		parts = append(parts, fmt.Sprintf("%d:%s %d %d %d %d %d %d %s %s", id, s.Role.String()[:1], s.Term, s.VotedFor,
			s.Leader, s.Clock, s.Committed, s.Snapshot.Index, strings.Join(log, ","), strings.Join(data, ",")))
	}
	return strings.Join(append(parts, fmt.Sprintf("%d on the way", len(c.Flying))), " | ")
}

// told is what the customers heard.
func told(asked []*sim.Request) string {
	var parts []string
	for _, r := range asked {
		word := "nothing"
		select {
		case <-r.Done:
		default:
			word = "waits"
		}
		if r.OK() {
			word = "OK " + r.Answer.Value
		} else if r.Answer.Kind == raft.Answer {
			word = fmt.Sprintf("ask %d", r.Answer.Leader)
		}
		parts = append(parts, fmt.Sprintf("%d %s", r.ID, word))
	}
	return strings.Join(parts, ", ")
}

func sum(text string) string {
	h := fnv.New32a()
	h.Write([]byte(text))
	return fmt.Sprintf("%x", h.Sum32())
}
