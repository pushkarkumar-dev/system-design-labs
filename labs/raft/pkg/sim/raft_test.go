package sim

import (
	"fmt"
	"slices"
	"testing"

	"dev.pushkar/raft/pkg/raft"
)

// ---- who leads ----

func TestLeaderElectedUnderOneSecond(t *testing.T) {
	each(t, 0, func(t *testing.T, v int) {
		for seed := range uint32(100) {
			c := Run(v, 3, seed)
			if !c.Until(1000, func() bool { return c.Leader() != raft.Nobody }) {
				t.Fatalf("seed %d: no leader after 1 second", seed)
			}
			leaders := 0
			for _, s := range c.States() {
				if s.Role == raft.Leader {
					leaders++
				}
			}
			if leaders != 1 {
				t.Fatalf("seed %d: %d leaders", seed, leaders)
			}
		}
	})
}

// Two nodes can wake up together and take the votes from each other. Then the
// term ends without a leader, and the next one decides.
func TestSplitVoteResolvesNextTerm(t *testing.T) {
	split := 0
	for seed := range uint32(300) {
		c := Run(0, 5, seed)
		if !c.Until(2000, func() bool { return c.Leader() != raft.Nobody }) {
			t.Fatalf("seed %d: no leader after 2 seconds", seed)
		}
		if c.State(c.Leader()).Term > 1 {
			split++
		}
	}
	if split == 0 {
		t.Error("not one of 300 elections was split, so this test shows nothing")
	}
	t.Logf("%d of 300 first elections needed a second term", split)
}

func TestKilledLeaderTriggersReElection(t *testing.T) {
	each(t, 0, func(t *testing.T, v int) {
		c, j, old := ready(t, v, 3)
		c.Stop(old)
		c.Stop(old) // once crashed the whole program: "close of closed channel"
		if !c.Until(1500, func() bool { return c.Leader() != raft.Nobody }) {
			t.Fatal("no new leader")
		}
		if c.Leader() == old {
			t.Fatal("a node that is off leads")
		}
		c.Start(old)
		c.Pass(500)
		if s := c.State(old); s.Role != raft.Follower || s.Leader != c.Leader() {
			t.Errorf("the old leader is back and is a %v of %d, the leader is %d", s.Role, s.Leader, c.Leader())
		}
		noneBroken(t, j)
	})
}

func TestAtMostOneLeaderPerTerm(t *testing.T) {
	each(t, 0, func(t *testing.T, v int) {
		for seed := range uint32(20) {
			c := Run(v, 5, seed)
			j := Watch(c)
			dice := raft.NewRand(seed + 1000)
			for range 40 { // no commands and no restarts, only a bad network
				c.Heal()
				c.Split(1+dice.Below(5), 1+dice.Below(5))
				c.Loss = dice.Below(40)
				c.Pass(200)
			}
			noneBroken(t, j)
		}
	})
}

// The most important fact about Raft. It could not be seen before: a stopped
// node went on voting and storing.
func TestNoMajorityNoOK(t *testing.T) {
	each(t, 1, func(t *testing.T, v int) {
		for _, nodes := range []int{3, 5} {
			c, j, leader := ready(t, v, nodes)
			write(t, c, leader, "SET x 1")
			for _, id := range others(c, leader)[:nodes/2+1] {
				c.Stop(id)
			}
			// The leader does not know that too many are off. It takes the command,
			// and waits.
			r := c.Ask(leader, "SET x 2")
			c.Pass(5000)
			if r.OK() || c.State(leader).Data["x"] != "1" {
				t.Errorf("%d of %d nodes are on, and a command was carried out", nodes-nodes/2-1, nodes)
			}
			noneBroken(t, j)
		}
	})
}

