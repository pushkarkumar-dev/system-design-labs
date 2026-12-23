package runtime

import (
	"fmt"
	"os"
	"path"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// The lab page has a small Linux of its own in JavaScript. It wrote down what it
// answers (testdata/page_cases.txt). Here the Go code is asked the same, on the
// toy Linux of the tests.
func TestThePageDoesWhatTheCodeDoes(t *testing.T) {
	text, err := os.ReadFile("../../testdata/page_cases.txt")
	if err != nil {
		t.Fatal(err)
	}
	cases := 0
	for _, block := range strings.Split(strings.TrimSpace(string(text)), "\n\n") {
		if !strings.HasPrefix(block, "case ") {
			continue // the comment at the top
		}
		cases++
		lines := strings.Split(block, "\n")
		var version, memory, processes int
		var line string
		if _, err := fmt.Sscanf(lines[0], "case v%d %s %d %d", &version, &line, &memory, &processes); err != nil {
			t.Fatal(err)
		}

		// ask starts a new computer with a new container, and runs one command in it.
		ask := func(command func(l *toy, p *process) string) string {
			l := pageComputer()
			l.forget = map[string]string{"noProc": "MountProc", "keepsOld": "Unmount"}[line]
			c := New(version, "sh")
			c.Limits.MemoryMB, c.Limits.Processes = memory, processes
			if err := prepare(l, c); err != nil {
				t.Fatal(err)
			}
			answer := ""
			l.programs["sh"] = func(p *process) error {
				answer = command(l, p)
				return nil
			}
			if err := c.Run(l.host); err != nil {
				t.Fatalf("%s: %v", lines[0], err)
			}
			return answer
		}

		got := []string{
			lines[0],
			ask(func(l *toy, p *process) string { return "ps " + numbered(p.ps()) }),
			ask(func(l *toy, p *process) string { return "hostps " + numbered(l.host.ps()) }),
			ask(func(l *toy, p *process) string { return "ls " + orDash(p.ls("/")) }),
			ask(func(l *toy, p *process) string { return "lsold " + orDash(p.ls("/old")) }),
			ask(func(l *toy, p *process) string {
				_ = p.SetHostname("hacked")
				return "rename " + *l.host.hostname
			}),
			ask(func(l *toy, p *process) string {
				run := 1
				for range 1000 {
					if _, err := p.fork("copy"); err == nil {
						run++
					}
				}
				return fmt.Sprintf("fork %d %d", run, len(l.host.ps()))
			}),
			ask(func(l *toy, p *process) string {
				for range 1000 {
					if p.use(1) != nil {
						break
					}
				}
				return "take " + strconv.Itoa(p.memoryMB)
			}),
			ask(func(l *toy, p *process) string {
				p.deleteEverything()
				letter, image := "there", "-"
				if _, err := l.host.read("/home/me/letter"); err != nil {
					letter = "gone"
				}
				if version == 3 {
					names := map[string]bool{}
					for _, file := range (folder{l.disk, "/lab/images"}).list() {
						if path.Base(file) != keep {
							names[path.Base(file)] = true
						}
					}
					image = strconv.Itoa(len(names))
				}
				return "wipe " + letter + " " + image
			}),
		}
		if !slices.Equal(got, lines) {
			t.Errorf("the page says\n%s\nand the code says\n%s", block, strings.Join(got, "\n"))
		}
	}
	if cases < 10 {
		t.Fatalf("only %d cases", cases)
	}
}

// pageComputer is the toy Linux with the two other programs of the page.
func pageComputer() *toy {
	l := newToy()
	for _, other := range []struct {
		number int
		name   string
	}{{812, "db"}, {977, "web"}} {
		p := *l.host
		p.name = other.name
		l.next = other.number - 1
		l.join(&p)
	}
	l.next = 4311 // the shell of the host has this number, the next one is 4312
	return l
}

// numbered is a list of processes in the order of their numbers, as the page has it.
func numbered(list []string) string {
	number := func(s string) int {
		n, _ := strconv.Atoi(strings.Fields(s)[0])
		return n
	}
	slices.SortFunc(list, func(a, b string) int { return number(a) - number(b) })
	for i := range list {
		list[i] = strings.Replace(list[i], " ", ":", 1)
	}
	return orDash(list)
}

func orDash(list []string) string {
	if len(list) == 0 {
		return "-"
	}
	return strings.Join(list, " ")
}
