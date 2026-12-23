package stream

import (
	"fmt"
	"math/rand/v2"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
)

// short writes results as "12:00 2x30": the window from 12:00 has 2 events with
// the sum 30.
func short(results []Result) string {
	var all []string
	for _, r := range results {
		text := fmt.Sprintf("%s %dx%d", r.Start.Format("15:04:05"), r.Count, r.Sum)
		all = append(all, strings.Replace(text, ":00 ", " ", 1))
	}
	return strings.Join(all, ", ")
}

func expect(t *testing.T, got []Result, want string) {
	t.Helper()
	if short(got) != want {
		t.Fatalf("got  %s\nwant %s", short(got), want)
	}
}

func event(happened string, value int64) Event {
	return Event{clock(happened), "shop", value}
}

// ── v0 ──────────────────────────────────────────────────────────────────────

func TestV0_ASlowEventLandsInTheWrongMinute(t *testing.T) {
	w := NewArrivalWindows(time.Minute)
	var ended []Result
	for _, a := range Example {
		ended = append(ended, w.Add(a.Event, a.At)...)
	}
	// 40 belongs to 12:00, 60 to 12:01, and 80 to 12:00
	expect(t, ended, "12:00 2x30, 12:01 3x120, 12:02 3x210")
}

func TestV0_ReadAgainLaterTheSumsAreDifferent(t *testing.T) {
	w := NewArrivalWindows(time.Minute)
	for _, a := range Example {
		w.Add(a.Event, clock("18:30:00"))
	}
	expect(t, w.Tick(clock("18:31:00")), "18:30 9x450")
}

func TestV0_TheClockClosesAWindowWithoutAnEvent(t *testing.T) {
	w := NewArrivalWindows(time.Minute)
	w.Add(event("12:00:10", 10), clock("12:00:10"))
	expect(t, w.Tick(clock("12:00:59")), "")
	expect(t, w.Tick(clock("12:01:00")), "12:00 1x10")
	expect(t, w.Tick(clock("12:02:00")), "")
}

// ── v1 ──────────────────────────────────────────────────────────────────────

func addAll(add func(Event) ([]Result, bool), events ...Event) (ended []Result, late []int64) {
	for _, e := range events {
		r, tooLate := add(e)
		ended = append(ended, r...)
		if tooLate {
			late = append(late, e.Value)
		}
	}
	return ended, late
}

func example() (events []Event) {
	for _, a := range Example {
		events = append(events, a.Event)
	}
	return events
}

func TestV1_TheMinuteIsRightButTwoSecondsAreTooLate(t *testing.T) {
	ended, late := addAll(NewEventWindows(time.Minute).Add, example()...)
	expect(t, ended, "12:00 2x30, 12:01 3x140, 12:02 1x70")
	if !slices.Equal(late, []int64{40, 80}) {
		t.Errorf("late: %v, want 40 and 80", late)
	}
}

func TestV1_AWindowEndsBeforeTheNextMinute(t *testing.T) {
	w := NewEventWindows(time.Minute)
	ended, _ := addAll(w.Add, event("12:00:00", 1), event("12:00:59", 2))
	expect(t, ended, "")
	ended, _ = addAll(w.Add, event("12:01:00", 4))
	expect(t, ended, "12:00 2x3")
}

func TestV1_InsideAWindowTheOrderDoesNotMatter(t *testing.T) {
	ended, late := addAll(NewEventWindows(time.Minute).Add,
		event("12:00:50", 1), event("12:00:05", 2), event("12:00:30", 4), event("12:01:00", 8))
	expect(t, ended, "12:00 3x7")
	if late != nil {
		t.Errorf("late: %v", late)
	}
}

func TestV1_AnEmptyYearHasNoResults(t *testing.T) {
	w := NewEventWindows(time.Second)
	begin := time.Now()
	ended, _ := addAll(w.Add, event("12:00:00", 1), Event{clock("12:00:00").AddDate(3, 0, 0), "shop", 2})
	expect(t, ended, "12:00 1x1")
	if took := time.Since(begin); took > time.Second {
		t.Errorf("a jump of three years took %v", took)
	}
}

func TestV1_EveryKeyHasItsOwnSum(t *testing.T) {
	ended, _ := addAll(NewEventWindows(time.Minute).Add,
		Event{clock("12:00:01"), "tea", 1}, Event{clock("12:00:02"), "coffee", 2},
		Event{clock("12:00:03"), "tea", 4}, event("12:01:00", 8))
	if len(ended) != 2 || ended[0].Key != "coffee" || ended[0].Sum != 2 || ended[1].Key != "tea" || ended[1].Sum != 5 {
		t.Errorf("got %+v", ended)
	}
}

// ── v2 ──────────────────────────────────────────────────────────────────────

var fiveSeconds = Settings{Size: time.Minute, Step: time.Minute, Lag: 5 * time.Second}

func TestV2_ItWaitsForSlowEvents(t *testing.T) {
	ended, late := addAll(NewWindows(fiveSeconds).Add, example()...)
	expect(t, ended, "12:00 3x70, 12:01 3x140, 12:02 1x70")
	if !slices.Equal(late, []int64{80}) {
		t.Errorf("late: %v, want 80", late)
	}
}

