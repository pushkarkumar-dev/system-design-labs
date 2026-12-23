package sim

import (
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"testing"

	"dev.pushkar/raft/pkg/raft"
)

// ---- what a version cannot do, written down ----

// Two people want the same seat, and the leader falls over in between. In v0 both
// hear that it is theirs.
func TestTwoPeopleWantOneSeat(t *testing.T) {
	each(t, 0, func(t *testing.T, v int) {
		c, _, leader := ready(t, v, 5)
		ana := c.Ask(leader, "TAKE seat7 Ana")
		c.Until(1000, ana.OK)
		c.Stop(leader)
		ben := c.Ask(elect(t, c), "TAKE seat7 Ben")
		c.Until(1000, ben.OK)

		told := "Ana"
		if v == 0 {
			told = "Ben"
		}
		if ana.Answer.Value != "Ana" || ben.Answer.Value != told {
			t.Errorf("Ana heard that seat 7 belongs to %q, and Ben %q", ana.Answer.Value, ben.Answer.Value)
		}
	})
}

// v0: the leader says OK, falls over, and nobody has ever seen the command.
func TestV0LosesWhatTheLeaderHad(t *testing.T) {
	c, j, leader := ready(t, 0, 5)
	write(t, c, leader, sets(1, 5)...)
	c.Stop(leader)
	elect(t, c)
	if j.Lost() != 5 {
		t.Errorf("%d of 5 confirmed commands are gone, not all of them", j.Lost())
	}
}

// v0: a cut in the network makes two leaders, and both say OK.
func TestV0ConfirmsOnBothSidesOfACut(t *testing.T) {
	c, j, old := ready(t, 0, 5)
	c.Split(old)
	c.Until(3000, func() bool { return c.Leader() != old })
	write(t, c, old, "SET x 1")
	write(t, c, c.Leader(), "SET x 2")
	if a, b := c.State(old).Data["x"], c.State(c.Leader()).Data["x"]; a != "1" || b != "2" {
		t.Errorf("x is %s here and %s there", a, b)
	}
	if len(j.Broken) != 1 {
		t.Errorf("the judge saw %q", j.Broken)
	}
}

// v1 survives one node. It does not survive the plug of the whole room.
func TestV1ForgetsEverythingInAPowerCut(t *testing.T) {
	c, j, leader := ready(t, 1, 5)
	write(t, c, leader, sets(1, 5)...)
	c.StopAll()
	c.StartAll()
	elect(t, c)
	if j.Lost() != 5 {
		t.Errorf("%d of 5 confirmed commands are gone, not all of them", j.Lost())
	}
}

// v1: never more than one node is off, and a confirmed command is gone.
func TestV1LosesWhenNodesRestartOneAfterTheOther(t *testing.T) {
	c, j, leader := ready(t, 1, 3)
	behind := others(c, leader)[0]
	c.Split(behind)
	write(t, c, leader, "SET x 1")
	third := others(c, leader, behind)[0]
	c.Stop(third)
	c.Start(third)
	c.Heal()
	c.Stop(leader)
	elect(t, c)
	if j.Lost() != 1 {
		t.Error("the command is still there")
	}
}

// v2: the log only grows, and a node that was away gets every entry of it.
func TestV2LogOnlyGrows(t *testing.T) {
	c := New(2, 3, 1)
	c.SnapshotEvery = 100
	c.StartAll()
	leader := elect(t, c)
	write(t, c, leader, sets(1, 1000)...)
	for _, s := range c.States() {
		if len(s.Log) != 1002 {
			t.Errorf("node %d has %d places in its log", s.ID, len(s.Log))
		}
	}
}

// ---- a disk ----

