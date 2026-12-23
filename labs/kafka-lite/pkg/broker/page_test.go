package broker

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

// The page of this lab runs a small copy of the log in the browser. The file
// page_cases.txt has what that copy was asked and what it answered. Here the
// real log is asked the same, in the same order and at the same time.
//
// "node tools/labs_check.mjs kafka-lite --write" makes the file.
func TestPage_TheCopyInTheBrowserGivesTheSameAnswers(t *testing.T) {
	text, err := os.ReadFile("testdata/page_cases.txt")
	must(t, err)
	cases := strings.Split(string(text), "\n\n")[1:]
	if len(cases) < 20 {
		t.Fatalf("only %d cases", len(cases))
	}
	for _, lines := range cases {
		name, rest, _ := strings.Cut(lines, "\n")
		t.Run(name, func(t *testing.T) { replay(t, name, strings.Split(strings.TrimSpace(rest), "\n")) })
	}
}

func replay(t *testing.T, name string, lines []string) {
	p := &asked{
		t:       t,
		version: int(name[len("case v")] - '0'),
		dir:     t.TempDir(),
		now:     time.UnixMilli(0),
		ids:     map[string]string{},
	}
	for i, line := range lines {
		question, want, _ := strings.Cut(line, " = ")
		words := strings.Fields(question)
		if got := p.answer(words[0], words[1:]); got != want {
			t.Fatalf("line %d, %q: the page says %q, the real log %q", i+3, question, want, got)
		}
	}
}

// asked is the log that gets the questions: one of v0 to v2, or the broker.
type asked struct {
	t       *testing.T
	version int
	dir     string
	sizes   Sizes
	log     Log
	broker  *Broker
	now     time.Time
	ids     map[string]string // "m1": the ID that the broker gave
}

func (p *asked) open() {
	switch p.version {
	case 0:
		p.log = NewMemLog()
	case 1:
		p.log = openV1(p.t, filepath.Join(p.dir, "log"), p.sizes.FlushEvery)
	case 2:
		p.log = openV2(p.t, p.dir, p.sizes)
	default:
		b, err := OpenBroker(p.dir, Config{p.sizes, 2, 3 * time.Second, func() time.Time { return p.now }})
		must(p.t, err)
		p.t.Cleanup(func() { b.Close() })
		p.broker = b
	}
}

// files are the files that a pulled plug can tear.
func (p *asked) files() []*FileLog {
	switch log := p.log.(type) {
	case *FileLog:
		return []*FileLog{log}
	case *SegmentLog:
		return []*FileLog{log.last().FileLog}
	}
	var all []*FileLog
	if p.broker != nil {
		for _, log := range p.broker.logs {
			all = append(all, log.last().FileLog)
		}
	}
	return all
}

func (p *asked) answer(question string, args []string) string {
	n := func(i int) int64 {
		v, err := strconv.ParseInt(args[i], 10, 64)
		must(p.t, err)
		return v
	}
	switch question {
	case "sizes":
		p.sizes = Sizes{n(0), n(1), n(2)}
		p.open()
		return ""
	case "at":
		p.now = time.UnixMilli(n(0))
		return ""
	case "kill", "plug":
		if question == "plug" {
			for _, file := range p.files() {
				pullThePlug(p.t, file)
			}
		}
		p.open() // without a Close
		if p.version == 3 {
			return ""
		}
		return fmt.Sprint(p.log.End())
	}
	if p.version == 3 {
		return p.askBroker(question, args, n)
	}
	switch question {
	case "append":
		offset, err := p.log.Append([]byte(args[0]))
		must(p.t, err)
		return fmt.Sprint(offset)
	case "read":
		return texts(p.log.Read(n(0), int(n(1))))
	case "find":
		_, err := p.log.Read(n(0), 1)
		must(p.t, err)
		file, ok := p.log.(*FileLog)
		if !ok {
			log := p.log.(*SegmentLog)
			file = log.files[log.fileOf(n(0))].FileLog
		}
		return fmt.Sprint(file.base, file.skipped)
	case "flushed":
		return fmt.Sprint(p.log.(interface{ Flushed() int64 }).Flushed())
	case "drop":
		log := p.log.(*SegmentLog)
		must(p.t, log.DropBefore(n(0)))
		var names []string
		for _, file := range log.files {
			names = append(names, fmt.Sprint(file.base))
		}
		return strings.Join(names, " ")
	}
	p.t.Fatalf("unknown question %q", question)
	return ""
}

func (p *asked) askBroker(question string, args []string, n func(int) int64) string {
	b := p.broker
	switch question {
	case "append":
		offset, err := b.Produce("orders", int(n(0)), []byte(args[1]))
		must(p.t, err)
		return fmt.Sprint(offset)
	case "read":
		return texts(b.Consume("orders", int(n(0)), n(1), int(n(2))))
	case "end":
		end, err := b.LogLength("orders", int(n(0)))
		must(p.t, err)
		return fmt.Sprint(end)
	case "place":
		place, err := b.FetchOffset("mail", "orders", int(n(0)))
		must(p.t, err)
		return fmt.Sprint(place)
	case "join":
		p.ids[args[0]] = join(p.t, b, "mail")
		return ""
	case "beat":
		if b.Heartbeat("mail", p.ids[args[0]]) != nil {
			return "no"
		}
		return "yes"
	case "mine":
		mine, _ := b.Assignment("mail", p.ids[args[0]])
		if len(mine) == 0 {
			return "none"
		}
		return strings.Trim(fmt.Sprint(mine), "[]")
	case "save":
		err := b.CommitOffset(p.ids[args[0]], Place{"mail", "orders", int(n(1)), n(2)})
		if errors.Is(err, ErrNotOwner) {
			return "not yours"
		}
		must(p.t, err)
		return "ok"
	}
	p.t.Fatalf("unknown question %q", question)
	return ""
}

func texts(msgs []Message, err error) string {
	if err != nil {
		return "no such number"
	}
	if len(msgs) == 0 {
		return "nothing"
	}
	var all []string
	for _, m := range msgs {
		all = append(all, string(m.Payload))
	}
	return strings.Join(all, " ")
}
