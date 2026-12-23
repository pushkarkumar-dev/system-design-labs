package versions

import (
	"math/rand/v2"
	"strings"
	"testing"
)

// The same story with every version. `want` says what stands on the lists of
// Ana and Ben at the end, one line for each version.
func TestTheSameStoryWithEveryVersion(t *testing.T) {
	stories := []struct {
		name string
		play func(p Phones)
		want map[string]string // version: Ana's list | Ben's list
	}{
		{
			"an add reaches the other phone",
			func(p Phones) {
				p.Add("ana", "milk")
				p.Sync("ana", "ben")
			},
			map[string]string{"v0": "milk | milk", "v1": "milk | milk", "v2": "milk | milk", "v3": "milk | milk"},
		},
		{
			"a remove reaches the other phone",
			func(p Phones) {
				p.Add("ana", "milk")
				p.Sync("ana", "ben")
				p.Remove("ana", "milk")
				p.Sync("ana", "ben")
			},
			map[string]string{"v0": "milk | milk", "v1": " | ", "v2": " | ", "v3": " | "},
		},
		{
			"milk again next week",
			func(p Phones) {
				p.Add("ana", "milk")
				p.Sync("ana", "ben")
				p.Remove("ana", "milk")
				p.Sync("ana", "ben")
				p.Add("ana", "milk")
				p.Sync("ana", "ben")
			},
			map[string]string{"v0": "milk | milk", "v1": " | ", "v2": "milk | milk", "v3": "milk | milk"},
		},
		{
			"Ana removes milk while Ben adds it again",
			func(p Phones) {
				p.Add("ana", "milk")
				p.Sync("ana", "ben")
				p.Remove("ana", "milk")
				p.Add("ben", "milk")
				p.Sync("ana", "ben")
			},
			map[string]string{"v0": "milk | milk", "v1": " | ", "v2": "milk | milk", "v3": "milk | milk"},
		},
		{
			"a letter from before the remove arrives after it",
			func(p Phones) {
				p.Add("ana", "milk")
				old := p.Send("ana", "ben")
				p.Remove("ana", "milk")
				p.Sync("ana", "ben")
				old()
			},
			// in v0 Ben gets the milk that Ana has crossed off, and in the end their lists differ
			map[string]string{"v0": " | milk", "v1": " | ", "v2": " | ", "v3": " | "},
		},
		{
			"Ana removes something that is not on her list yet",
			func(p Phones) {
				p.Add("ben", "eggs")
				p.Remove("ana", "eggs")
				p.Sync("ana", "ben")
			},
			map[string]string{"v0": "eggs | eggs", "v1": "eggs | eggs", "v2": "eggs | eggs", "v3": "eggs | eggs"},
		},
		{
			"Ana's phone comes back from an old backup",
			func(p Phones) {
				p.Add("ana", "milk")
				restore := p.Backup("ana")
				p.Add("ana", "eggs")
				p.Sync("ana", "ben")
				restore()
				p.Add("ana", "bread")
				p.Sync("ana", "ben")
			},
			// the second add of the restored phone has the tag of the eggs again
			map[string]string{
				"v0": "bread eggs milk | bread eggs milk",
				"v1": "bread eggs milk | bread eggs milk",
				"v2": "eggs milk | eggs milk",
				"v3": "bread milk | eggs milk",
			},
		},
	}
	for _, story := range stories {
		for _, version := range All {
			p := version.Open()
			story.play(p)
			got := lists(p, "ana", "ben")
			if want := story.want[version.Name]; got != want {
				t.Errorf("%s, %s: got %q, want %q", story.name, version.Name, got, want)
			}
		}
	}
}

