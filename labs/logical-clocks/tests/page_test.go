// The page of this lab runs the clocks in JavaScript. This test asks the real
// clocks whether they agree: it plays what the people on the page did, and
// compares the log that comes out of it, stamp by stamp.
package tests

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"testing"

	"dev.pushkar/logical-clocks/pkg/versions"
)

const start = 1_700_000_000_000 // when the clocks on the page show 0:00

func TestThePageDoesWhatTheClocksDo(t *testing.T) {
	text, err := os.ReadFile("page_cases.txt")
	if err != nil {
		t.Fatal(err)
	}
	cases, lines := 0, 0
	for _, part := range strings.Split(string(text), "\n\n") {
		name, story, found := strings.Cut(strings.TrimSpace(part), "\n")
		if !found || !strings.HasPrefix(name, "case ") {
			continue
		}
		cases++
		t.Run(strings.TrimPrefix(name, "case "), func(t *testing.T) { lines += play(t, story) })
	}
	if cases != 28 || lines < 1000 {
		t.Errorf("only %d cases with %d lines: is the file complete?", cases, lines)
	}
}

// play does what one case says, line by line.
func play(t *testing.T, story string) int {
	var (
		version int
		people  versions.Machines
		time    = &versions.Time{Ahead: map[string]int64{}}
		letters = map[string]func(machine, what string) error{} // by the number of the line
		log     []versions.Line
		done    int
	)
	for _, line := range strings.Split(story, "\n") {
		done++
		word := strings.Fields(line)
		switch word[0] {
		case "version":
			version, _ = strconv.Atoi(word[1])
		case "new":
			people = versions.All[version].Open(time)
		case "clock":
			seconds, _ := strconv.ParseInt(word[2], 10, 64)
			time.Ahead[word[1]] = start + seconds*1000
		case "write":
			letters[word[2]] = people.Send(word[1], word[2])
		case "read":
			if err := letters[word[2]](word[1], word[3]); err != nil {
				t.Errorf("%s does not read line %s: %v", word[1], word[2], err)
			}
		case "refuse":
			if letters[word[2]](word[1], "refused") == nil {
				t.Errorf("%s reads line %s, and refuses it on the page", word[1], word[2])
			}
		case "crowd":
			n, _ := strconv.Atoi(word[1])
			for range n {
				name := fmt.Sprintf("p%d", len(time.Ahead))
				time.Ahead[name] = time.Ahead["ana"]
				people.Send(name, "hello")("ana", "reads hello")
			}
		case "line":
			if log == nil {
				log = written(people.Log(), letters)
			}
			if len(log) == 0 {
				t.Fatalf("the log ends before line %s", word[1])
			}
			got, want := log[0].What+" "+short(log[0].Stamp), strings.Join(word[1:], " ")
			log = append([]versions.Line{}, log[1:]...)
			if got != want {
				t.Errorf("the next line of the log is %s, and %s on the page", got, want)
			}
		case "say":
			want := map[string]string{"before": versions.Before, "after": versions.After, "same": versions.AtTheSameTime}[word[3]]
			if got := people.Compare(word[1], word[2]); got != want {
				t.Errorf("line %s was %s line %s, and %s on the page", word[1], got, word[2], want)
			}
		default:
			t.Fatalf("what is %q?", line)
		}
	}
	if len(log) > 0 {
		t.Errorf("the page does not have these lines: %v", log)
	}
	return done
}

// written leaves out the lines about messages that somebody has read. The log on
// the page doesn't show them.
func written(all []versions.Line, letters map[string]func(machine, what string) error) (lines []versions.Line) {
	for _, line := range all {
		if letters[line.What] != nil {
			lines = append(lines, line)
		}
	}
	return lines
}

// short says how many numbers there are when there are too many to print.
func short(stamp string) string {
	if n := strings.Count(stamp, ":"); n > 9 {
		return fmt.Sprintf("%d numbers", n)
	}
	return stamp
}