func TestNoMajorityNoLeader(t *testing.T) {
	each(t, 0, func(t *testing.T, v int) {
		for _, nodes := range []int{3, 5} {
			c, j, leader := ready(t, v, nodes)
			for _, id := range others(c, leader)[:nodes/2+1] {
				c.Stop(id)
			}
			c.Stop(leader)
			c.Start(leader)
			c.Until(5000, func() bool { return c.Leader() != raft.Nobody })
			if c.Leader() != raft.Nobody {
				t.Errorf("%d of %d nodes are on, and node %d leads", nodes-nodes/2-1, nodes, c.Leader())
			}
			c.StartAll()
			elect(t, c)
			noneBroken(t, j)
		}
	})
}

// ---- the log ----

func TestLogReplicationReachesAllNodes(t *testing.T) {
	each(t, 1, func(t *testing.T, v int) {
		c, j, leader := ready(t, v, 3)
		var asked []*Request
		for i := range 10 {
			asked = append(asked, c.Ask(leader, fmt.Sprintf("SET key%d val%d", i, i)))
		}
		c.Pass(500)
		for _, r := range asked {
			if !r.OK() {
				t.Errorf("no OK for %q", r.Cmd)
			}
		}
		for _, s := range c.States() {
			if s.Committed != 11 { // the first entry is the empty one of the leader
				t.Errorf("node %d knows that %d entries are safe, not 11", s.ID, s.Committed)
			}
		}
		if err := j.Same(); err != nil {
			t.Error(err)
		}
		noneBroken(t, j)
	})
}

func TestStateMachineConsistency(t *testing.T) {
	each(t, 1, func(t *testing.T, v int) {
		c, _, leader := ready(t, v, 3)
		write(t, c, leader, "SET name Alice", "SET age 30", "SET city New York", "DEL age", "SET name Bob")
		c.Pass(100)
		for _, s := range c.States() {
			if len(s.Data) != 2 || s.Data["name"] != "Bob" || s.Data["city"] != "New York" {
				t.Errorf("node %d has %v", s.ID, s.Data)
			}
		}
	})
}

// A read is a command like any other. So it needs a majority too, and an old
// leader that is cut off cannot give an old answer.
func TestReadNeedsAMajority(t *testing.T) {
	each(t, 1, func(t *testing.T, v int) {
		c, _, old := ready(t, v, 5)
		write(t, c, old, "SET x 1")
		c.Split(old)
		c.Until(3000, func() bool { return c.Leader() != old })
		write(t, c, c.Leader(), "SET x 2")
		r := c.Ask(old, "GET x")
		c.Pass(1000)
		if r.OK() {
			t.Fatalf("the old leader says x = %s", r.Answer.Value)
		}
		r = c.Ask(c.Leader(), "GET x")
		if !c.Until(1000, r.OK) || r.Answer.Value != "2" {
			t.Fatalf("the new leader says x = %q", r.Answer.Value)
		}
	})
}

func TestOKComesWithTheMajorityAndNotBefore(t *testing.T) {
	each(t, 1, func(t *testing.T, v int) {
		c, j, leader := ready(t, v, 5)
		c.Jitter = 0 // every message takes 10 ms now
		c.Pass(100)

		r := c.Ask(leader, "SET x 1")
		c.Pass(19)
		if r.OK() {
			t.Fatal("OK before the first copy can be known")
		}
		c.Pass(1)
		if !r.OK() {
			t.Fatal("no OK after the copies are there")
		}
		// The leader falls over right after its OK. The command is still there.
		c.Stop(leader)
		elect(t, c)
		if j.Lost() != 0 {
			t.Errorf("%d confirmed commands are gone", j.Lost())
		}

		// Only one of the four others can hear the leader: two copies are not enough.
		c.StartAll()
		c.Pass(300)
		leader = c.Leader()
		c.Split(leader, others(c, leader)[0])
		if r = c.Ask(leader, "SET x 2"); c.Until(1000, r.OK) {
			t.Fatal("OK with two copies of five")
		}
		noneBroken(t, j)
	})
}