// Milk every week for a year: on the list on Monday, crossed off on Friday.
func TestWhatAYearOfMilkLeavesBehind(t *testing.T) {
	want := map[string]int{
		"v0": 1,   // the milk that always comes back
		"v1": 2,   // milk was added, milk was removed. And nobody got any after week 1
		"v2": 104, // 52 adds, and all of them crossed out
		"v3": 1,   // "I have seen 52 adds of Ana"
	}
	for _, version := range All {
		p := version.Open()
		for week := 0; week < 52; week++ {
			p.Add("ana", "milk")
			p.Sync("ana", "ben")
			p.Remove("ana", "milk")
			p.Sync("ana", "ben")
		}
		if got := p.Size("ben"); got != want[version.Name] {
			t.Errorf("%s keeps %d entries after a year, want %d", version.Name, got, want[version.Name])
		}
	}
}

// Three phones changed something. Now they sync in random orders, and some of
// them more than once. In the end all orders have to give the same list.
func TestTheOrderOfTheSyncsDoesNotMatter(t *testing.T) {
	names := []string{"ana", "ben", "cem"}
	for _, version := range All {
		for seed := uint64(0); seed < 100; seed++ {
			var first string
			for order := uint64(0); order < 10; order++ {
				p := version.Open()
				randomChanges(p, names, rand.New(rand.NewPCG(seed, 1)))
				syncs := rand.New(rand.NewPCG(seed, 100+order))
				for range 8 {
					p.Sync(names[syncs.IntN(3)], names[syncs.IntN(3)])
				}
				everybodyMeets(p, names)
				got := lists(p, names...)
				if first == "" {
					first = got
				}
				if got != first {
					t.Fatalf("%s, seed %d: one order gives %q, another one gives %q", version.Name, seed, first, got)
				}
			}
		}
	}
}

// v3 keeps much less than v2. On every phone and after every step it has to
// show exactly the same items, also when letters come late or twice.
func TestV3ShowsTheSameAsV2(t *testing.T) {
	names := []string{"ana", "ben", "cem", "dia"}
	for seed := uint64(0); seed < 500; seed++ {
		v2, v3 := All[2].Open(), All[3].Open()
		random := rand.New(rand.NewPCG(seed, 2))
		var letters2, letters3 []func()
		for step := 0; step < 60; step++ {
			phone, other := names[random.IntN(4)], names[random.IntN(4)]
			item := items[random.IntN(len(items))]
			switch random.IntN(5) {
			case 0:
				v2.Add(phone, item)
				v3.Add(phone, item)
			case 1:
				v2.Remove(phone, item)
				v3.Remove(phone, item)
			case 2:
				v2.Sync(phone, other)
				v3.Sync(phone, other)
			case 3:
				letters2 = append(letters2, v2.Send(phone, other))
				letters3 = append(letters3, v3.Send(phone, other))
			case 4:
				if len(letters2) > 0 {
					i := random.IntN(len(letters2))
					letters2[i]()
					letters3[i]()
				}
			}
			if a, b := lists(v2, names...), lists(v3, names...); a != b {
				t.Fatalf("seed %d, step %d: v2 shows %q, v3 shows %q", seed, step, a, b)
			}
		}
		everybodyMeets(v3, names)
		for _, name := range names[1:] {
			if a, b := lists(v3, names[0]), lists(v3, name); a != b {
				t.Fatalf("seed %d: everybody has met, but ana has %q and %s has %q", seed, a, name, b)
			}
		}
	}
}

var items = []string{"milk", "eggs", "bread"}

func randomChanges(p Phones, names []string, random *rand.Rand) {
	for range 12 {
		phone, item := names[random.IntN(len(names))], items[random.IntN(len(items))]
		if random.IntN(3) == 0 {
			p.Remove(phone, item)
		} else {
			p.Add(phone, item)
		}
	}
}

// everybodyMeets lets every phone sync with every other one, twice. After that
// everybody has heard everything.
func everybodyMeets(p Phones, names []string) {
	for range 2 {
		for i := range names {
			for j := range i {
				p.Sync(names[i], names[j])
			}
		}
	}
}

func lists(p Phones, names ...string) string {
	var out []string
	for _, name := range names {
		out = append(out, strings.Join(p.Items(name), " "))
	}
	return strings.Join(out, " | ")
}
