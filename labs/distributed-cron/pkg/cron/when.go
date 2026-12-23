package cron

import (
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"
)

// When is the meaning of an expression like "0 9 * * 1": which minutes, hours
// and days are right, on the clocks of one time zone.
type When struct {
	second, minute, hour, day, month, weekday field

	zone *time.Location
	step time.Duration // the time between two moments that can be right
}

// field is one place in the expression, with the numbers that are right there.
type field struct {
	star  bool // it begins with a *
	right [60]bool
}

var (
	months   = []string{"", "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"}
	weekdays = []string{"SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"}
)

// Parse reads five fields: minute, hour, day, month and weekday. With six
// fields, the first one is the second.
func Parse(text string, zone *time.Location) (When, error) {
	w := When{zone: zone, step: time.Second}
	parts := strings.Fields(text)
	if len(parts) == 5 {
		parts = append([]string{"0"}, parts...)
		w.step = time.Minute
	}
	if len(parts) != 6 {
		return When{}, fmt.Errorf("cron: %q has %d fields, want 5 or 6", text, len(parts))
	}
	for i, place := range []struct {
		field     *field
		low, high int
		names     []string
	}{
		{&w.second, 0, 59, nil},
		{&w.minute, 0, 59, nil},
		{&w.hour, 0, 23, nil},
		{&w.day, 1, 31, nil},
		{&w.month, 1, 12, months},
		{&w.weekday, 0, 7, weekdays},
	} {
		if err := place.field.parse(parts[i], place.low, place.high, place.names); err != nil {
			return When{}, fmt.Errorf("cron: %q: %w", text, err)
		}
	}
	if w.weekday.right[7] {
		w.weekday.right[0] = true // Sunday is 0, and also 7
	}
	return w, nil
}

// Matches says if this is a right moment. It looks at the clock on the wall in
// the time zone of the job.
func (w When) Matches(t time.Time) bool {
	t = t.In(w.zone)
	return w.second.right[t.Second()] &&
		w.minute.right[t.Minute()] &&
		w.hour.right[t.Hour()] &&
		w.month.right[t.Month()] &&
		w.dayMatches(t)
}

// dayMatches has the strangest rule of cron. "0 9 13 * 5" is not Friday the
// 13th. When both day fields say something, one of them is enough: this is every
// 13th, and also every Friday.
func (w When) dayMatches(t time.Time) bool {
	day := w.day.right[t.Day()]
	weekday := w.weekday.right[t.Weekday()]
	if w.day.star || w.weekday.star {
		return day && weekday
	}
	return day || weekday
}

// parse reads one field: 5, 1-5, 0,30, */15, 1-30/5 or MON-FRI.
func (f *field) parse(text string, low, high int, names []string) error {
	f.star = strings.HasPrefix(text, "*")
	for part := range strings.SplitSeq(text, ",") {
		span, stepText, hasStep := strings.Cut(part, "/")
		first, last, isRange := strings.Cut(span, "-")

		from, to, step := low, high, 1
		var err error
		if span != "*" {
			if from, err = number(first, names); err != nil {
				return err
			}
			if isRange {
				if to, err = number(last, names); err != nil {
					return err
				}
			} else if !hasStep {
				to = from
			}
		}
		if hasStep {
			if step, err = strconv.Atoi(stepText); err != nil || step < 1 {
				return fmt.Errorf("%q is not a step", part)
			}
		}
		if from < low || to > high || from > to {
			return fmt.Errorf("%q is not inside %d-%d", part, low, high)
		}
		for n := from; n <= to; n += step {
			f.right[n] = true
		}
	}
	return nil
}

func number(text string, names []string) (int, error) {
	if i := slices.Index(names, strings.ToUpper(text)); i >= 0 && text != "" {
		return i, nil
	}
	n, err := strconv.Atoi(text)
	if err != nil {
		return 0, fmt.Errorf("%q is not a number", text)
	}
	return n, nil
}