func TestAFollowerNamesTheLeader(t *testing.T) {
	each(t, 0, func(t *testing.T, v int) {
		c, _, leader := ready(t, v, 3)
		r := c.Ask(others(c, leader)[0], "SET x 1")
		if r.OK() || r.Answer.Kind != raft.Answer || r.Answer.Leader != leader {
			t.Errorf("a follower said %+v, the leader is %d", r.Answer, leader)
		}
	})
}

// The question on the page: the leader and one follower are cut off from the
// other three. Somebody writes to the old leader.
func TestASplitClusterConfirmsOnlyOnTheBiggerSide(t *testing.T) {
	each(t, 1, func(t *testing.T, v int) {
		c, j, old := ready(t, v, 5)
		write(t, c, old, "SET x 1")
		c.Split(old, others(c, old)[0])
		lonely := c.Ask(old, "SET x 2")
		if !c.Until(3000, func() bool { return c.Leader() != old }) {
			t.Fatal("the three others did not choose a new leader")
		}
		write(t, c, c.Leader(), "SET x 3")
		if lonely.OK() {
			t.Fatal("the old leader confirmed a command with two of five")
		}
		if s := c.State(old); s.Role != raft.Leader {
			t.Error("the old leader cannot know yet that it was replaced")
		}
		c.Heal()
		c.Pass(1000)
		for _, s := range c.States() {
			if s.Data["x"] != "3" || slices.Contains(cmds(s), "SET x 2") {
				t.Errorf("node %d has x = %s and the log %q", s.ID, s.Data["x"], cmds(s))
			}
		}
		if lonely.OK() {
			t.Error("an entry that was thrown away was confirmed")
		}
		noneBroken(t, j)
	})
}

// A node that was cut off for long comes back with a high term and an old log.
// It can disturb the others, but it cannot win.
func TestAnOldLogCannotWin(t *testing.T) {
	each(t, 1, func(t *testing.T, v int) {
		for seed := range uint32(30) {
			c := Run(v, 5, seed)
			j := Watch(c)
			leader := elect(t, c)
			away := others(c, leader)[0]
			c.Split(away)
			write(t, c, leader, sets(1, 5)...)
			c.Pass(2000)
			c.Heal()
			c.Pass(1500)
			elect(t, c)
			if j.Lost() != 0 {
				t.Errorf("seed %d: %d confirmed commands are gone", seed, j.Lost())
			}
			noneBroken(t, j)
		}
	})
}

// A new leader does not wait for a command to confirm what the old one left.
func TestOldEntriesDoNotWaitForANewCommand(t *testing.T) {
	each(t, 1, func(t *testing.T, v int) {
		c, j, old := ready(t, v, 3)
		c.Jitter = 0
		c.Pass(100)
		r := c.Ask(old, "SET x 1")
		c.Pass(12) // both others have it now, but the leader does not know
		c.Stop(old)
		if r.OK() {
			t.Fatal("too early for an OK, so this test shows nothing")
		}
		elect(t, c)
		if c.State(c.Leader()).Data["x"] != "1" {
			t.Error("the new leader leaves the entry of the old one undone")
		}
		// The client never hears of it. All it knows is: no answer.
		if r.OK() {
			t.Error("a client got an answer from a node that it did not ask")
		}
		noneBroken(t, j)
	})
}

// A node with an empty log told the leader to go back one entry, and the leader
// did that at the next heartbeat. 100 entries took 5 seconds.
func TestAnEmptyNodeCatchesUpAtOnce(t *testing.T) {
	c, j, leader := ready(t, 1, 3)
	write(t, c, leader, sets(1, 100)...)
	id := others(c, leader)[0]
	c.Stop(id)
	c.Start(id) // v1 has forgotten everything
	if !c.Until(300, func() bool { return c.State(id).Last() == 101 }) {
		t.Errorf("after 300 ms it has %d of 101 entries", c.State(id).Last())
	}
	noneBroken(t, j)
}

