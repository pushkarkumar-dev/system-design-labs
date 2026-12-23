// The same accidents with every version of the coordinator.
//
//	go run ./cmd/demo
package main

import (
	"fmt"

	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/versions"
)

func main() {
	fmt.Println("An order for 40: one item from the stock, the money from the card, one parcel.")
	for _, story := range versions.Stories {
		fmt.Printf("\n%s\n", story.Name)
		for _, version := range versions.All {
			w := versions.New(version)
			state := story.Play(w)
			fmt.Printf("  %s  %-14s  %s\n", version, state, w.Shops)
		}
	}

	last := versions.Stories[7]
	w := versions.New("v3")
	last.Play(w)
	fmt.Printf("\nThe log of v3 when %s:\n", last.Name)
	for _, line := range w.Log() {
		fmt.Println(" ", line)
	}
}
