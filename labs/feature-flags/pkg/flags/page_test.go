package flags

import (
	"encoding/json"
	"fmt"
	"os"
	"slices"
	"testing"
	"time"
)

// The page of this lab has flags of its own, written in JavaScript.
// testdata/page.json holds what they decided. Here the same questions go to the
// code of the lab, and every answer has to be the same.
//
//	node tools/labs_check.mjs feature-flags --write
//
// makes the file again when the page has changed.
type page struct {
	Names []string
	Seats []struct {
		Flag  string
		Seats []int
	}
	Answers []struct {
		Flag      Flag
		Everybody string
		Rules     string
	}
	Story struct {
		Alice     int
		At        []int
		Dark      int
		Both      int
		Everybody int
		Seats     int
	}
	Lines struct {
		Edits []struct {
			Name  string
			On    *bool
			Rules *[]Rule
		}
		First  []Flag
		Before int
		Heard  []Flag
		Taken  int
	}
	Waiting  int
	Ping     int
	Patience int
}

func readPage(t *testing.T) page {
	t.Helper()
	data, err := os.ReadFile("testdata/page.json")
	if err != nil {
		t.Fatal(err)
	}
	var p page
	if err := json.Unmarshal(data, &p); err != nil {
		t.Fatal(err)
	}
	if len(p.Names) < 40 || len(p.Answers) < 5 || len(p.Lines.Edits) < 4 {
		t.Fatal("testdata/page.json has too little in it")
	}
	return p
}

func TestThePageGivesTheSameSeats(t *testing.T) {
	p := readPage(t)
	for _, f := range p.Seats {
		for i, name := range p.Names {
			if got := Seat(name, f.Flag); got != f.Seats[i] {
				t.Errorf("%q in %s: seat %d, and the page says %d", name, f.Flag, got, f.Seats[i])
			}
		}
	}
}

func TestThePageAnswersTheSame(t *testing.T) {
	p := readPage(t)
	for _, a := range p.Answers {
		for i, name := range p.Names {
			user := User{ID: name}
			if got := Everybody(a.Flag, user); got != (a.Everybody[i] == '1') {
				t.Errorf("v0, %+v, %q: %v, and the page says %c", a.Flag, name, got, a.Everybody[i])
			}
			if got := For(a.Flag, user); got != (a.Rules[i] == '1') {
				t.Errorf("v1, %+v, %q: %v, and the page says %c", a.Flag, name, got, a.Rules[i])
			}
		}
	}
}

// The story of the page tells numbers: how many of 500 people have a flag, and
// for how long after the switch. Person i uses app i % 3, as in the demo.
func TestThePageCountsTheSame(t *testing.T) {
	p := readPage(t)
	// seconds after the switch at which app 0, 1 and 2 ask again
	delay := [3]int{25, 5, 15}
	inside := func(flag string, percent int) (n, seconds int) {
		f := Flag{Name: flag, Rules: []Rule{{Percent: percent, On: true}}}
		for i := range 500 {
			if For(f, User{ID: fmt.Sprint("user-", i)}) {
				n++
				seconds += delay[i%3]
			}
		}
		return n, seconds
	}
	for i, percent := range []int{10, 20, 50} {
		if n, _ := inside("new-checkout", percent); n != p.Story.At[i] {
			t.Errorf("at %d percent %d people have it, and the page says %d", percent, n, p.Story.At[i])
		}
	}
	if n, _ := inside("dark-mode", 10); n != p.Story.Dark {
		t.Errorf("%d people have the dark mode, and the page says %d", n, p.Story.Dark)
	}
	if _, seconds := inside("new-checkout", 10); seconds != p.Story.Seats {
		t.Errorf("v1: %d seconds of broken checkout, and the page says %d", seconds, p.Story.Seats)
	}
	if _, seconds := inside("new-checkout", 100); seconds != p.Story.Everybody {
		t.Errorf("v0: %d seconds of broken checkout, and the page says %d", seconds, p.Story.Everybody)
	}
	both := 0
	for i := range 500 {
		user := fmt.Sprint("user-", i)
		if Seat(user, "new-checkout") < 10 && Seat(user, "dark-mode") < 10 {
			both++
		}
	}
	if both != p.Story.Both || Seat("alice", "new-checkout") != p.Story.Alice {
		t.Errorf("%d have both and alice has seat %d, and the page says %d and %d",
			both, Seat("alice", "new-checkout"), p.Story.Both, p.Story.Alice)
	}
}

// same compares what a line says with what the page's line said.
func same(a, b Flag) bool {
	return a.Name == b.Name && a.On == b.On && slices.EqualFunc(a.Rules, b.Rules, func(x, y Rule) bool {
		return x.Percent == y.Percent && x.On == y.On
	})
}

func TestThePagesLineIsTheSame(t *testing.T) {
	p := readPage(t)
	s := open(t, "")
	edit := func(i int) {
		e := p.Lines.Edits[i]
		change := func(f *Flag) {
			if e.On != nil {
				f.On = *e.On
			}
			if e.Rules != nil {
				f.Rules = *e.Rules
			}
		}
		if _, known := s.Get(e.Name); !known {
			flag := Flag{Name: e.Name}
			change(&flag)
			must(t, s.Put(flag, "ana"))
			return
		}
		must(t, s.Edit(e.Name, "ana", change))
	}
	for i := range p.Lines.Before {
		edit(i)
	}

	now, line := s.Watch()
	if !slices.EqualFunc(now, p.Lines.First, same) {
		t.Errorf("the first message has %+v, and the page says %+v", now, p.Lines.First)
	}
	for i := p.Lines.Before; i < len(p.Lines.Edits); i++ {
		edit(i)
	}
	for _, want := range p.Lines.Heard {
		if change := <-line; !same(*change.New, want) {
			t.Errorf("the line says %+v, and the page says %+v", *change.New, want)
		}
	}

	// nobody reads any more: the server hangs up after as many changes as on the page
	for i := range p.Lines.Taken + 1 {
		must(t, s.Edit("new-checkout", "ana", percent(1+i%50)))
	}
	held := 0
	for range line {
		held++
	}
	if held != p.Lines.Taken {
		t.Errorf("the line held %d changes, and on the page it holds %d", held, p.Lines.Taken)
	}
}

func TestThePageWaitsAsLong(t *testing.T) {
	p := readPage(t)
	if waiting != p.Waiting || ping != time.Duration(p.Ping)*time.Second {
		t.Errorf("waiting %d and ping %v, and the page says %d and %d s", waiting, ping, p.Waiting, p.Ping)
	}
	if got := NewClient("", For).patience; got != time.Duration(p.Patience)*time.Second {
		t.Errorf("a client waits %v, and the page says %d s", got, p.Patience)
	}
}
