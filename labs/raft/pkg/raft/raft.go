// Package raft holds the words that the four versions share: what a message
// looks like, what stands in a log, what a machine keeps on its disk.
//
//	v0  the nodes choose a leader, and nothing is copied
//	v1  the log is copied: OK means that most nodes have it
//	v2  a disk: a restart forgets nothing
//	v3  snapshots: the log stays short
//
// Every version is one file that stands alone. This shows what a step adds:
//
//	diff pkg/v1/raft.go pkg/v2/raft.go
//
// A node has no goroutine, no clock and no socket of its own. Somebody tells
// it that a millisecond has passed, or gives it a message, and it answers with
// messages. The package sim does that with a network that can be slow, lose
// messages and be cut, and with a clock that moves only when it is asked to.
// So every run can be repeated exactly.
package raft

import (
	"fmt"
	"maps"
	"slices"
	"strings"
)

// Time is counted in milliseconds.
const (
	Heartbeat   = 50  // a leader says "I am here" this often
	ElectionMin = 150 // a node that hears nothing for 150 to 300 ms
	ElectionMax = 300 // wants to lead itself
)

// Nodes are numbered from 1. So 0 is free: it means "nobody" in a vote, and
// "the client" in a message.
const (
	Nobody = 0
	Client = 0
)

// Machine is what each version offers. Its struct is called Node.
type Machine interface {
	Tick()             // one millisecond has passed
	Receive(m Message) // a message has arrived
	State() State      // a look inside, for the picture and the tests
}

type Role int

const (
	Follower Role = iota
	Candidate
	Leader
)

func (r Role) String() string {
	return [...]string{"Follower", "Candidate", "Leader"}[r]
}

// Entry is one place in a log.
type Entry struct {
	Term int    `json:"term"`         // the term of the leader that wrote it
	Cmd  string `json:"command"`      // empty: the first entry of a new leader
	ID   int    `json:"id,omitempty"` // the request of the client
}

type Kind int

const (
	Command         Kind = iota // client to node: please do this
	Answer                      // node to client: done, or "I do not lead"
	RequestVote                 // candidate to all: let me lead
	Vote                        // the answer
	AppendEntries               // leader to node: this comes next. Empty: I am here
	Appended                    // the answer
	InstallSnapshot             // leader to node: take this instead of old entries (v3)
)

func (k Kind) String() string {
	return [...]string{"Command", "Answer", "RequestVote", "Vote", "AppendEntries", "Appended", "InstallSnapshot"}[k]
}

// Message is a letter from one node to another. Each kind uses some fields.
type Message struct {
	Kind     Kind
	From, To int
	Term     int

	LastIndex, LastTerm int // RequestVote: where the log of the candidate ends

	PrevIndex, PrevTerm int     // AppendEntries: the entry before the new ones
	Entries             []Entry // AppendEntries
	Commit              int     // AppendEntries: up to here the log is safe

	Snapshot Snapshot // InstallSnapshot

	Yes   bool // every answer
	Index int  // Appended: up to here (yes), or go back to here (no)

	ID     int    // Command, Answer: which request
	Cmd    string // Command
	Value  string // Answer
	Leader int    // Answer: if not me, then ask this one
}

// Snapshot is what all entries up to Index have made of the data. They are not
// needed any more.
type Snapshot struct {
	Index int  `json:"index"`
	Term  int  `json:"term"`
	Data  Data `json:"data"`
}

// State is a look into a node. It shares memory with the node: only read it.
type State struct {
	ID, Term, VotedFor int
	Role               Role
	Leader             int // who leads, as far as this node knows
	Clock              int // milliseconds until this node acts
	Log                []Entry
	Committed          int
	Snapshot           Snapshot // v3. Log[0] stands for it
	Data               Data
}

// Last is the place of the last entry.
func (s State) Last() int { return s.Snapshot.Index + len(s.Log) - 1 }

// Config is what a node gets from the world around it.
type Config struct {
	ID    int // this node, 1 to Nodes
	Nodes int
	Send  func(Message) // gives a message to the network
	Rand  *Rand
	Disk  Disk // v2, v3

	PerMessage    int // how many entries fit into one message
	SnapshotEvery int // v3: how many safe entries make a snapshot
}

// Peers are all the other nodes.
func (c Config) Peers() []int {
	var others []int
	for id := 1; id <= c.Nodes; id++ {
		if id != c.ID {
			others = append(others, id)
		}
	}
	return others
}

// Timeout is how long a node waits for a leader. It is random, so that two
// nodes seldom wake up together.
func (c Config) Timeout() int {
	return ElectionMin + c.Rand.Below(ElectionMax-ElectionMin+1)
}

// Batch copies the entries that fit into one message. It has to be a copy: the
// log may change while the message is on its way.
func (c Config) Batch(entries []Entry) []Entry {
	return slices.Clone(entries[:min(len(entries), c.PerMessage)])
}

// Data is what the log is for: a small table that every node can rebuild by
// running the same commands in the same order.
type Data map[string]string

// Do runs "SET key value", "TAKE key value", "DEL key" or "GET key", and returns
// the value that the key has afterwards.
//
// TAKE is for what only one can have, like a seat. The first one in the log gets
// it, and everybody who comes later hears who that was.
func (d Data) Do(cmd string) string {
	word, rest, _ := strings.Cut(cmd, " ")
	key, value, _ := strings.Cut(rest, " ")
	switch word {
	case "SET":
		d[key] = value
	case "TAKE":
		if d[key] == "" {
			d[key] = value
		}
	case "DEL":
		delete(d, key)
	}
	return d[key]
}

func (d Data) Copy() Data { return maps.Clone(d) }

// Check finds a mistake in a command before it gets into a log. Once it is in
// there, every node has to live with it.
func Check(cmd string) error {
	word, rest, _ := strings.Cut(cmd, " ")
	key, value, hasValue := strings.Cut(rest, " ")
	switch {
	case key == "":
	case (word == "SET" || word == "TAKE") && value != "", (word == "GET" || word == "DEL") && !hasValue:
		return nil
	}
	return fmt.Errorf("write SET key value, TAKE key value, GET key or DEL key, not %q", cmd)
}

// Rand is a small random number generator (mulberry32). The same seed gives the
// same numbers, here and in a browser.
type Rand struct{ state uint32 }

func NewRand(seed uint32) *Rand { return &Rand{seed} }

// Below returns a number from 0 to n-1.
func (r *Rand) Below(n int) int {
	r.state += 0x6D2B79F5
	x := (r.state ^ r.state>>15) * (r.state | 1)
	x ^= x + (x^x>>7)*(x|61)
	return int((x ^ x>>14) % uint32(n))
}
