// The page of this lab runs the lists in JavaScript. This test asks the real
// lists whether they agree: it plays what the phones on the page did, and
// compares what is on every list afterwards, and how many entries it keeps.
package tests

import (
	"os"
	"strconv"
	"strings"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/crdt/pkg/versions"
)

func TestThePageDoesWhatTheListsDo(t *testing.T) {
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
	if cases != 24 || lines < 1000 {
		t.Errorf("only %d cases with %d lines: is the file complete?", cases, lines)
	}
}

// play does what one case says, line by line.
func play(t *testing.T, story string) int {
	var (
		version int
		phones  versions.Phones
		letters map[string]func()
		backups map[string]func()
		done    int
	)
	for _, line := range strings.Split(story, "\n") {
		done++
		word := strings.Fields(line)
		switch word[0] {
		case "version":
			version, _ = strconv.Atoi(word[1])
		case "new":
			phones = versions.All[version].Open()
			letters, backups = map[string]func(){}, map[string]func(){}
		case "add":
			phones.Add(word[1], word[2])
		case "remove":
			phones.Remove(word[1], word[2])
		case "sync":
			phones.Sync(word[1], word[2])
		case "send":
			letters[word[1]] = phones.Send(word[2], word[3])
		case "arrive":
			letters[word[1]]()
		case "backup":
			backups[word[1]] = phones.Backup(word[1])
		case "restore":
			backups[word[1]]()
		case "list":
			if got, want := strings.Join(phones.Items(word[1]), " "), strings.Join(word[2:], " "); got != want {
				t.Errorf("%s has %q, and %q on the page", word[1], got, want)
			}
		case "size":
			if got := strconv.Itoa(phones.Size(word[1])); got != word[2] {
				t.Errorf("%s keeps %s entries, and %s on the page", word[1], got, word[2])
			}
		default:
			t.Fatalf("what is %q?", line)
		}
	}
	return done
}
