// Package dns finds the address for a name. Nobody has the whole list. But
// everybody knows who knows more: the root sends us to the servers of "com.",
// they send us to the servers of "example.com.", and those have the answer.
//
// There are three versions, and each one solves the problem that is visible in
// the one before:
//
//	v0  walks from the root to the answer, for every question
//	v1  writes the answers down
//	v2  also writes down the way, and that a name does not exist
//
// What all versions share is in this file, in message.go (the packets), in
// reply.go (what a reply means) and in network.go (how packets travel).
package dns

import (
	"context"
	"crypto/rand"
	"encoding/binary"
	"errors"
	"net/netip"
	"sync"
	"sync/atomic"
	"time"
)

// Resolver answers questions in one of the three versions.
type Resolver struct {
	version int
	network Network
	root    *zone

	mu    sync.Mutex
	notes map[Question]finding // v1 and v2: the answers
	zones map[string]*zone     // v2: the way

	questions, sent atomic.Int64
}

// New makes a resolver that knows nothing but the addresses of the root servers.
func New(version int, network Network, root []netip.Addr) *Resolver {
	r := &Resolver{version: version, network: network}
	r.root = &zone{name: ".", servers: root}
	r.Forget()
	return r
}

// zone is a part of the tree, and who to ask about it. "com." is responsible for
// all names that end with "com.".
type zone struct {
	name    string
	servers []netip.Addr
	until   time.Time
	noted   bool // it is from our notes, so it may be out of date
}

const (
	maxQuestions = 40              // one question of a client may cost so many
	maxTime      = 8 * time.Second // and take so long
	maxAliases   = 10              // an alias of an alias of an alias ...
	patience     = 2 * time.Second // for one name server
)

// trip is one question of a client, and everything that has to happen for it.
type trip struct {
	ctx   context.Context
	left  int
	steps []Step
}

// Step is one question to one name server, for the log.
type Step struct {
	Zone   string
	Server netip.Addr
	Asked  Question
	Result string
}

// Answer is the end of a question.
type Answer struct {
	Code      uint16   // OK, NXDomain or ServFail
	Records   []Record // aliases first, then what was asked for. Can be empty
	Authority []Record // with a "no": how long it is good
	Steps     []Step
}

var (
	errTooFar    = errors.New("this takes too many questions or too long")
	errCircle    = errors.New("the aliases lead in a circle")
	errNoReply   = errors.New("no name server of this zone has a useful answer")
	errNoAddress = errors.New("the addresses of the name servers cannot be found")
)

// Resolve answers one question of a client.
func (r *Resolver) Resolve(q Question) (Answer, error) {
	ctx, cancel := context.WithTimeout(context.Background(), maxTime)
	defer cancel()
	t := &trip{ctx: ctx, left: maxQuestions}
	a, err := r.resolve(q, t)
	a.Steps = t.steps
	r.questions.Add(1)
	r.sent.Add(int64(len(t.steps)))
	return a, err
}

// resolve follows aliases: the answer for "www" may be "look under shop".
func (r *Resolver) resolve(q Question, t *trip) (a Answer, err error) {
	for range maxAliases {
		found, err := r.find(q, t)
		if err != nil {
			return Answer{Code: ServFail}, err
		}
		a.Code = found.code
		a.Records = append(a.Records, found.left(found.records)...)
		a.Authority = found.left(found.soa)

		alias, ok := found.alias(q)
		if !ok {
			return a, nil
		}
		q.Name = alias
	}
	return Answer{Code: ServFail}, errCircle
}

func (r *Resolver) find(q Question, t *trip) (finding, error) {
	switch r.version {
	case 0:
		return r.walk(q, t)
	case 1:
		return r.walkOnce(q, t)
	default:
		return r.walkTheRest(q, t)
	}
}

// askZone asks the name servers of a zone, one after the other, until one has
// something useful to say. That is a finding, or the next zone on the way.
func (r *Resolver) askZone(z *zone, q Question, t *trip) (finding, *zone, error) {
	for _, server := range z.servers {
		if t.left == 0 || t.ctx.Err() != nil {
			return finding{}, nil, errTooFar
		}
		t.left--
		step := func(result string) { t.steps = append(t.steps, Step{z.name, server, q, result}) }

		reply, err := r.ask(t.ctx, server, q)
		if err != nil {
			step(err.Error())
			continue
		}
		if found, ok := reply.finding(); ok {
			step(found.String())
			return found, nil, nil
		}
		next, names := reply.referral(z.name)
		if next == nil {
			step("does not know")
			continue
		}
		step("ask the servers of " + next.name)
		if len(next.servers) == 0 {
			err = r.findServers(next, names, t)
		}
		return finding{}, next, err
	}
	return finding{}, nil, errNoReply
}

// ask sends one question to one name server.
func (r *Resolver) ask(ctx context.Context, server netip.Addr, q Question) (reply *Message, err error) {
	ctx, cancel := context.WithTimeout(ctx, patience)
	defer cancel()

	query := &Message{
		ID:       randomID(),
		Question: q,
	}
	accept := func(packet []byte) bool {
		m, err := Parse(packet)
		if err != nil || m.Flags&Reply == 0 {
			return false
		}
		if m.ID != query.ID || m.Question != q {
			return false // not the reply to this question. Keep waiting
		}
		reply = m
		return true
	}
	err = r.network(ctx, server, false, query.Pack(), accept)
	if err == nil && reply.Flags&Truncated != 0 {
		err = r.network(ctx, server, true, query.Pack(), accept)
	}
	return reply, err
}

// randomID is a number that nobody can guess. With a known one, a stranger sends
// a false reply that arrives before the real one, and we believe it.
func randomID() uint16 {
	var b [2]byte
	rand.Read(b[:])
	return binary.BigEndian.Uint16(b[:])
}

// findServers finds the name servers of a zone when we only got their names.
func (r *Resolver) findServers(z *zone, names []string, t *trip) error {
	for _, name := range names {
		a, err := r.resolve(Question{name, A}, t)
		if err != nil {
			continue
		}
		z.servers = addresses(a.Records)
		if len(z.servers) > 0 {
			z.until = goodFor(a.Records, time.Until(z.until))
			return nil // one name server is enough, the others only cost time
		}
	}
	return errNoAddress
}
