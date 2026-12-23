// What does a question cost, and what does a change cost?
//
//	go test -run '^$' -bench . -benchmem .
package flags_bench_test

import (
	"context"
	"fmt"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/feature-flags/pkg/flags"
)

var five = flags.Flag{Name: "five-rules", Rules: []flags.Rule{
	{Users: []string{"ana", "ben", "cleo"}, On: true},
	{Domain: "example.com", On: true},
	{Domain: "example.org", On: true},
	{Users: []string{"mallory"}},
	{Percent: 20, On: true},
}}

func store(b *testing.B) *flags.Store {
	b.Helper()
	s, err := flags.Open("", time.Now)
	if err == nil {
		err = s.Put(five, "ana")
	}
	if err != nil {
		b.Fatal(err)
	}
	b.Cleanup(func() { s.Close() })
	return s
}

// BenchmarkOn is one question in an app: "is it on for this user?" In v1 and v2,
// no rule before the last one fits, so the seat is worked out too.
func BenchmarkOn(b *testing.B) {
	server := httptest.NewServer(flags.Routes(store(b)))
	defer server.Close()
	user := flags.User{ID: "user-1", Email: "user-1@example.net"}
	for _, v := range []struct {
		name   string
		decide func(flags.Flag, flags.User) bool
	}{{"v0-everybody", flags.Everybody}, {"v1-five-rules", flags.For}} {
		client := flags.NewClient(server.URL, v.decide)
		if err := client.Refresh(context.Background()); err != nil {
			b.Fatal(err)
		}
		b.Run(v.name, func(b *testing.B) {
			for i := 0; i < b.N; i++ {
				client.On(five.Name, user)
			}
		})
		b.Run(v.name+"-all-cores", func(b *testing.B) {
			b.RunParallel(func(pb *testing.PB) {
				for pb.Next() {
					client.On(five.Name, user)
				}
			})
		})
	}
}

// BenchmarkChange is one change that goes to many apps. Every app takes it
// before the next one comes.
func BenchmarkChange(b *testing.B) {
	for _, apps := range []int{1, 1000} {
		b.Run(fmt.Sprintf("apps=%d", apps), func(b *testing.B) {
			s := store(b)
			var lines []chan flags.Change
			for i := 0; i < apps; i++ {
				_, line := s.Watch()
				lines = append(lines, line)
			}
			b.ResetTimer()
			for i := 0; i < b.N; i++ {
				if err := s.Edit(five.Name, "ana", func(f *flags.Flag) { f.On = !f.On }); err != nil {
					b.Fatal(err)
				}
				for _, line := range lines {
					<-line
				}
			}
		})
	}
}
