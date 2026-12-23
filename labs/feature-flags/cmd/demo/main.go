// The demo releases a broken checkout and takes it back, with each version of
// the client. 500 people use three apps. It jumps over the waiting, so it takes
// no time.
//
//	go run ./cmd/demo
package main

import (
	"context"
	"fmt"
	"log"
	"net/http/httptest"
	"reflect"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/feature-flags/pkg/flags"
)

const (
	people = 500
	name   = "new-checkout"
)

func main() {
	log.SetFlags(0)
	percent := func(p int) func(*flags.Flag) {
		return func(f *flags.Flag) { f.Rules = []flags.Rule{{Percent: p, On: true}} }
	}
	off := func(f *flags.Flag) { f.On, f.Rules = false, nil }
	show("v0, on or off for everybody. Every app asks every 30 seconds", flags.Everybody, false, func(f *flags.Flag) { f.On = true }, off)
	show("v1, a seat for everybody. Every app asks every 30 seconds", flags.For, false, percent(10), off)
	show("v2, a seat for everybody. The server tells every app at once", flags.For, true, percent(10), off)
}

func show(title string, decide func(flags.Flag, flags.User) bool, listens bool, release, takeBack func(*flags.Flag)) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	store, err := flags.Open("", time.Now)
	check(err)
	check(store.Put(flags.Flag{Name: name}, "ana"))
	server := httptest.NewServer(flags.Routes(store))
	defer server.Close()
	defer store.Close()

	apps := make([]*flags.Client, 3)
	for i := range apps {
		apps[i] = flags.NewClient(server.URL, decide)
		check(apps[i].Refresh(ctx))
		if listens {
			go apps[i].Listen(ctx)
		}
	}
	// person i uses app i % 3
	broken := func() (n int) {
		for i := 0; i < people; i++ {
			if apps[i%3].On(name, flags.User{ID: fmt.Sprint("user-", i)}) {
				n++
			}
		}
		return n
	}

	fmt.Println("\n" + title)
	seconds, last := 0, 0 // how many seconds of broken checkout, over all people
	for t := 0; t <= 120; t++ {
		seconds += broken()
		if t == 5 {
			check(store.Edit(name, "ana", release))
		}
		if t == 65 {
			seconds = 0
			fmt.Println("   65 s  ana sees that it is broken, and switches it off")
			check(store.Edit(name, "ana", takeBack))
		}
		for i := range apps {
			if !listens && t%30 == i*10 {
				check(apps[i].Refresh(ctx))
			}
		}
		if listens && (t == 5 || t == 65) {
			arrived(apps, store)
		}
		if n := broken(); n != last {
			fmt.Printf("  %3d s  %3d of %d people have the new checkout\n", t, n, people)
			last = n
		}
	}
	fmt.Printf("  after the switch: %d seconds of broken checkout, over all people\n", seconds)
}

// arrived waits until the change is in every app. That takes a moment, and not a
// round of questions.
func arrived(apps []*flags.Client, store *flags.Store) {
	want, _ := store.Get(name)
	for _, app := range apps {
		for {
			if has, _ := app.Flag(name); reflect.DeepEqual(has, want) {
				break
			}
			time.Sleep(time.Millisecond)
		}
	}
}

func check(err error) {
	if err != nil {
		log.Fatal(err)
	}
}
