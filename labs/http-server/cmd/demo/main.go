// Every event against every version of the server.
//
//	go run ./cmd/demo
//
// To keep it short, a client has half a second for its head. The real server
// gives it five.
package main

import (
	"fmt"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/trouble"
)

func main() {
	times := trouble.Real
	times.Limits.HeadTime = 500 * time.Millisecond
	times.Slow = 400 * time.Millisecond
	times.Patience = 2 * time.Second
	for _, event := range trouble.Events {
		fmt.Println(event.Name)
		for _, version := range trouble.Versions {
			fmt.Printf("  %s  %s\n", version.Name, event.Try(version, times))
		}
		fmt.Println()
	}
}