// A follower that is behind gets one message at a time, not a new one for every
// heartbeat and every command.
func TestNoFloodOfMessages(t *testing.T) {
	c := New(2, 3, 1)
	c.PerMessage = 1
	c.StartAll()
	leader := elect(t, c)
	id := others(c, leader)[0]
	c.Stop(id)
	write(t, c, leader, sets(1, 100)...)
	c.Start(id)
	most := 0
	c.Watch = func() { most = max(most, len(c.Flying)) }
	if !c.Until(10_000, func() bool { return c.State(id).Last() == 101 }) {
		t.Fatalf("after 10 seconds it has %d of 101 entries", c.State(id).Last())
	}
	if most > 8 {
		t.Errorf("%d messages were on their way at the same time", most)
	}
}

// ---- messages that come late, given to one node by hand ----

func TestALateMessageCutsNothing(t *testing.T) {
	each(t, 1, func(t *testing.T, v int) {
		n := alone(v, 2, 3)
		late := raft.Message{Kind: raft.AppendEntries, From: 1, Term: 1, Entries: entries(1, "SET a 1")}
		n.gets(late)
		n.gets(raft.Message{Kind: raft.AppendEntries, From: 1, Term: 1, PrevIndex: 1, PrevTerm: 1, Entries: entries(1, "SET b 2", "SET c 3")})
		n.gets(late)
		if got := cmds(n.State()); len(got) != 3 {
			t.Errorf("the log is %q now", got)
		}
	})
}

func TestAnotherHistoryIsCutOff(t *testing.T) {
	each(t, 1, func(t *testing.T, v int) {
		n := alone(v, 2, 3)
		n.gets(raft.Message{Kind: raft.AppendEntries, From: 1, Term: 1, Entries: entries(1, "SET a 1", "SET b 2", "SET c 3")})
		no := n.gets(raft.Message{Kind: raft.AppendEntries, From: 3, Term: 2, PrevIndex: 5, PrevTerm: 2, Entries: entries(2, "SET z 9")})
		if no.Yes || no.Index != 3 {
			t.Errorf("a gap: it said %+v and not: go back to 3", no)
		}
		no = n.gets(raft.Message{Kind: raft.AppendEntries, From: 3, Term: 2, PrevIndex: 3, PrevTerm: 2, Entries: entries(2, "SET z 9")})
		if no.Yes || no.Index != 2 {
			t.Errorf("another history: it said %+v and not: go back to 2", no)
		}
		yes := n.gets(raft.Message{Kind: raft.AppendEntries, From: 3, Term: 2, PrevIndex: 1, PrevTerm: 1, Entries: entries(2, "SET y 8")})
		if got := cmds(n.State()); !yes.Yes || yes.Index != 2 || !slices.Equal(got, []string{"SET a 1", "SET y 8"}) {
			t.Errorf("it said %+v and has %q", yes, got)
		}
	})
}

// The leader says how many entries are safe. Behind the last one that was
// compared, this node may still have entries that nobody confirmed.
func TestOnlyComparedEntriesAreSafe(t *testing.T) {
	each(t, 1, func(t *testing.T, v int) {
		n := alone(v, 2, 3)
		n.gets(raft.Message{Kind: raft.AppendEntries, From: 1, Term: 1, Entries: entries(1, "SET a 1", "SET b 2", "SET c 3")})
		n.gets(raft.Message{Kind: raft.AppendEntries, From: 3, Term: 2, PrevIndex: 1, PrevTerm: 1, Commit: 3})
		if s := n.State(); s.Committed != 1 || s.Data["b"] != "" {
			t.Errorf("%d entries are safe and the data is %v", s.Committed, s.Data)
		}
	})
}

