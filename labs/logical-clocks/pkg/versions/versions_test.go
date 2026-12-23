package versions

import (
	"fmt"
	"math/rand/v2"
	"strings"
	"testing"
)

const noon = 1_800_000_000_000 // some day in 2027

func start() *Time {
	return &Time{Now: noon, Ahead: map[string]int64{}}
}

// The same story with every version. `want` is the sorted log.
func TestTheSameStoryWithEveryVersion(t *testing.T) {
	question := func(m Machines, time *Time) error {
		arrive := m.Send("ana", "Ana asks")
		time.Now += 20
		if err := arrive("ben", "Ben reads"); err != nil {
			return err
		}
		time.Now += 20
		m.Event("ben", "Ben answers")
		return nil
	}
	right := "Ana asks, Ben reads, Ben answers"
	stories := []struct {
		name string
		play func(m Machines, time *Time) error
		want map[string]string
	}{
		{
			"all clocks are right",
			question,
			map[string]string{"v0": right, "v1": right, "v2": right, "v3": right},
		},
		{
			"Ben's clock is five seconds slow",
			func(m Machines, time *Time) error {
				time.Ahead["ben"] = -5_000
				return question(m, time)
			},
			map[string]string{"v0": "Ben reads, Ben answers, Ana asks", "v1": right, "v2": right, "v3": right},
		},
		{
			"Ana's clock is five seconds fast",
			func(m Machines, time *Time) error {
				time.Ahead["ana"] = 5_000
				return question(m, time)
			},
			map[string]string{"v0": "Ben reads, Ben answers, Ana asks", "v1": right, "v2": right, "v3": right},
		},
		{
			"Ben's clock is set back before he answers",
			func(m Machines, time *Time) error {
				arrive := m.Send("ana", "Ana asks")
				time.Now += 20
				err := arrive("ben", "Ben reads")
				time.Ahead["ben"] = -5_000
				m.Event("ben", "Ben answers")
				return err
			},
			map[string]string{"v0": "Ben answers, Ana asks, Ben reads", "v1": right, "v2": right, "v3": right},
		},
		{
			"everything happens in one millisecond",
			func(m Machines, time *Time) error {
				err := m.Send("ben", "Ben asks")("ana", "Ana reads")
				m.Event("ana", "Ana answers")
				return err
			},
			// in v0 all three have the same time. The two of Ana look the same
			map[string]string{
				"v0": "Ana answers, Ana reads, Ben asks",
				"v1": "Ben asks, Ana reads, Ana answers",
				"v2": "Ben asks, Ana reads, Ana answers",
				"v3": "Ben asks, Ana reads, Ana answers",
			},
		},
		{
			"Ana's clock is a year fast",
			func(m Machines, time *Time) error {
				time.Ahead["ana"] = 365 * 24 * 3_600_000
				return question(m, time)
			},
			map[string]string{"v0": "Ben reads, Ben answers, Ana asks", "v1": right, "v2": right, "v3": "refused"},
		},
	}
	for _, story := range stories {
		for _, version := range All {
			time := start()
			m := version.Open(time)
			got := "refused"
			if err := story.play(m, time); err == nil {
				got = order(m)
			}
			if want := story.want[version.Name]; got != want {
				t.Errorf("%s, %s: got %q, want %q", story.name, version.Name, got, want)
			}
		}
	}
}

// Ana and Cem write at the same time. Then Ben reads what Ana wrote. Which
// stamps can tell the two cases apart?
func TestWhoCanSayAtTheSameTime(t *testing.T) {
	for _, version := range All {
		time := start()
		m := version.Open(time)
		arrive := m.Send("ana", "Ana writes")
		time.Now += 5
		m.Event("cem", "Cem writes")
		time.Now += 20
		if err := arrive("ben", "Ben reads"); err != nil {
			t.Fatal(err)
		}

		want := Before
		if version.Name == "v2" {
			want = AtTheSameTime
		}
		if got := m.Compare("Ana writes", "Cem writes"); got != want {
			t.Errorf("%s says that Ana wrote %s Cem, want %s", version.Name, got, want)
		}
		if got := m.Compare("Ana writes", "Ben reads"); got != Before {
			t.Errorf("%s says that Ana wrote %s Ben read it", version.Name, got)
		}
	}
}

// Random machines send random messages, and their clocks are wrong and get set
// forward and back. Here the test knows what each machine really knew.
func TestARandomLog(t *testing.T) {
	names := []string{"ana", "ben", "cem", "dia"}
	wrongLogs := map[string]int{}
	for seed := uint64(0); seed < 300; seed++ {
		for _, version := range All {
			random := rand.New(rand.NewPCG(seed, 1))
			time := start()
			m := version.Open(time)

			type message struct {
				arrive func(machine, what string) error
				knew   map[string]bool
			}
			var mail []message
			knows := map[string]map[string]bool{} // for each machine: the events that it knows
			causes := map[string]map[string]bool{}
			var events []string
			happened := func(machine string, also map[string]bool) string {
				what := fmt.Sprintf("event %d", len(events))
				knew := map[string]bool{}
				for _, from := range []map[string]bool{knows[machine], also} {
					for e := range from {
						knew[e] = true
					}
				}
				causes[what] = knew
				knows[machine] = map[string]bool{what: true}
				for e := range knew {
					knows[machine][e] = true
				}
				events = append(events, what)
				return what
			}

			for range 40 {
				machine := names[random.IntN(len(names))]
				time.Now += random.Int64N(30)
				switch random.IntN(5) {
				case 0:
					m.Event(machine, happened(machine, nil))
				case 1, 2:
					arrive := m.Send(machine, happened(machine, nil))
					mail = append(mail, message{arrive, knows[machine]})
				case 3:
					if len(mail) > 0 {
						msg := mail[random.IntN(len(mail))]
						if err := msg.arrive(machine, happened(machine, msg.knew)); err != nil {
							t.Fatal(err)
						}
					}
				case 4:
					time.Ahead[machine] = random.Int64N(20_000) - 10_000
				}
			}

			at := map[string]int{}
			for i, line := range m.Log() {
				at[line.What] = i
			}
			wrong := false
			for _, b := range events {
				for a := range causes[b] {
					wrong = wrong || at[a] > at[b]
				}
				for _, a := range events {
					if version.Name != "v2" || a == b {
						continue
					}
					want := AtTheSameTime
					if causes[b][a] {
						want = Before
					} else if causes[a][b] {
						want = After
					}
					if got := m.Compare(a, b); got != want {
						t.Fatalf("seed %d: v2 says that %s was %s %s, but it was %s", seed, a, got, b, want)
					}
				}
			}
			if wrong {
				wrongLogs[version.Name]++
			}
		}
	}
	if wrongLogs["v0"] == 0 {
		t.Error("v0 sorted everything right, although the clocks were wrong. Then this test shows nothing")
	}
	for _, name := range []string{"v1", "v2", "v3"} {
		if wrongLogs[name] > 0 {
			t.Errorf("%s puts an effect above its cause in %d of 300 logs", name, wrongLogs[name])
		}
	}
	t.Logf("v0 puts an effect above its cause in %d of 300 logs", wrongLogs["v0"])
}

func order(m Machines) string {
	var out []string
	for _, line := range m.Log() {
		out = append(out, line.What)
	}
	return strings.Join(out, ", ")
}