// Many seeds, because the old leader has it all on its disk: when it happens to
// lead again, nobody notices that the others have forgotten something.
func TestAPowerCutLosesNothing(t *testing.T) {
	each(t, 2, func(t *testing.T, v int) {
		for seed := range uint32(20) {
			c := Run(v, 5, seed)
			j := Watch(c)
			write(t, c, elect(t, c), sets(1, 5)...)
			c.StopAll()
			c.StartAll()
			elect(t, c)
			c.Pass(200)
			if j.Lost() != 0 {
				t.Errorf("seed %d: %d confirmed commands are gone", seed, j.Lost())
			}
			if err := j.Same(); err != nil {
				t.Errorf("seed %d: %v", seed, err)
			}
			if got := c.State(1).Data; len(got) != 5 || got["k3"] != "v3" {
				t.Errorf("seed %d: the data after the restart is %v", seed, got)
			}
			noneBroken(t, j)
		}
	})
}

// A stopped node did not miss anything before, because it went on listening.
// And it could not be started again.
func TestAStoppedNodeFallsBehindAndCatchesUp(t *testing.T) {
	each(t, 1, func(t *testing.T, v int) {
		c, j, leader := ready(t, v, 3)
		id := others(c, leader)[0]
		c.Stop(id)
		write(t, c, leader, sets(1, 200)...)
		c.Start(id)
		if last := c.State(id).Last(); last > 1 {
			t.Fatalf("it was off and has %d entries", last)
		}
		c.Pass(1000)
		if err := j.Same(); err != nil {
			t.Error(err)
		}
		noneBroken(t, j)
	})
}

// A node gives one vote in a term, also when it starts again in between.
func TestARestartGivesNoSecondVote(t *testing.T) {
	ask := func(from int) raft.Message {
		return raft.Message{Kind: raft.RequestVote, From: from, Term: 5}
	}
	each(t, 1, func(t *testing.T, v int) {
		n := alone(v, 3, 3)
		if !n.gets(ask(1)).Yes {
			t.Fatal("no vote for node 1")
		}
		n.start(v, 3, 3)
		second := n.gets(ask(2)).Yes
		if v == 1 && !second {
			t.Error("v1 has no disk. How does it know that it has voted?")
		}
		if v > 1 && second {
			t.Error("it voted for node 1 and for node 2 in the same term")
		}
		if v > 1 && !n.gets(ask(1)).Yes {
			t.Error("it does not say yes to node 1 again")
		}
	})
}

// What a node says is on its disk before the message leaves.
func TestNothingLeavesBeforeItIsSaved(t *testing.T) {
	each(t, 2, func(t *testing.T, v int) {
		c := Run(v, 5, 1)
		dice := raft.NewRand(7)
		c.Watch = func() {
			for _, s := range c.States() {
				d := c.Disks[s.ID].Load()
				if d.Term != s.Term || d.VotedFor != s.VotedFor || !slices.Equal(d.Log, s.Log) {
					t.Fatalf("after %d ms node %d is in term %d with %d entries, its disk in term %d with %d", c.Now, s.ID, s.Term, s.Last(), d.Term, len(d.Log)-1)
				}
			}
		}
		for i := range 60 {
			if id := 1 + dice.Below(5); c.IsUp(id) {
				c.Ask(id, fmt.Sprintf("SET x %d", i))
			}
			c.Pass(30)
			switch i % 20 {
			case 10:
				c.Stop(max(1, c.Leader()))
			case 19:
				c.StartAll()
			}
		}
	})
}

// ---- snapshots ----

// With a snapshot after every entry, nothing that is safe ever stands in a log.
// The judge has to notice the commands all the same.
func TestTheJudgeSeesWhatMeltsAtOnce(t *testing.T) {
	c := New(3, 5, 1)
	c.SnapshotEvery = 1
	c.StartAll()
	j := Watch(c)
	write(t, c, elect(t, c), sets(1, 10)...)
	if j.Confirmed() != 10 {
		t.Errorf("10 commands are confirmed, and the judge has seen %d", j.Confirmed())
	}
	noneBroken(t, j)
}

func TestEveryNodeShortensItsLog(t *testing.T) {
	c := New(3, 3, 1)
	c.SnapshotEvery = 100
	c.StartAll()
	j := Watch(c)
	write(t, c, elect(t, c), sets(1, 1050)...)
	c.Pass(200)
	for _, s := range c.States() {
		if len(s.Log) > 101 || s.Snapshot.Index < 1000 {
			t.Errorf("node %d keeps %d entries after a snapshot at %d", s.ID, len(s.Log)-1, s.Snapshot.Index)
		}
		if len(s.Data) != 1050 {
			t.Errorf("node %d has %d of 1050 keys", s.ID, len(s.Data))
		}
	}
	if err := j.Same(); err != nil {
		t.Error(err)
	}
	noneBroken(t, j)
}