func TestV2_AWindowClosesWithTheFirstEventAfterTheLag(t *testing.T) {
	w := NewWindows(fiveSeconds)
	ended, _ := addAll(w.Add, event("12:00:10", 1), event("12:01:00", 2), event("12:01:04", 4))
	expect(t, ended, "")
	ended, late := addAll(w.Add, event("12:00:59", 8)) // 5 seconds behind, and still in time
	expect(t, ended, "")
	if late != nil {
		t.Errorf("late: %v", late)
	}
	ended, _ = addAll(w.Add, event("12:01:05", 16))
	expect(t, ended, "12:00 2x9")
}

// The watermark is at 12:00:25. The event is older, but its window is open.
func TestV2_OlderThanTheWatermarkIsNotTooLate(t *testing.T) {
	w := NewWindows(fiveSeconds)
	_, late := addAll(w.Add, event("12:00:30", 1), event("12:00:24", 2), event("12:00:00", 4))
	if late != nil {
		t.Errorf("late: %v", late)
	}
	ended, _ := addAll(w.Add, event("12:01:05", 8))
	expect(t, ended, "12:00 3x7")
}

func TestV2_WindowsCanOverlap(t *testing.T) {
	w := NewWindows(Settings{Size: 30 * time.Second, Step: 10 * time.Second})
	ended, _ := addAll(w.Add, event("12:00:25", 1), event("12:00:35", 2), event("12:01:30", 4))
	expect(t, ended, "12:00 1x1, 12:00:10 2x3, 12:00:20 2x3, 12:00:30 1x2")
}

// Two of its three windows are closed. It counts in the third.
func TestV2_LateForSomeWindowsIsNotLate(t *testing.T) {
	w := NewWindows(Settings{Size: 30 * time.Second, Step: 10 * time.Second})
	addAll(w.Add, event("12:00:45", 1))
	ended, late := addAll(w.Add, event("12:00:25", 2), event("12:01:00", 4))
	expect(t, ended, "12:00:20 2x3, 12:00:30 1x1")
	if late != nil {
		t.Errorf("late: %v", late)
	}
}

// Slow events, but none of them more than the lag. Then no event is lost, and
// every sum is right.
func TestV2_WithinTheLagNothingIsLost(t *testing.T) {
	for seed := range uint64(40) {
		random := rand.New(rand.NewPCG(seed, 0))
		s := Settings{Size: 30 * time.Second, Step: 10 * time.Second, Lag: 7 * time.Second}
		w := NewWindows(s)
		truth := map[string]int64{}
		got := map[string]int64{}
		name := func(start time.Time, key string) string { return start.Format(time.TimeOnly) + key }
		now := clock("12:00:00")
		for i := range 300 {
			now = now.Add(time.Duration(random.IntN(2000)) * time.Millisecond)
			e := Event{
				Time:  now.Add(-time.Duration(random.IntN(7001)) * time.Millisecond),
				Key:   fmt.Sprint(random.IntN(3)),
				Value: int64(i),
			}
			if i == 299 {
				e.Time = now.Add(time.Hour) // closes everything
			}
			for start := clock("11:59:00"); i < 299 && start.Before(e.Time.Add(1)); start = start.Add(s.Step) {
				if start.Add(s.Size).After(e.Time) {
					truth[name(start, e.Key)] += e.Value
				}
			}
			ended, late := w.Add(e)
			if late {
				t.Fatalf("seed %d: event %d was too late", seed, i)
			}
			for _, r := range ended {
				if _, twice := got[name(r.Start, r.Key)]; twice {
					t.Fatalf("seed %d: two results for %+v", seed, r)
				}
				got[name(r.Start, r.Key)] = r.Sum
			}
		}
		if !reflect.DeepEqual(got, truth) {
			t.Fatalf("seed %d: got %v, want %v", seed, got, truth)
		}
	}
}

func TestV2_SettingsThatMakeNoSense(t *testing.T) {
	for _, s := range []Settings{
		{Size: time.Minute},
		{Size: time.Minute, Step: -1},
		{Size: time.Minute, Step: time.Hour},
		{Size: time.Minute, Step: time.Minute, Lag: -1},
	} {
		if s.Check() == nil {
			t.Errorf("%+v was accepted", s)
		}
	}
	if err := fiveSeconds.Check(); err != nil {
		t.Error(err)
	}
}

// Three things that v2 cannot do.
func TestV2_WithoutNewEventsTheLastWindowStaysOpen(t *testing.T) {
	w := NewWindows(fiveSeconds)
	addAll(w.Add, event("12:00:10", 1), event("12:01:04", 2))
	// Hours pass, and no event comes. Nothing here looks at a clock.
	if n := len(w.sums.open); n != 2 {
		t.Errorf("%d windows are open, want 2", n)
	}
}

func TestV2_OneWrongClockClosesEverything(t *testing.T) {
	w := NewWindows(fiveSeconds)
	ended, late := addAll(w.Add, event("12:00:10", 1), event("18:00:00", 2), // this phone is six hours ahead
		event("12:00:20", 4), event("12:00:30", 8))
	expect(t, ended, "12:00 1x1")
	if !slices.Equal(late, []int64{4, 8}) {
		t.Errorf("late: %v, want 4 and 8", late)
	}
}

func TestV2_ACrashTakesTheOpenWindowsAway(t *testing.T) {
	before, _ := addAll(NewWindows(fiveSeconds).Add, example()[:5]...)
	after, _ := addAll(NewWindows(fiveSeconds).Add, example()[5:]...) // starts again, and goes on reading
	expect(t, append(before, after...), "12:00 3x70, 12:01 1x60, 12:02 1x70")
}
