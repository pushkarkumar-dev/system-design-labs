package cron

import (
	"testing"
	"time"
)

func parse(t *testing.T, text, zone string) When {
	t.Helper()
	loc, err := time.LoadLocation(zone)
	if err != nil {
		t.Fatal(err)
	}
	w, err := Parse(text, loc)
	if err != nil {
		t.Fatal(err)
	}
	return w
}

func at(t *testing.T, text, zone string) time.Time {
	t.Helper()
	loc, err := time.LoadLocation(zone)
	if err != nil {
		t.Fatal(err)
	}
	when, err := time.ParseInLocation("2006-01-02 15:04", text, loc)
	if err != nil {
		t.Fatal(err)
	}
	return when
}

// wantTicks compares the first ticks after a moment with the list, as somebody
// in that zone reads them from the clock on the wall.
func wantTicks(t *testing.T, text, zone, from string, want ...string) {
	t.Helper()
	job := Job{When: parse(t, text, zone), Late: 400 * 24 * time.Hour}
	last := at(t, from, zone)
	for _, w := range want {
		tick, found := job.due(last, last.Add(job.Late))
		if got := tick.In(job.When.zone).Format("Mon 2006-01-02 15:04"); !found || got != w {
			t.Fatalf("%q in %s: got %s, want %s", text, zone, got, w)
		}
		last = tick
	}
}

func TestExpressions(t *testing.T) {
	for _, c := range []struct {
		text string
		want []string // after Friday 2026-05-08 12:00
	}{
		{"* * * * *", []string{"Fri 2026-05-08 12:01", "Fri 2026-05-08 12:02"}},
		{"*/15 * * * *", []string{"Fri 2026-05-08 12:15", "Fri 2026-05-08 12:30", "Fri 2026-05-08 12:45", "Fri 2026-05-08 13:00"}},
		{"0 9 * * 1", []string{"Mon 2026-05-11 09:00", "Mon 2026-05-18 09:00"}},
		{"0 9 * * MON", []string{"Mon 2026-05-11 09:00"}},
		{"0,30 9-10 * * *", []string{"Sat 2026-05-09 09:00", "Sat 2026-05-09 09:30", "Sat 2026-05-09 10:00", "Sat 2026-05-09 10:30", "Sun 2026-05-10 09:00"}},
		{"1-30/5 13 * * *", []string{"Fri 2026-05-08 13:01", "Fri 2026-05-08 13:06", "Fri 2026-05-08 13:11", "Fri 2026-05-08 13:16", "Fri 2026-05-08 13:21", "Fri 2026-05-08 13:26", "Sat 2026-05-09 13:01"}},
		{"50/5 13 * * *", []string{"Fri 2026-05-08 13:50", "Fri 2026-05-08 13:55", "Sat 2026-05-09 13:50"}},
		{"0 0 1 JAN *", []string{"Fri 2027-01-01 00:00"}},
		{"0 0 31 * *", []string{"Sun 2026-05-31 00:00", "Fri 2026-07-31 00:00"}},
	} {
		wantTicks(t, c.text, "UTC", "2026-05-08 12:00", c.want...)
	}
}

func TestSundayHasThreeNames(t *testing.T) {
	for _, text := range []string{"0 9 * * 0", "0 9 * * 7", "0 9 * * sun"} {
		wantTicks(t, text, "UTC", "2026-05-08 12:00", "Sun 2026-05-10 09:00", "Sun 2026-05-17 09:00")
	}
	wantTicks(t, "0 9 * * 5-7", "UTC", "2026-05-08 12:00", "Sat 2026-05-09 09:00", "Sun 2026-05-10 09:00", "Fri 2026-05-15 09:00")
}

// With both day fields, one of them is enough. The old code wanted both.
func TestThe13thAndEveryFriday(t *testing.T) {
	wantTicks(t, "0 9 13 * 5", "UTC", "2026-01-01 00:00",
		"Fri 2026-01-02 09:00", "Fri 2026-01-09 09:00", "Tue 2026-01-13 09:00", "Fri 2026-01-16 09:00")
	// A star in one of them: then only the other one counts.
	wantTicks(t, "0 9 13 * *", "UTC", "2026-01-01 00:00", "Tue 2026-01-13 09:00", "Fri 2026-02-13 09:00")
}

