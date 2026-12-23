package sim

import (
	"fmt"
	"testing"

	"dev.pushkar/raft/pkg/raft"
)

// Everything goes wrong for half a minute: nodes stop and start, wires are cut,
// messages are lost or late, and clients write to anybody. A judge looks at the
// cluster after every millisecond. Then all is repaired, and the cluster has to
// recover by itself. In v1 no node is switched off: it would forget its log.
func TestStorm(t *testing.T) {
	each(t, 1, func(t *testing.T, v int) {
		confirmed, terms := 0, 0
		for seed := range uint32(60) {
			c := New(v, 3+2*int(seed%2), seed)
			c.PerMessage, c.SnapshotEvery = 1+int(seed%4), 5+int(seed%7)
			c.StartAll()
			j := Watch(c)
			storm(c, raft.NewRand(seed+5000), 30_000, v > 1)
			for _, b := range j.Broken {
				t.Errorf("seed %d, %s", seed, b)
			}
			if err := calm(c, j); err != nil {
				t.Errorf("seed %d, after the storm: %v", seed, err)
			}
			confirmed += j.Confirmed()
			terms += c.State(c.Leader()).Term
			if t.Failed() {
				return
			}
		}
		t.Logf("%d confirmed commands and %d elections in 60 storms, no broken promise", confirmed, terms)
	})
}

// storm breaks something every 50 to 450 ms.
func storm(c *Cluster, dice *raft.Rand, ms int, restarts bool) {
	nodes := len(c.nodes) - 1
	next, n := 0, 0
	for range ms {
		if c.Now >= next {
			next = c.Now + 50 + dice.Below(400)
			id := 1 + dice.Below(nodes)
			what := dice.Below(9)
			if !restarts {
				what = 4 + what%5
			}
			switch what {
			case 0, 1:
				c.Stop(id)
			case 2:
				c.StopAll()
				c.StartAll()
			case 3:
				if l := c.Leader(); l != raft.Nobody {
					c.Stop(l)
				}
			case 4:
				c.Split(id)
			case 5:
				c.Split(id, 1+dice.Below(nodes))
			case 6:
				c.Heal()
			case 7:
				c.Loss, c.Jitter = dice.Below(30), dice.Below(120)
			case 8:
				c.StartAll()
				c.Heal()
				c.Loss, c.Jitter = 0, 10
			}
		}
		if dice.Below(15) == 0 {
			if id := 1 + dice.Below(nodes); c.IsUp(id) {
				n++
				c.Ask(id, fmt.Sprintf("SET k%d v%d", dice.Below(9), n))
			}
		}
		c.Step()
	}
}

// calm repairs everything and wants the cluster to work again. It gets time for
// that: somebody can be hundreds of entries behind, with one entry in a message.
func calm(c *Cluster, j *Judge) error {
	c.StartAll()
	c.Heal()
	c.Loss, c.Jitter = 0, 10
	if !c.Until(5000, func() bool { return c.Leader() != raft.Nobody }) {
		return fmt.Errorf("no leader after 5 seconds")
	}
	c.Pass(2000)
	r := c.Ask(c.Leader(), "SET last 1")
	if !c.Until(30_000, r.OK) {
		return fmt.Errorf("no OK for a new command after 30 seconds")
	}
	if j.Lost() != 0 {
		return fmt.Errorf("%d confirmed commands are gone", j.Lost())
	}
	c.Until(30_000, func() bool { return j.Same() == nil })
	return j.Same()
}
