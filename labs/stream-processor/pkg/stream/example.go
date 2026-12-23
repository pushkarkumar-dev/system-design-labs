package stream

import "time"

// Arrival is an event with the time at which it reached the processor.
type Arrival struct {
	Event
	At time.Time
}

// Example is the same input for all versions: nine sales in three minutes. Two
// of them were on their way for four seconds, and one for nearly two minutes.
// The demo and the tests use it.
var Example = []Arrival{
	sale(10, "12:00:10", "12:00:10"),
	sale(20, "12:00:40", "12:00:40"),
	sale(30, "12:01:01", "12:01:01"),
	sale(40, "12:00:58", "12:01:02"), // slow
	sale(50, "12:01:10", "12:01:10"),
	sale(60, "12:01:59", "12:02:03"), // slow
	sale(70, "12:02:10", "12:02:10"),
	sale(80, "12:00:30", "12:02:20"), // very slow
	sale(90, "12:03:06", "12:03:06"),
}

func sale(value int64, happened, arrived string) Arrival {
	return Arrival{Event{clock(happened), "shop", value}, clock(arrived)}
}

func clock(s string) time.Time {
	t, err := time.Parse(time.TimeOnly, s)
	if err != nil {
		panic(err)
	}
	return t.AddDate(2026, 0, 0)
}
