package ring

import (
	"encoding/json"
	"os"
	"slices"
	"strings"
	"testing"
)

// play is one accident on the page of this lab, and what the page says about it.
type play struct {
	Version, Marks, Copies int
	Servers                []string
	Harm                   string
	Joins                  string   // the new server
	Dies                   []string // the servers that crash
	Order                  []string // the order in which a second app hears of the servers
	Missing                int
	Owners                 []string // for every key, after the accident
}

func (p play) router() Router {
	switch p.Version {
	case 0:
		return NewRemainder()
	case 1:
		return NewRing()
	case 2:
		return NewVNodeRing(p.Marks)
	}
	return NewCopyRing(p.Marks, p.Copies)
}

// The page has a ring of its own, in JavaScript. It must say the same as this one.
// testdata/page.json is made by: node tools/labs_check.mjs consistent-hashing --write
func TestThePageDoesTheSame(t *testing.T) {
	data, err := os.ReadFile("testdata/page.json")
	if err != nil {
		t.Fatal(err)
	}
	var page struct {
		Keys   []string
		Hashes map[string]uint32
		Plays  []play
	}
	if err := json.Unmarshal(data, &page); err != nil {
		t.Fatal(err)
	}
	for text, want := range page.Hashes {
		if got := Hash(text); got != want {
			t.Errorf("Hash(%q) is %d, the page says %d", text, got, want)
		}
	}
	for _, p := range page.Plays {
		c := NewCluster(with(p.router(), p.Servers...))
		for _, name := range p.Servers {
			c.Join(Node{Name: name})
		}
		for _, key := range page.Keys {
			c.Put(key)
		}
		asking := c // who looks for the keys
		if p.Joins != "" {
			c.Join(Node{Name: p.Joins})
		}
		for _, name := range p.Dies {
			c.Crash(name)
		}
		if len(p.Order) > 0 {
			asking = &Cluster{ring: with(p.router(), p.Order...), data: c.data}
		}
		if got := asking.Missing(page.Keys); got != p.Missing {
			t.Errorf("v%d, %d marks, %d copies, %d servers, %s: %d keys not found, the page says %d",
				p.Version, p.Marks, p.Copies, len(p.Servers), p.Harm, got, p.Missing)
		}
		got := []string{}
		for _, key := range page.Keys {
			got = append(got, strings.Join(owners(c.ring, key), " "))
		}
		if !slices.Equal(got, p.Owners) {
			t.Errorf("v%d, %d marks, %d copies, %d servers, %s: the page has other owners",
				p.Version, p.Marks, p.Copies, len(p.Servers), p.Harm)
		}
	}
	if len(page.Plays) < 50 {
		t.Errorf("only %d accidents in the file", len(page.Plays))
	}
}