// Friday the 13th comes three times in 2026. This job runs on 52 Fridays, and on
// nine days that are a 13th but no Friday.
func TestHowOftenInOneYear(t *testing.T) {
	job := Job{When: parse(t, "0 9 13 * 5", "UTC"), Late: 400 * 24 * time.Hour}
	last, end := at(t, "2026-01-01 00:00", "UTC"), at(t, "2027-01-01 00:00", "UTC")
	n := 0
	for {
		tick, found := job.due(last, end)
		if !found {
			break
		}
		last = tick
		n++
	}
	if n != 61 {
		t.Errorf("%d times, want 61", n)
	}
}

func TestSecondsComeFirstWhenThereAreSixFields(t *testing.T) {
	job := Job{When: parse(t, "*/20 * * * * *", "UTC"), Late: time.Hour}
	last := at(t, "2026-05-08 12:00", "UTC")
	for _, want := range []int{20, 40, 0, 20} {
		tick, found := job.due(last, last.Add(time.Minute))
		if !found || tick.Second() != want {
			t.Fatalf("got %v, want second %d", tick, want)
		}
		last = tick
	}
}

// Nine o'clock is nine o'clock where the people are. The old code never came
// back from this question in Los Angeles, New York and Kolkata.
func TestNineOClockEverywhere(t *testing.T) {
	for _, zone := range []string{"UTC", "America/Los_Angeles", "America/New_York", "Europe/Berlin", "Asia/Kolkata", "Asia/Kathmandu", "Australia/Sydney"} {
		wantTicks(t, "0 9 * * 1", zone, "2026-05-08 12:00", "Mon 2026-05-11 09:00", "Mon 2026-05-18 09:00")
		wantTicks(t, "0 * * * *", zone, "2026-05-08 12:10", "Fri 2026-05-08 13:00", "Fri 2026-05-08 14:00")
	}
}

// In spring an hour is missing, in autumn one comes twice. A report at nine
// stays at nine.
func TestTheNightWhenTheClockChanges(t *testing.T) {
	for _, c := range []struct{ zone, spring, autumn string }{ // the days of the change
		{"America/Los_Angeles", "2026-03-08", "2026-11-01"},
		{"Europe/Berlin", "2026-03-29", "2026-10-25"},
		{"Australia/Sydney", "2026-10-04", "2026-04-05"},
	} {
		job := Job{When: parse(t, "0 9 * * *", c.zone), Late: 400 * 24 * time.Hour}
		for _, day := range []string{c.spring, c.autumn} {
			last := at(t, day+" 00:00", c.zone).AddDate(0, 0, -3)
			var hours []float64
			for range 5 {
				tick, _ := job.due(last, last.Add(100*time.Hour))
				if local := tick.In(job.When.zone); local.Hour() != 9 || local.Minute() != 0 {
					t.Errorf("%s: the report comes at %v", c.zone, local)
				}
				hours = append(hours, tick.Sub(last).Hours())
				last = tick
			}
			want := 23.0
			if day == c.autumn {
				want = 25
			}
			if hours[3] != want {
				t.Errorf("%s: %v hours between the report before the change and the one after it, want %v", c.zone, hours[3], want)
			}
		}
	}
	wantTicks(t, "30 2 * * *", "America/Los_Angeles", "2026-03-06 12:00", "Sat 2026-03-07 02:30", "Mon 2026-03-09 02:30")
	wantTicks(t, "30 1 * * *", "America/Los_Angeles", "2026-10-31 00:00", "Sat 2026-10-31 01:30", "Sun 2026-11-01 01:30", "Sun 2026-11-01 01:30", "Mon 2026-11-02 01:30")
}

func TestWrongExpressions(t *testing.T) {
	for _, text := range []string{
		"", "* * * *", "* * * * * * *", "60 * * * *", "* 24 * * *", "* * 0 * *", "* * 32 * *", "* * * 0 *", "* * * 13 *",
		"* * * * 8", "5-1 * * * *", "1--5 * * * *", "99/5 * * * *", "*/0 * * * *", "*/x * * * *", "x * * * *", "MON * * * *",
		"1, * * * *", "* * * * MOON", "-5 * * * *",
	} {
		if _, err := Parse(text, time.UTC); err == nil {
			t.Errorf("%q is accepted", text)
		}
	}
}

func TestAMomentThatNeverComes(t *testing.T) {
	job := Job{When: parse(t, "0 0 30 2 *", "UTC"), Late: 400 * 24 * time.Hour} // 30 February
	last := at(t, "2026-01-01 00:00", "UTC")
	if tick, found := job.due(last, last.Add(job.Late)); found {
		t.Errorf("found %v", tick)
	}
}
