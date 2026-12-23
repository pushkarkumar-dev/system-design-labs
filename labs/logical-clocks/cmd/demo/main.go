// The same story with every version of the clock.
//
//	go run ./cmd/demo
package main

import (
	"fmt"

	"dev.pushkar/logical-clocks/pkg/versions"
)

var about = map[string]string{
	"v0": "the clock on the wall",
	"v1": "one number that counts events",
	"v2": "one number for every machine",
	"v3": "the time, and a small counter",
}

func main() {
	for _, version := range versions.All {
		fmt.Printf("%s  %s\n", version.Name, about[version.Name])

		// 12:00:00 on some day, and Ben's clock is five seconds slow
		time := &versions.Time{Now: 1_800_000_000_000, Ahead: map[string]int64{"ben": -5_000}}
		m := version.Open(time)

		arrive := m.Send("ana", "Ana asks: lunch?")
		time.Now += 30
		m.Event("cem", "Cem writes: hello")
		time.Now += 30
		check(arrive("ben", "Ben reads what Ana asked"))
		time.Now += 30
		m.Event("ben", "Ben answers: yes")

		fmt.Println("  the log, sorted by the stamps:")
		for _, line := range m.Log() {
			fmt.Printf("    %-28s %s\n", line.Stamp, line.What)
		}
		fmt.Printf("  Ana asked %s Ben answered\n", m.Compare("Ana asks: lunch?", "Ben answers: yes"))
		fmt.Printf("  Ana asked %s Cem wrote\n", m.Compare("Ana asks: lunch?", "Cem writes: hello"))

		time.Ahead["ana"] = 365 * 24 * 3_600_000
		arrive = m.Send("ana", "Ana writes with a clock that is a year fast")
		if err := arrive("ben", "Ben reads it"); err != nil {
			fmt.Println("  refused:", err)
		} else {
			m.Event("ben", "Ben's next line")
			log := m.Log()
			fmt.Println("  Ana's clock is a year fast now. The last line of the log:", log[len(log)-1].What)
		}
		fmt.Println()
	}
}

func check(err error) {
	if err != nil {
		panic(err)
	}
}