// An answer from an earlier term says nothing about the log of today.
func TestAnswersFromAnOldTermDoNotCount(t *testing.T) {
	each(t, 1, func(t *testing.T, v int) {
		n := alone(v, 1, 3)
		for n.State().Role != raft.Candidate {
			n.Tick()
		}
		n.gets(raft.Message{Kind: raft.Vote, From: 2, Term: 1, Yes: true})
		n.gets(raft.Message{Kind: raft.Appended, From: 2, Term: 1, Yes: true, Index: 1})
		n.gets(raft.Message{Kind: raft.RequestVote, From: 3, Term: 2, LastIndex: 1, LastTerm: 1})
		for n.State().Role != raft.Candidate {
			n.Tick()
		}
		n.gets(raft.Message{Kind: raft.Vote, From: 3, Term: 3, Yes: true})
		n.gets(raft.Message{Kind: raft.Command, Cmd: "SET x 1"})
		if s := n.State(); s.Role != raft.Leader || s.Last() != 3 || s.Committed != 1 {
			t.Fatalf("not the state that this test needs: %+v", s)
		}
		n.gets(raft.Message{Kind: raft.Appended, From: 2, Term: 1, Yes: true, Index: 3})
		if s := n.State(); s.Committed != 1 {
			t.Error("an answer from term 1 confirmed an entry of term 3")
		}
	})
}

// ---- figure 8 of the paper ----

// An entry is on four of five nodes and is not safe. It is from term 2, and node
// 5 has another one of term 3 at the same place. Node 5 can still win the votes
// of 3 and 4, and then it writes its own entry over it.
func TestAnOldEntryIsNotSafeByCounting(t *testing.T) {
	each(t, 2, func(t *testing.T, v int) {
		erased := 0
		for seed := range uint32(20) {
			c, j := figure8(v, seed)
			if !c.Until(1000, func() bool { return c.State(3).Last() == 2 && c.State(4).Last() == 2 }) {
				t.Fatal("the old entry did not get to nodes 3 and 4")
			}
			c.Pass(c.Delay) // node 1 hears of it, and then its wires are cut
			if s := c.State(1); s.Role != raft.Leader || s.Term != 4 || s.Log[2].Term != 2 {
				t.Fatalf("node 1 is not where this test needs it: %+v", s)
			}
			if s := c.State(1); s.Committed > 0 {
				t.Errorf("node 1 says that %d entries are safe", s.Committed)
			}
			c.Split(1)
			c.Stop(1)
			c.Start(5)
			elect(t, c)
			if c.State(4).Log[2].Cmd == "SET x five" {
				erased++
			}
			noneBroken(t, j)
		}
		if erased == 0 {
			t.Error("node 5 never wrote over the old entry, so this test shows nothing")
		}
		t.Logf("the entry was on four of five nodes, and it was erased with %d of 20 seeds", erased)
	})
}

// figure8 sets up the moment before. Node 1 has an entry of term 2 at place 2
// and gave it to node 2. Node 5 is off, and has one of term 3 at that place.
// Node 1 is about to lead again.
func figure8(version int, seed uint32) (*Cluster, *Judge) {
	c := New(version, 5, seed)
	c.PerMessage, c.Jitter = 1, 0
	first := raft.Entry{Term: 1, Cmd: "SET x 0", ID: 101}
	one, five := raft.Entry{Term: 2, Cmd: "SET x one", ID: 102}, raft.Entry{Term: 3, Cmd: "SET x five", ID: 103}
	logs := [][]raft.Entry{1: {{}, first, one}, 2: {{}, first, one}, 3: {{}, first}, 4: {{}, first}, 5: {{}, first, five}}
	for id := 1; id <= 5; id++ {
		c.Disks[id].Save(raft.Saved{Term: 3, VotedFor: 5, Log: logs[id]})
	}
	c.Start(1)
	c.Until(raft.ElectionMax, func() bool { return c.State(1).Clock == 1 })
	c.Start(2)
	c.Start(3)
	c.Start(4)
	return c, Watch(c)
}
