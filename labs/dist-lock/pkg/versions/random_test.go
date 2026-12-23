package versions

import (
	"math/rand/v2"
	"time"
)

// randomDay lets three workers take money, with pauses of random length between
// any two steps. It returns how much was taken without a trace: a worker heard
// that its save worked, but the balance does not show it.
func randomDay(b Bank, seed int) (lost int) {
	random := rand.New(rand.NewPCG(uint64(seed), 1))
	names := []string{"ana", "ben", "cem"}
	step := map[string]int{}
	seen := map[string]int{}
	taken := 0
	for range 200 {
		who := names[random.IntN(len(names))]
		switch step[who] {
		case 0:
			if b.Acquire(who) {
				step[who] = 1
			}
		case 1:
			balance, err := b.Read(who)
			seen[who] = balance
			step[who] = 2
			if err != nil {
				step[who] = 0
			}
		case 2:
			if b.Save(who, seen[who]-1) == nil {
				taken++
			}
			step[who] = 3
		case 3:
			b.Release(who)
			step[who] = 0
		}
		b.Sleep(time.Duration(random.IntN(4000)) * time.Millisecond)
	}
	return taken - (100 - b.Balance())
}
