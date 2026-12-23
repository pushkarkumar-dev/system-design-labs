// Package v1 copies the log to the other nodes. The leader says OK only when
// most nodes have the entry, so it can fall over afterwards.
//
// Two rules make that safe. A node does not vote for a candidate whose log is
// older than its own. And any two majorities share a node: so among the voters
// of every new leader there is one that knows what was confirmed.
//
// What is still wrong: all of this is in memory. A node that starts again has
// forgotten its log, and even whom it voted for. When the power fails in the
// whole room, everything is gone.
package v1

import . "dev.pushkar/raft/pkg/raft"

type Node struct {
	Config

	term     int     // counts the elections
	votedFor int     // in this term
	log      []Entry // place 0 is a blank

	role      Role
	leader    int          // who leads, as far as this node knows
	votes     map[int]bool // who voted for this node
	clock     int          // milliseconds until this node acts
	committed int          // up to here the log is safe
	data      Data         // what the safe commands have made

	next  []int // leader: the place to send to each node
	match []int // leader: up to here each node has the same log
}

func New(c Config) *Node {
	n := &Node{Config: c, log: NewLog(), data: Data{}}
	n.clock = n.Timeout()
	return n
}

// Tick runs once in every millisecond.
func (n *Node) Tick() {
	n.clock--
	if n.clock > 0 {
		return
	}
	if n.role == Leader {
		n.heartbeat()
	} else {
		n.startElection()
	}
}

func (n *Node) Receive(m Message) {
	if m.Term > n.term {
		n.newTerm(m.Term)
	}
	switch m.Kind {
	case RequestVote:
		n.onRequestVote(m)
	case Vote:
		n.onVote(m)
	case AppendEntries:
		n.onAppend(m)
	case Appended:
		n.onAppended(m)
	case Command:
		n.onCommand(m)
	}
}

// ---- who leads ----

// newTerm: an election has started that this node did not know about. Whatever
// it was before, it follows now, and it has a new vote to give.
func (n *Node) newTerm(term int) {
	if n.role == Leader {
		n.clock = n.Timeout()
	}
	n.term = term
	n.votedFor = Nobody
	n.role = Follower
	n.leader = Nobody
}

func (n *Node) startElection() {
	n.term++
	n.role = Candidate
	n.votedFor = n.ID
	n.votes = map[int]bool{n.ID: true}
	n.clock = n.Timeout()
	n.sendAll(Message{
		Kind:      RequestVote,
		LastIndex: n.last(),
		LastTerm:  n.termAt(n.last()),
	})
}

func (n *Node) onRequestVote(m Message) {
	yes := m.Term == n.term &&
		n.knowsEnough(m) &&
		(n.votedFor == Nobody || n.votedFor == m.From)
	if yes {
		n.votedFor = m.From
		n.clock = n.Timeout()
	}
	n.send(m.From, Message{Kind: Vote, Yes: yes})
}

// knowsEnough: the log of the candidate ends in a newer term than mine, or in the
// same term and is at least as long.
func (n *Node) knowsEnough(m Message) bool {
	mine := n.termAt(n.last())
	if m.LastTerm != mine {
		return m.LastTerm > mine
	}
	return m.LastIndex >= n.last()
}

func (n *Node) onVote(m Message) {
	if n.role != Candidate || m.Term != n.term || !m.Yes {
		return
	}
	n.votes[m.From] = true
	if len(n.votes) > n.Nodes/2 {
		n.lead()
	}
}

func (n *Node) lead() {
	n.role = Leader
	n.leader = n.ID
	n.next = make([]int, n.Nodes+1)
	n.match = make([]int, n.Nodes+1)
	for p := range n.next {
		n.next[p] = n.last() + 1
	}
	// Old entries become safe together with a new one. An empty entry does it,
	// so nobody has to wait for the next command.
	n.log = append(n.log, Entry{Term: n.term})
	n.heartbeat()
}

func (n *Node) heartbeat() {
	n.clock = Heartbeat
	for _, p := range n.Peers() {
		n.sendLog(p)
	}
}

// ---- the log ----

func (n *Node) onCommand(m Message) {
	if n.role != Leader {
		n.refuse(m)
		return
	}
	n.write(m)
	for _, p := range n.Peers() {
		if n.next[p] == n.last() { // the others get it after their next answer
			n.sendLog(p)
		}
	}
	// No OK yet. That is the job of commit.
}

