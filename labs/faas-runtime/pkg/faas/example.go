package faas

import (
	"fmt"
	"math/rand/v2"
	"strconv"
	"time"
)

// Primes is the function that this lab runs. Every call asks for one number:
// is it a prime? With the answer comes a ticket that nobody else should have.
//
// Init tries out all numbers up to the limit, and writes the result into a
// table. That is slow on purpose. After that, a call is one look at the table.
func Primes(limit int) Function {
	return Function{
		Name:     "primes",
		MemoryMB: 128,
		Timeout:  2 * time.Second,
		Init: func() *State {
			prime := make([]byte, limit+1)
			for n := 2; n <= limit; n++ {
				if isPrime(n) {
					prime[n] = 1
				}
			}
			return &State{Prime: prime, Random: newRandom()}
		},
		Handle: func(s *State, input string) string {
			ticket := rand.New(s.Random).Uint32()
			n, err := strconv.Atoi(input)
			switch {
			case input == "hang":
				time.Sleep(time.Hour) // a mistake: it waits for something that never comes
			case input == "crash":
				panic("a mistake in the function")
			case err != nil || n < 0 || n >= len(s.Prime):
				return fmt.Sprintf("give me a number from 0 to %d", len(s.Prime)-1)
			case s.Prime[n] == 1:
				return fmt.Sprintf("%d is a prime, ticket %d", n, ticket)
			}
			return fmt.Sprintf("%d is not a prime, ticket %d", n, ticket)
		},
		Restored: func(s *State) {
			s.Random = newRandom()
		},
	}
}

func isPrime(n int) bool {
	for d := 2; d*d <= n; d++ {
		if n%d == 0 {
			return false
		}
	}
	return n >= 2
}

// newRandom begins a row of random numbers that nobody can guess.
func newRandom() *rand.PCG {
	return rand.NewPCG(rand.Uint64(), rand.Uint64())
}
