package versions

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"strconv"
	"strings"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/shops"
)

// The page of this lab has its own small saga. It writes down what it does in
// many accidents, and here the real code has to do the same: the same answer, the
// same books in the shops, every call and line in the same order, the same log.
func TestThePageDoesWhatTheCodeDoes(t *testing.T) {
	file, err := os.Open("../../tests/page_cases.txt")
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	cases := 0
	lines := bufio.NewScanner(file)
	lines.Buffer(nil, 1<<20)
	for lines.Scan() {
		line := lines.Text()
		if line == "" || line[0] == '#' {
			continue
		}
		cases++
		setup, _, _ := strings.Cut(line, " | ")
		if got := setup + " | " + play(t, setup); got != line {
			t.Fatalf("the page and the code differ\npage: %s\ncode: %s", line, got)
		}
	}
	if err := lines.Err(); err != nil || cases < 1000 {
		t.Fatalf("read %d cases: %v", cases, err)
	}
}

// play does what one case says, for example
// "v1 do=card:lost-answer undo=- pull=7 again=0".
func play(t *testing.T, setup string) string {
	words := strings.Fields(setup)
	w := New(words[0])
	value := func(i int) string {
		_, v, _ := strings.Cut(words[i], "=")
		return v
	}
	for i, make := range []func(*shops.Shop, ...shops.Trouble){(*shops.Shop).OnDo, (*shops.Shop).OnUndo} {
		if value(i+1) == "-" {
			continue
		}
		for _, part := range strings.Split(value(i+1), "+") {
			name, list, _ := strings.Cut(part, ":")
			for _, shop := range w.All() {
				if shop.Name() != name {
					continue
				}
				for _, trouble := range strings.Split(list, ",") {
					make(shop, shops.Trouble(strings.ReplaceAll(trouble, "-", " ")))
				}
			}
		}
	}
	var pulls []int
	for _, n := range strings.Split(value(3), ",") {
		if at, err := strconv.Atoi(n); err == nil {
			pulls = append(pulls, at)
		}
	}
	next := func() {
		if len(pulls) > 0 {
			w.PullAt, pulls = pulls[0], pulls[1:]
		}
	}
	// A new pull is only set after the one before has happened.
	send := func() shops.State {
		if w.PullAt == 0 {
			next()
		}
		state := w.Order(Order1)
		if state != Crashed {
			return state
		}
		for {
			next()
			before := w.PullAt
			w.Restart()
			// The plug was not pulled again during this restart.
			if before == 0 || w.PullAt != 0 {
				break
			}
		}
		switch {
		case w.version == "v0":
			return Crashed
		case w.State(Order1.ID) == "":
			return "nothing"
		}
		return w.State(Order1.ID)
	}
	state := send()
	if value(4) == "1" {
		state = send()
	}

	var moments, log []string
	for _, m := range w.Moments {
		words := strings.Fields(m)
		short := strings.ToUpper(m[:1])
		if len(words) == 3 {
			short += "u"
		}
		where := words[len(words)-1]
		switch where {
		case "card":
			short += "c"
		default:
			short += where[:1]
		}
		// Before and after of one call or line, with nothing in between, are
		// written as one.
		if n := len(moments); short[0] == 'A' && n > 0 && moments[n-1] == "B"+short[1:] {
			moments[n-1] = short[1:]
		} else {
			moments = append(moments, short)
		}
	}
	for _, text := range w.Log() {
		var e struct{ What, Step, State string }
		if err := json.Unmarshal([]byte(text), &e); err != nil {
			t.Fatal(err)
		}
		switch {
		case e.Step != "":
			e.What += ":" + e.Step
		case e.State != "":
			e.What += ":" + strings.ReplaceAll(e.State, " ", "-")
		}
		log = append(log, e.What)
	}
	if log == nil {
		log = []string{"-"}
	}
	return fmt.Sprintf("%s | %s | %s | %s", state, w.Shops, strings.Join(moments, " "), strings.Join(log, " "))
}