// A node is cut off, or off, while the others write 1,100 entries.
func TestSnapshotInstallBringsLaggingNodeCurrent(t *testing.T) {
	for _, off := range []bool{false, true} {
		c, j, leader := ready(t, 3, 3)
		id := others(c, leader)[0]
		if off {
			c.Stop(id)
		} else {
			c.Split(id)
		}
		write(t, c, leader, sets(1, 1100)...)
		if got := c.State(leader).Snapshot.Index; got != 1000 {
			t.Fatalf("the leader has a snapshot at %d, not at 1000", got)
		}

		snapshots, entries := 0, 0
		judge := c.Watch
		c.Watch = func() {
			judge()
			for _, f := range c.Flying {
				if f.To == id && f.Sent == c.Now {
					entries += len(f.Entries)
					if f.Kind == raft.InstallSnapshot {
						snapshots++
					}
				}
			}
		}
		c.Heal()
		c.Start(id)
		c.Pass(1500)
		if s := c.State(id); s.Snapshot.Index != 1000 || s.Data["k7"] != "v7" || s.Data["k1100"] != "v1100" {
			t.Errorf("off %v: it has a snapshot at %d and %d keys", off, s.Snapshot.Index, len(s.Data))
		}
		// The next heartbeat sends the snapshot again when the answer is not there
		// yet. So there can be a few. But the 1,000 entries never go out again.
		if snapshots == 0 || snapshots > 5 || entries > 500 {
			t.Errorf("off %v: it got %d snapshots and %d entries", off, snapshots, entries)
		}
		if err := j.Same(); err != nil {
			t.Error(err)
		}
		noneBroken(t, j)
	}
}

func TestARestartStartsFromTheSnapshot(t *testing.T) {
	c := New(3, 3, 1)
	c.SnapshotEvery = 100
	c.StartAll()
	j := Watch(c)
	write(t, c, elect(t, c), sets(1, 250)...)
	c.Pass(100)
	c.StopAll()
	c.StartAll()
	for _, s := range c.States() {
		// Entry 1 is the empty one of the leader. A follower can run two at once,
		// so its snapshot may be one or two entries later.
		if s.Committed < 200 || s.Committed > 210 || len(s.Data) != s.Committed-1 || s.Last() != 251 {
			t.Errorf("node %d starts with %d safe entries, %d keys and place %d", s.ID, s.Committed, len(s.Data), s.Last())
		}
	}
	elect(t, c)
	c.Pass(200)
	if err := j.Same(); err != nil {
		t.Error(err)
	}
	if len(c.State(1).Data) != 250 {
		t.Errorf("%d of 250 keys after the restart", len(c.State(1).Data))
	}
	noneBroken(t, j)
}

func snapshot(index, term int, data raft.Data) raft.Message {
	return raft.Message{Kind: raft.InstallSnapshot, From: 1, Term: term, Snapshot: raft.Snapshot{Index: index, Term: term, Data: data}}
}

// The node has another history at the place of the snapshot. Everything behind
// it belongs to that history. It kept it before, and then voted for a node that
// did not have what the snapshot had confirmed.
func TestASnapshotThrowsAwayAnotherHistory(t *testing.T) {
	n := alone(3, 3, 5)
	n.gets(raft.Message{Kind: raft.AppendEntries, From: 4, Term: 1, Entries: entries(1, "SET a 1", "SET a 2", "SET a 3", "SET a 4")})
	n.gets(snapshot(2, 2, raft.Data{"b": "9"}))
	if s := n.State(); s.Last() != 2 || s.Data["b"] != "9" {
		t.Errorf("the log ends at %d and the data is %v", s.Last(), s.Data)
	}
	if n.gets(raft.Message{Kind: raft.RequestVote, From: 4, Term: 3, LastIndex: 4, LastTerm: 1}).Yes {
		t.Error("it votes for a node that has nothing of term 2")
	}
}

