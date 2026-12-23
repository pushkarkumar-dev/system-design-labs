package sim

import (
	"fmt"
	"maps"
	"slices"

	"dev.pushkar/raft/pkg/raft"
)

// Judge watches a cluster and writes down every promise that it breaks:
//
//   - In one term there is at most one leader.
//   - A leader has every command that was ever confirmed.
//   - No two nodes run different commands at the same place of the log.
type Judge struct {
	Broken []string

	cluster   *Cluster
	leaders   map[int][]int      // who led in this term
	run       map[int]raft.Entry // what was run at this place
	confirmed map[int]int        // the place of each confirmed command
	checked   []int              // how far the log of each node was read
	rest      [][]raft.Entry     // what stood behind that when we last looked
	seen      []raft.Machine     // a node that started again is another machine
}

// Watch puts a judge next to a cluster.
func Watch(c *Cluster) *Judge {
	j := &Judge{
		cluster: c, leaders: map[int][]int{}, run: map[int]raft.Entry{}, confirmed: map[int]int{},
		checked: make([]int, len(c.nodes)), rest: make([][]raft.Entry, len(c.nodes)), seen: make([]raft.Machine, len(c.nodes)),
	}
	c.Watch = j.look
	return j
}

func (j *Judge) look() {
	for id, n := range j.cluster.nodes {
		if n == nil {
			continue
		}
		if n != j.seen[id] {
			j.seen[id], j.checked[id], j.rest[id] = n, 0, nil
		}
		s := n.State()
		if s.Role == raft.Leader && !slices.Contains(j.leaders[s.Term], s.ID) {
			j.newLeader(s)
		}
		if s.Committed != j.checked[s.ID] {
			j.compare(s)
		}
		j.rest[id] = append(j.rest[id][:0], s.Log[s.Committed-s.Snapshot.Index+1:]...)
	}
}

func (j *Judge) newLeader(s raft.State) {
	if others := j.leaders[s.Term]; len(others) > 0 {
		j.report("nodes %d and %d both lead in term %d", others[0], s.ID, s.Term)
	}
	j.leaders[s.Term] = append(j.leaders[s.Term], s.ID)
	if n := j.missing(s); n > 0 {
		j.report("node %d leads in term %d and does not have %d confirmed commands", s.ID, s.Term, n)
	}
}

// compare reads the entries that the node has run since the last time.
func (j *Judge) compare(s raft.State) {
	for i := j.checked[s.ID] + 1; i <= s.Committed; i++ {
		e, known := j.entry(s, i)
		if !known {
			continue
		}
		if old, there := j.run[i]; there && !same(old, e) {
			j.report("place %d was %q, and node %d has %q there", i, old.Cmd, s.ID, e.Cmd)
		} else {
			j.run[i] = e
		}
		if e.Cmd != "" {
			j.confirmed[e.ID] = i
		}
	}
	j.checked[s.ID] = s.Committed
}

// entry finds what the node has run at place i. In v3 an entry can melt into a
// snapshot in the same millisecond in which it was run. A leader never changes
// its own log, so what we saw a moment ago is what it has run.
func (j *Judge) entry(s raft.State, i int) (raft.Entry, bool) {
	if i > s.Snapshot.Index {
		return s.Log[i-s.Snapshot.Index], true
	}
	if at := i - j.checked[s.ID] - 1; s.Role == raft.Leader && at < len(j.rest[s.ID]) {
		return j.rest[s.ID][at], true
	}
	return raft.Entry{}, false // it came with a snapshot, or another node shows it
}

// same: both do the same. Two empty entries of two leaders do nothing.
func same(a, b raft.Entry) bool { return a.ID == b.ID && a.Cmd == b.Cmd }

// missing counts the confirmed commands that this node does not have.
func (j *Judge) missing(s raft.State) int {
	n := 0
	for id, i := range j.confirmed {
		inSnapshot := i <= s.Snapshot.Index
		inLog := !inSnapshot && i <= s.Last() && s.Log[i-s.Snapshot.Index].ID == id
		if !inSnapshot && !inLog {
			n++
		}
	}
	return n
}

// Confirmed is how many commands were confirmed so far.
func (j *Judge) Confirmed() int { return len(j.confirmed) }

// Lost is how many confirmed commands the leader of today does not have.
// Without a leader nobody can say, and it is -1.
func (j *Judge) Lost() int {
	id := j.cluster.Leader()
	if id == raft.Nobody {
		return -1
	}
	return j.missing(j.cluster.State(id))
}

// Same compares all nodes that are on. Call it when everything is quiet.
func (j *Judge) Same() error {
	all := j.cluster.States()
	for _, s := range all[1:] {
		if s.Committed != all[0].Committed || s.Last() != all[0].Last() {
			return fmt.Errorf("node %d is at %d of %d, node %d at %d of %d", all[0].ID, all[0].Committed, all[0].Last(), s.ID, s.Committed, s.Last())
		}
		if !maps.Equal(s.Data, all[0].Data) {
			return fmt.Errorf("node %d has other data than node %d", s.ID, all[0].ID)
		}
	}
	return nil
}

func (j *Judge) report(words string, facts ...any) {
	j.Broken = append(j.Broken, fmt.Sprintf("after %d ms: ", j.cluster.Now)+fmt.Sprintf(words, facts...))
}
