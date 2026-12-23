// The website of a shop asks its stock room, which is another machine. The demo
// does the same things to all four versions and prints what came out.
//
//	go run ./cmd/demo
package main

import (
	"fmt"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/trouble"
)

func main() {
	trouble.ServeIfChild() // the last try needs a server that may die
	const patience = 500 * time.Millisecond

	for _, v := range trouble.Versions {
		fmt.Println(v.Name)
		say := func(what, result string) { fmt.Printf("  %-34s %s\n", what, result) }

		say("how much tea is there?", trouble.Lumps(v, 4096))
		say("the same, in lumps of 10 bytes", trouble.Lumps(v, 10))
		say("a quick call behind a slow one", trouble.SlowFirst(v, patience))
		server, next := trouble.GiveUp(v, patience)
		say("a caller gives up: the server", server)
		say("  the next one asks for milk", next)
		caller, other := trouble.Panic(v)
		say("a function panics: its caller", caller)
		say("  somebody else asks for tea", other)
		fmt.Println()
	}
}
