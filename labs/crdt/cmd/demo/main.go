// The same story with every version of the shopping list.
//
//	go run ./cmd/demo
package main

import (
	"fmt"
	"strings"

	"github.com/pushkar1005/system-design-labs/labs/crdt/pkg/counter"
	"github.com/pushkar1005/system-design-labs/labs/crdt/pkg/versions"
)

var about = map[string]string{
	"v0": "a plain set",
	"v1": "removed items are remembered",
	"v2": "every add has a tag, and a remove crosses out tags",
	"v3": "removed tags are deleted, and a number says what was seen",
}

func main() {
	for _, version := range versions.All {
		fmt.Printf("%s  %s\n", version.Name, about[version.Name])
		p := version.Open()

		p.Add("ana", "milk")
		p.Add("ana", "eggs")
		p.Sync("ana", "ben")
		show(p, "Ana adds milk and eggs, and they sync")

		p.Remove("ana", "milk")
		show(p, "Ana removes milk")
		p.Sync("ana", "ben")
		show(p, "they sync")

		p.Add("ana", "milk")
		p.Sync("ana", "ben")
		show(p, "next week Ana adds milk again, and they sync")

		p.Remove("ana", "eggs")
		p.Add("ben", "eggs")
		p.Sync("ana", "ben")
		show(p, "Ana removes eggs, Ben adds eggs, and they sync")

		fmt.Printf("  entries on a phone after a year of milk: %d\n\n", yearOfMilk(version.Open()))
	}
	count()
}

func show(p versions.Phones, what string) {
	fmt.Printf("  %-48s ana: %-10s ben: %s\n", what,
		strings.Join(p.Items("ana"), " "), strings.Join(p.Items("ben"), " "))
}

// yearOfMilk puts milk on the list and takes it off again, 52 times.
func yearOfMilk(p versions.Phones) int {
	for week := 0; week < 52; week++ {
		p.Add("ana", "milk")
		p.Sync("ana", "ben")
		p.Remove("ana", "milk")
		p.Sync("ana", "ben")
	}
	return p.Size("ben")
}

// count shows the same idea for a counter.
func count() {
	ana, ben := counter.New(), counter.New()
	ana.Add("ana", 3)
	ben.Add("ben", 2)
	for range 3 {
		ana.Merge(ben)
		ben.Merge(ana)
	}
	fmt.Println("counter  Ana counts 3, Ben counts 2, and they sync three times")
	fmt.Printf("  ana: %d, ben: %d\n", ana.Total(), ben.Total())
}
