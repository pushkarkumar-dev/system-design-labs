// Package v0 chooses a leader, and that is all.
//
// Every node has a clock that runs down. A leader says "I am here" before the
// clocks of the others run out. When it falls silent, somebody's clock runs out
// first, and that node asks for votes. Each node has one vote in a term, so
// there cannot be two leaders in the same term.
//
// What is still wrong: a command stays in the memory of the leader that took
// it. The leader says OK, falls over, and nobody else has ever seen it.
package v0

import . "dev.pushkar/raft/pkg/raft"

type Node struct {
	Config

	term     int // counts the elections
	votedFor int // in this term

	role   Role
	leader int          // who leads, as far as this node knows
	votes  map[int]bool // who voted for this node
	clock  int          // milliseconds until this node acts

	log  []Entry // place 0 is a blank
	data Data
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
		n.onHeartbeat(m)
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
	n.sendAll(Message{Kind: RequestVote})
}

func (n *Node) onRequestVote(m Message) {
	yes := m.Term == n.term &&
		(n.votedFor == Nobody || n.votedFor == m.From)
	if yes {
		n.votedFor = m.From
		n.clock = n.Timeout()
	}
	n.send(m.From, Message{Kind: Vote, Yes: yes})
}

func (n *Node) onVote(m Message) {
	if n.role != Candidate || m.Term != n.term || !m.Yes {
		return
	}
	n.votes[m.From] = true
	if len(n.votes) > n.Nodes/2 {
		n.role = Leader
		n.leader = n.ID
		n.heartbeat()
	}
}

func (n *Node) heartbeat() {
	n.clock = Heartbeat
	n.sendAll(Message{Kind: AppendEntries})
}

func (n *Node) onHeartbeat(m Message) {
	if m.Term < n.term {
		n.send(m.From, Message{Kind: Appended}) // an old leader: tell it
		return
	}
	n.role = Follower
	n.leader = m.From
	n.clock = n.Timeout()
}

// ---- commands ----

func (n *Node) onCommand(m Message) {
	if n.role != Leader {
		n.refuse(m)
		return
	}
	e := n.write(m)
	value := n.data.Do(e.Cmd)
	n.answer(e, value) // OK. But nobody else has it.
}

// write puts a command at the end of the log.
func (n *Node) write(m Message) Entry {
	e := Entry{Term: n.term, Cmd: m.Cmd, ID: m.ID}
	n.log = append(n.log, e)
	return e
}

// ---- the rest ----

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
		Log: n.log, Committed: len(n.log) - 1, Data: n.data,
	}
}
