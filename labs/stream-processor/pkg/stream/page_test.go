package stream

import (
	"bufio"
	"fmt"
	"os"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
)

// pageCase is one block of testdata/page_cases.txt: sales, and what the
// processor on the web page made of them.
type pageCase struct {
	name     string
	version  int
	settings Settings
	batch    int
	dies     []int // calls of the processor at which it crashes
	steps    []string
	want     []string
}

func pageCases(t *testing.T) []*pageCase {
	file, err := os.Open("testdata/page_cases.txt")
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()

	var cases []*pageCase
	var c *pageCase
	lines := bufio.NewScanner(file)
	for lines.Scan() {
		word, rest, _ := strings.Cut(lines.Text(), " ")
		switch word {
		case "case":
			c = &pageCase{name: rest, version: int(rest[1] - '0')}
			cases = append(cases, c)
		case "settings":
			var size, step, lag time.Duration
			fmt.Sscan(rest, (*int64)(&size), (*int64)(&step), (*int64)(&lag), &c.batch)
			c.settings = Settings{size * time.Second, step * time.Second, lag * time.Second}
		case "die":
			n, _ := strconv.Atoi(rest)
			c.dies = append(c.dies, n)
		case "sale", "crash", "end":
			c.steps = append(c.steps, lines.Text())
		case "row", "late", "open":
			c.want = append(c.want, lines.Text())
		}
	}
	if len(cases) < 40 {
		t.Fatalf("%d cases", len(cases))
	}
	return cases
}

func moment(milliseconds string) time.Time {
	ms, err := strconv.ParseInt(milliseconds, 10, 64)
	if err != nil {
		panic(err)
	}
	return clock("12:00:00").Add(time.Duration(ms) * time.Millisecond)
}

// The key of a sale on the page is the shop. Its id is only in the list, so
// that "late" can name it: here it is found again by its time.
func pageSale(line string) (id string, a Arrival) {
	f := strings.Fields(line)
	value, _ := strconv.ParseInt(f[4], 10, 64)
	return f[1], Arrival{Event{moment(f[2]), "shop", value}, moment(f[3])}
}

func rows(word string, results []Result) []string {
	var lines []string
	for _, r := range results {
		start := r.Start.Sub(clock("12:00:00")).Milliseconds()
		lines = append(lines, fmt.Sprintf("%s %d %d %d", word, start, r.Count, r.Sum))
	}
	return lines
}

func (c *pageCase) run(t *testing.T) []string {
	ids := map[time.Time]string{}
	var late []string
	note := func(e Event) { late = append(late, "late "+ids[e.Time]) }
	var ended, open []Result

	if c.version == 3 {
		var tape Tape
		for _, line := range c.steps {
			if strings.HasPrefix(line, "sale") {
				id, a := pageSale(line)
				ids[a.Time] = id
				tape = append(tape, a.Event)
			}
		}
		store, table := fileStore(t), &Table{}
		helper := &crashing{store: store, sink: table}
		calls := 0
		point := func(do func() error) error {
			before := func() {
				calls++
				if slices.Contains(c.dies, calls) {
					panic(crash{})
				}
			}
			before()
			defer before()
			return do()
		}
		p := NewProcessor(c.settings, tape, saves{helper, point}, writes{helper, point}, c.batch)
		for more := true; more; {
			func() {
				defer func() {
					if x := recover(); x != nil && x != any(crash{}) {
						panic(x)
					}
				}()
				more = true
				var err error
				if more, err = p.Step(); err != nil {
					t.Fatal(err)
				}
			}()
		}
		var lost []Event
		ended, lost = table.Rows()
		for _, e := range lost {
			note(e)
		}
		saved, err := store.Load()
		if err != nil {
			t.Fatal(err)
		}
		open = saved.Open
	} else {
		var v0 *ArrivalWindows
		var v1 *EventWindows
		var v2 *Windows
		start := func() {
			v0 = NewArrivalWindows(c.settings.Size)
			v1 = NewEventWindows(c.settings.Size)
			v2 = NewWindows(c.settings)
		}
		start()
		for _, line := range c.steps {
			word, rest, _ := strings.Cut(line, " ")
			if word != "sale" {
				if c.version == 0 {
					ended = append(ended, v0.Tick(moment(rest))...)
				}
				if word == "crash" {
					start()
				}
				continue
			}
			id, a := pageSale(line)
			ids[a.Time] = id
			var results []Result
			var tooLate bool
			switch c.version {
			case 0:
				results = v0.Add(a.Event, a.At)
			case 1:
				results, tooLate = v1.Add(a.Event)
			case 2:
				results, tooLate = v2.Add(a.Event)
			}
			ended = append(ended, results...)
			if tooLate {
				note(a.Event)
			}
		}
		left := []*sums{&v0.sums, &v1.sums, &v2.sums}[c.version]
		open = left.list()
	}
	slices.Sort(late)
	return slices.Concat(rows("row", ended), late, rows("open", open))
}

// saves and writes put a crash before and after each save and each write.
type saves struct {
	*crashing
	point func(func() error) error
}

func (s saves) Save(c Checkpoint) error {
	return s.point(func() error { return s.store.Save(c) })
}

type writes struct {
	*crashing
	point func(func() error) error
}

func (w writes) Write(o Output) error {
	return w.point(func() error { return w.sink.Write(o) })
}

// The same sales into the same version: the same sums, the same open windows,
// and the same sales too late as on the page.
func TestThePageCountsLikeTheCode(t *testing.T) {
	for _, c := range pageCases(t) {
		t.Run(c.name, func(t *testing.T) {
			got := c.run(t)
			if !slices.Equal(got, c.want) {
				t.Errorf("the code says\n%s\nthe page says\n%s",
					strings.Join(got, "\n"), strings.Join(c.want, "\n"))
			}
		})
	}
}
