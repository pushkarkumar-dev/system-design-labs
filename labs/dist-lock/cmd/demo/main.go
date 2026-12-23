// The same accidents with every version of the lock.
//
//	go run ./cmd/demo
//
// v3 needs a Redis. The demo brings a small one along, inside this program.
package main

import (
	"fmt"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/dist-lock/pkg/versions"
)

var about = map[string]string{
	"v0": "a plain lock",
	"v1": "a lock for 5 seconds",
	"v2": "a lock with a number, and the database checks it",
	"v3": "the lock and the counter are in Redis",
}

func main() {
	fmt.Print("There is 100 in the account. Ana takes 10, Ben takes 20.\n\n")
	for _, version := range versions.All {
		fmt.Printf("%s  %s\n", version.Name, about[version.Name])
		crash(version.Open())
		pause(version.Open())
		restart(version.Open())
		fmt.Println()
	}
}

func crash(b versions.Bank) {
	defer b.Close()
	b.Acquire("ana")
	b.Sleep(time.Minute)
	fmt.Printf("  Ana crashes with the lock. A minute later Ben gets it: %v\n", b.Acquire("ben"))
}

func pause(b versions.Bank) {
	defer b.Close()
	b.Acquire("ana")
	ana, _ := b.Read("ana")
	b.Sleep(6 * time.Second)
	fmt.Print("  Ana reads the balance and stands still for 6 seconds. ")
	if b.Acquire("ben") {
		ben, _ := b.Read("ben")
		b.Save("ben", ben-20)
		b.Release("ben")
		fmt.Printf("Ben saves %d. ", b.Balance())
	} else {
		fmt.Print("Ben has to wait. ")
	}
	err := b.Save("ana", ana-10)
	fmt.Printf("Ana saves, and the balance is %d%s\n", b.Balance(), why(err))
}

func restart(b versions.Bank) {
	defer b.Close()
	b.Acquire("ana")
	b.Release("ana")
	b.Acquire("ana")
	ana, _ := b.Read("ana")
	b.Restart()
	fmt.Print("  The lock server starts again while Ana has the lock. ")
	if b.Acquire("ben") {
		ben, err := b.Read("ben")
		if err == nil {
			err = b.Save("ben", ben-20)
		}
		fmt.Printf("Ben gets it too, and the balance is %d%s. ", b.Balance(), why(err))
	} else {
		fmt.Print("Ben has to wait. ")
	}
	err := b.Save("ana", ana-10)
	fmt.Printf("Ana saves, and the balance is %d%s\n", b.Balance(), why(err))
}

func why(err error) string {
	if err == nil {
		return ""
	}
	return " (" + err.Error() + ")"
}
