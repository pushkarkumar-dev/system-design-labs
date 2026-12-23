// How long does one hash take, and how much memory does it need (B/op)?
//
//	go test -run '^$' -bench . -benchmem ./...
package bench_test

import (
	"bytes"
	"fmt"
	"sync"
	"testing"

	"dev.pushkar/password-hashing/pkg/passwords"
)

func hash(b *testing.B, h passwords.Hasher) {
	for range b.N {
		if _, err := h.Hash("correct horse battery staple"); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkFast(b *testing.B) { hash(b, passwords.Fast{}) }

// One more is twice the work: 14 takes 16 times as long as 10.
func BenchmarkBcrypt(b *testing.B) {
	for cost := 10; cost <= 14; cost++ {
		b.Run(fmt.Sprint("cost-", cost), func(b *testing.B) { hash(b, passwords.Bcrypt{Cost: cost}) })
	}
}

func BenchmarkArgon2id(b *testing.B) {
	for name, h := range map[string]passwords.Argon2id{
		"64MiB-3passes-4lanes": passwords.Recommended,                    // RFC 9106, second choice
		"46MiB-1pass-1lane":    {Memory: 46 * 1024, Passes: 1, Lanes: 1}, // OWASP
		"19MiB-2passes-1lane":  {Memory: 19 * 1024, Passes: 2, Lanes: 1}, // OWASP
	} {
		b.Run(name, func(b *testing.B) { hash(b, h) })
	}
}

func BenchmarkPeppered(b *testing.B) {
	h, err := passwords.NewPeppered(passwords.Recommended, map[int][]byte{1: bytes.Repeat([]byte{'a'}, 32)})
	if err != nil {
		b.Fatal(err)
	}
	hash(b, h)
}

// 100 people log in at the same moment. One op is the time until the last one is in.
func BenchmarkRush(b *testing.B) {
	row, err := passwords.Recommended.Hash("sunshine")
	if err != nil {
		b.Fatal(err)
	}
	for _, places := range []int{1, 2, 4, 8, 16} {
		b.Run(fmt.Sprint("places-", places), func(b *testing.B) {
			line := passwords.NewLine(passwords.Recommended, places)
			for range b.N {
				var all sync.WaitGroup
				for range 100 {
					all.Add(1)
					go func() {
						defer all.Done()
						line.Check("sunshine", row)
					}()
				}
				all.Wait()
			}
		})
	}
}