func TestASnapshotKeepsWhatComesAfterIt(t *testing.T) {
	n := alone(3, 3, 5)
	n.gets(raft.Message{Kind: raft.AppendEntries, From: 1, Term: 1, Entries: entries(1, "SET a 1", "SET a 2", "SET a 3", "SET a 4")})
	n.gets(snapshot(2, 1, raft.Data{"a": "2"}))
	if s := n.State(); s.Last() != 4 || !slices.Equal(cmds(s), []string{"SET a 3", "SET a 4"}) {
		t.Errorf("it has %q after the snapshot", cmds(s))
	}
}

// A snapshot that comes late turned the node back to an old state.
func TestALateSnapshotChangesNothing(t *testing.T) {
	n := alone(3, 3, 5)
	n.gets(raft.Message{Kind: raft.AppendEntries, From: 1, Term: 1, Commit: 4, Entries: entries(1, "SET a 1", "SET a 2", "SET a 3", "SET a 4")})
	answer := n.gets(snapshot(2, 1, raft.Data{"a": "2"}))
	if s := n.State(); s.Committed != 4 || s.Data["a"] != "4" || s.Last() != 4 {
		t.Errorf("%d safe entries, a = %s", s.Committed, s.Data["a"])
	}
	if !answer.Yes || answer.Index != 2 {
		t.Errorf("the leader has to hear that place 2 is there: %+v", answer)
	}
}

// Entries that the snapshot already holds come again.
func TestEntriesFromBeforeTheSnapshot(t *testing.T) {
	n := alone(3, 3, 5)
	n.gets(snapshot(3, 1, raft.Data{"a": "3"}))
	yes := n.gets(raft.Message{Kind: raft.AppendEntries, From: 1, Term: 1, PrevIndex: 1, PrevTerm: 1, Commit: 5, Entries: entries(1, "SET a 2", "SET a 3", "SET a 4", "SET a 5")})
	if s := n.State(); !yes.Yes || yes.Index != 5 || s.Data["a"] != "5" || s.Last() != 5 {
		t.Errorf("it said %+v, a = %s, the log ends at %d", yes, s.Data["a"], s.Last())
	}
}

// ---- real files ----

func TestFilesSurviveANewProgram(t *testing.T) {
	dir := t.TempDir()
	open := func(seed uint32) *Cluster {
		c := New(3, 3, seed)
		c.SnapshotEvery = 5
		for id := range c.Disks {
			c.Disks[id] = raft.FileDisk{Path: filepath.Join(dir, fmt.Sprintf("node-%d.json", id))}
		}
		c.StartAll()
		return c
	}
	c := open(1)
	write(t, c, elect(t, c), sets(1, 12)...)

	c = open(2) // nothing but the files is left of the first cluster
	elect(t, c)
	for _, s := range c.States() {
		if s.Data["k12"] != "v12" || len(s.Data) != 12 {
			t.Errorf("node %d has %d of 12 keys", s.ID, len(s.Data))
		}
	}
}

func TestFileDisk(t *testing.T) {
	d := raft.FileDisk{Path: filepath.Join(t.TempDir(), "node.json")}
	if s := d.Load(); s.Term != 0 || len(s.Log) != 1 {
		t.Errorf("a new disk holds %+v", s)
	}
	want := raft.Saved{Term: 7, VotedFor: 2, Log: []raft.Entry{{Term: 3}, {Term: 7, Cmd: `SET q "a" b`, ID: 4}}, Snapshot: raft.Snapshot{Index: 9, Term: 3, Data: raft.Data{"a": "1"}}}
	d.Save(want)
	if got := d.Load(); !reflect.DeepEqual(got, want) {
		t.Errorf("saved %+v, read %+v", want, got)
	}

	// Half a file is not a state to go on with.
	os.WriteFile(d.Path, []byte(`{"term":7,"vot`), 0o644)
	defer func() {
		if recover() == nil {
			t.Error("it read half a file and went on")
		}
	}()
	d.Load()
}