// write puts a command at the end of the log.
func (n *Node) write(m Message) {
	n.log = append(n.log, Entry{Term: n.term, Cmd: m.Cmd, ID: m.ID})
}

// sendLog sends what comes next for this node. With nothing new it is empty and
// still says that the leader is here.
func (n *Node) sendLog(p int) {
	prev := n.next[p] - 1
	n.send(p, Message{
		Kind:      AppendEntries,
		PrevIndex: prev,
		PrevTerm:  n.termAt(prev),
		Entries:   n.Batch(n.log[prev+1:]),
		Commit:    n.committed,
	})
}

func (n *Node) onAppend(m Message) {
	if m.Term < n.term {
		n.reject(m.From, 0) // an old leader: tell it
		return
	}
	n.role = Follower
	n.leader = m.From
	n.clock = n.Timeout()

	at := m.PrevIndex
	if n.termAt(at) != m.PrevTerm {
		// A gap, or another history. The leader has to go back.
		n.reject(m.From, min(n.last(), at-1))
		return
	}
	for _, e := range m.Entries {
		at++
		if n.termAt(at) != e.Term {
			n.log = append(n.log[:at], e)
		}
	}
	n.commit(min(m.Commit, at))
	n.accept(m.From, at)
}

// accept: up to here my log is the same as yours.
func (n *Node) accept(leader, i int) {
	n.send(leader, Message{Kind: Appended, Yes: true, Index: i})
}

// reject: something is wrong before your entries. Try again from here.
func (n *Node) reject(leader, i int) {
	n.send(leader, Message{Kind: Appended, Index: i})
}

func (n *Node) onAppended(m Message) {
	if n.role != Leader || m.Term != n.term {
		return
	}
	p := m.From
	if !m.Yes {
		n.next[p] = m.Index + 1
		n.sendLog(p)
		return
	}
	if m.Index < n.next[p] {
		return // nothing new
	}
	n.next[p] = m.Index + 1
	n.match[p] = max(n.match[p], m.Index)
	n.countCopies()
	if n.next[p] <= n.last() {
		n.sendLog(p)
	}
}

// countCopies looks for the newest entry that is safe. Everything before it is
// safe as well.
func (n *Node) countCopies() {
	for i := n.last(); i > n.committed; i-- {
		if n.safe(i) {
			n.commit(i)
			return
		}
	}
}

// safe: most nodes have the entry, and it is from this term. An older entry can
// be on most nodes and still lose against a leader that has never seen it.
func (n *Node) safe(i int) bool {
	copies := 1 // my own
	for _, p := range n.Peers() {
		if n.match[p] >= i {
			copies++
		}
	}
	return copies > n.Nodes/2 &&
		n.termAt(i) == n.term
}

// commit runs the commands that are safe now. The leader tells the clients.
func (n *Node) commit(to int) {
	for n.committed < to {
		n.committed++
		e := n.log[n.committed]
		value := n.data.Do(e.Cmd)
		if n.role == Leader {
			n.answer(e, value)
		}
	}
}

// ---- the rest ----

func (n *Node) last() int { return len(n.log) - 1 }

// termAt: 0 means that there is no entry at this place.
func (n *Node) termAt(i int) int {
	if i > n.last() {
		return 0
	}
	return n.log[i].Term
}

// answer tells the client that its command is done.
func (n *Node) answer(e Entry, value string) {
	n.send(Client, Message{Kind: Answer, ID: e.ID, Yes: true, Value: value})
}

func (n *Node) refuse(m Message) {
	n.send(Client, Message{Kind: Answer, ID: m.ID, Leader: n.leader})
}

func (n *Node) send(to int, m Message) {
	m.From, m.To, m.Term = n.ID, to, n.term
	n.Send(m)
}

func (n *Node) sendAll(m Message) {
	for _, p := range n.Peers() {
		n.send(p, m)
	}
}

func (n *Node) State() State {
	return State{
		ID: n.ID, Term: n.term, VotedFor: n.votedFor, Role: n.role, Leader: n.leader, Clock: n.clock,
		Log: n.log, Committed: n.committed, Data: n.data,
	}
}
