package dns

import (
	"encoding/binary"
	"log"
	"slices"
	"strings"
	"time"
)

// maxUDP is the most that a client expects in one UDP packet.
const maxUDP = 512

// Serve turns the packet of a client into the packet for the reply. It returns
// nil when there is nothing to say.
func (r *Resolver) Serve(packet []byte, tcp bool) []byte {
	if len(packet) < 12 || packet[2]&0x80 != 0 {
		return nil // answering a reply would start an endless conversation
	}
	query, err := Parse(packet)
	if err != nil {
		reply := append(slices.Clone(packet[:2]), make([]byte, 10)...)
		binary.BigEndian.PutUint16(reply[2:], Reply|FormErr)
		return reply
	}
	reply := &Message{ID: query.ID, Question: query.Question, asked: query.asked}
	reply.Flags = Reply | RecursionAvailable | query.Flags&RecursionDesired
	if opcode := query.Flags >> 11 & 15; opcode != 0 {
		reply.Flags |= NotImp
		return reply.Pack()
	}

	answer, err := r.Resolve(query.Question)
	logSteps(query.Question, answer, err)
	reply.Flags |= answer.Code
	reply.Answer, reply.Authority = answer.Records, answer.Authority

	out := reply.Pack()
	if !tcp && len(out) > maxUDP {
		reply.Flags |= Truncated
		reply.Answer, reply.Authority = nil, nil
		out = reply.Pack()
	}
	return out
}

func logSteps(q Question, a Answer, err error) {
	var b strings.Builder
	for _, step := range a.Steps {
		b.WriteString("\n    " + step.Zone + " (" + step.Server.String() + "): " + step.Asked.Name + " " + step.Result)
	}
	if len(a.Steps) == 0 {
		b.WriteString("\n    from the notes")
	}
	if err != nil {
		b.WriteString("\n    failed: " + err.Error())
	}
	log.Printf("%s type %d%s", q.Name, q.Type, b.String())
}

// Stats are the questions of the clients, and what they have cost so far.
type Stats struct {
	Questions int64 `json:"questions"`
	Sent      int64 `json:"sent"` // questions to name servers
}

// Stats counts since the start of the program.
func (r *Resolver) Stats() Stats {
	return Stats{r.questions.Load(), r.sent.Load()}
}

// Note is one line of the notebook, for people who want to look into it.
type Note struct {
	Name    string `json:"name"`
	Type    uint16 `json:"type"`    // 0 when the name does not exist
	Says    string `json:"says"`    // an address, another name, or a "no"
	Seconds int    `json:"seconds"` // so long it is still good
}

// Notes lists what the resolver has written down and still believes.
func (r *Resolver) Notes() []Note {
	r.mu.Lock()
	defer r.mu.Unlock()
	all := []Note{}
	add := func(name string, kind uint16, says string, until time.Time) {
		if ahead(until) {
			all = append(all, Note{name, kind, says, int(time.Until(until).Seconds())})
		}
	}
	for q, note := range r.notes {
		add(q.Name, q.Type, note.String(), note.until)
	}
	for name, zone := range r.zones {
		var servers []string
		for _, server := range zone.servers {
			servers = append(servers, server.String())
		}
		add(name, NS, "ask "+strings.Join(servers, ", "), zone.until)
	}
	slices.SortFunc(all, func(a, b Note) int {
		return strings.Compare(a.Name+a.Says, b.Name+b.Says)
	})
	return all
}
