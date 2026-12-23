package dns

import (
	"bytes"
	"encoding/binary"
	"errors"
	"strings"
)

// The types of records that a resolver has to understand itself. It hands on
// all others without looking into them.
const (
	A     uint16 = 1  // an IPv4 address
	NS    uint16 = 2  // the name of a name server
	CNAME uint16 = 5  // "this name is only an alias, look under that one"
	SOA   uint16 = 6  // about the zone itself, also how long a "no" is good
	PTR   uint16 = 12 // from an address back to a name
	MX    uint16 = 15 // who takes the mail
	AAAA  uint16 = 28 // an IPv6 address
)

// The flags of a message. The last four bits are the code of a reply.
const (
	Reply              uint16 = 1 << 15
	Authoritative      uint16 = 1 << 10 // "this is my own zone"
	Truncated          uint16 = 1 << 9  // "there was more, ask again over TCP"
	RecursionDesired   uint16 = 1 << 8  // "please find the answer for me"
	RecursionAvailable uint16 = 1 << 7

	OK       uint16 = 0
	FormErr  uint16 = 1 // "I cannot read this"
	ServFail uint16 = 2 // "something went wrong, I do not know"
	NXDomain uint16 = 3 // "this name does not exist"
	NotImp   uint16 = 4 // "I do not do this"
)

// Question asks for the records of one type under one name. Names are always in
// lower case and end with a dot: "www.example.com.", and "." for the root.
type Question struct {
	Name string
	Type uint16
}

// Record is one line of the big phone book.
type Record struct {
	Name string
	Type uint16
	TTL  uint32 // for so many seconds it may be remembered
	Data []byte // for an A record 4 bytes; names in here are written out
}

// Message is a question or a reply.
type Message struct {
	ID       uint16
	Flags    uint16
	Question Question

	Answer    []Record
	Authority []Record // who knows more
	Extra     []Record // the addresses of those who know more

	asked []byte // the question as it was in the packet, with its capital letters
}

// Code is the outcome of a reply.
func (m *Message) Code() uint16 { return m.Flags & 15 }

var (
	errCutOff = errors.New("the packet ends too early")
	errName   = errors.New("this is not a name")
	errOne    = errors.New("not exactly one question about the Internet")
)

// Parse reads a packet. Nothing in the message points into the packet: a cache
// that keeps an address of 4 bytes must not keep the whole packet with it.
func Parse(packet []byte) (*Message, error) {
	r := &reader{packet: packet}
	m := &Message{ID: r.u16(), Flags: r.u16()}
	questions, answer, authority, extra := r.u16(), r.u16(), r.u16(), r.u16()

	start := r.at
	m.Question = Question{r.name(), r.u16()}
	class := r.u16()
	if r.err != nil {
		return nil, r.err
	}
	if questions != 1 || class != 1 {
		return nil, errOne
	}
	m.asked = bytes.Clone(packet[start:r.at])

	m.Answer = r.records(answer)
	m.Authority = r.records(authority)
	m.Extra = r.records(extra)
	return m, r.err
}

// reader walks through a packet. After the first mistake it stands still.
type reader struct {
	packet []byte
	at     int
	err    error
}

func (r *reader) take(n int) []byte {
	if r.err == nil && r.at+n > len(r.packet) {
		r.err = errCutOff
	}
	if r.err != nil {
		return make([]byte, n)
	}
	r.at += n
	return r.packet[r.at-n : r.at]
}

func (r *reader) u16() uint16 { return binary.BigEndian.Uint16(r.take(2)) }
func (r *reader) u32() uint32 { return binary.BigEndian.Uint32(r.take(4)) }

// name reads a name: a length and so many letters, the next length and so many
// letters, until a length is 0. A length from 192 on is no length but a pointer:
// "the rest of this name stands further up in the packet".
func (r *reader) name() string {
	name := ""
	after := -1    // where the packet goes on, once we have followed a pointer
	before := r.at // pointers only go back, so nobody can send us in circles
	for r.err == nil {
		n := int(r.take(1)[0])
		switch {
		case n == 0:
			if after >= 0 {
				r.at = after
			}
			if name == "" {
				return "."
			}
			return name
		case n >= 192:
			to := (n-192)<<8 | int(r.take(1)[0])
			if after < 0 {
				after = r.at
			}
			if to >= before {
				r.err = errName
				return "."
			}
			before, r.at = to, to
		default:
			label := r.take(n)
			name += strings.ToLower(string(label)) + "."
			if n > 63 || len(name) > 254 || !readable(label) {
				r.err = errName
			}
		}
	}
	return "."
}

// readable refuses labels with a dot inside. The label "www.bank" would look
// like two labels in a string, and like a name of somebody else.
func readable(label []byte) bool {
	for _, c := range label {
		if c <= ' ' || c > '~' || c == '.' {
			return false
		}
	}
	return true
}

func (r *reader) records(n uint16) (all []Record) {
	for i := uint16(0); i < n && r.err == nil; i++ {
		all = append(all, r.record())
	}
	return all
}

func (r *reader) record() Record {
	rec := Record{Name: r.name(), Type: r.u16()}
	r.u16() // the class, always the Internet
	rec.TTL = r.u32()
	if rec.TTL > 1<<31-1 {
		rec.TTL = 0
	}
	size := int(r.u16())
	end := r.at + size
	// These types have names in their data, and a pointer in such a name only
	// makes sense inside this packet. So write the names out.
	switch rec.Type {
	case NS, CNAME, PTR:
		rec.Data = appendName(nil, r.name())
	case MX:
		rec.Data = appendName(bytes.Clone(r.take(2)), r.name())
	case SOA:
		rec.Data = appendName(appendName(nil, r.name()), r.name())
		rec.Data = append(rec.Data, r.take(20)...)
	default:
		rec.Data = bytes.Clone(r.take(size))
	}
	if r.err == nil && r.at != end {
		r.err = errCutOff
	}
	return rec
}

// Pack writes the message as a packet. It writes every name in full. That is
// longer than with pointers, but just as valid.
func (m *Message) Pack() []byte {
	var b []byte
	for _, n := range []uint16{
		m.ID, m.Flags, 1, uint16(len(m.Answer)), uint16(len(m.Authority)), uint16(len(m.Extra)),
	} {
		b = binary.BigEndian.AppendUint16(b, n)
	}
	if m.asked != nil {
		b = append(b, m.asked...)
	} else {
		b = appendName(b, m.Question.Name)
		b = binary.BigEndian.AppendUint16(b, m.Question.Type)
		b = binary.BigEndian.AppendUint16(b, 1)
	}
	for _, part := range [][]Record{m.Answer, m.Authority, m.Extra} {
		for _, rec := range part {
			b = appendName(b, rec.Name)
			b = binary.BigEndian.AppendUint16(b, rec.Type)
			b = binary.BigEndian.AppendUint16(b, 1)
			b = binary.BigEndian.AppendUint32(b, rec.TTL)
			b = binary.BigEndian.AppendUint16(b, uint16(len(rec.Data)))
			b = append(b, rec.Data...)
		}
	}
	return b
}

// appendName writes "www.example.com." as 3 www 7 example 3 com 0.
func appendName(b []byte, name string) []byte {
	for label := range strings.SplitSeq(name, ".") {
		if label != "" {
			b = append(b, byte(len(label)))
			b = append(b, label...)
		}
	}
	return append(b, 0)
}

// NewQuestion checks a name that somebody typed in.
func NewQuestion(name string, kind uint16) (Question, error) {
	name = strings.TrimSuffix(strings.ToLower(name), ".") + "."
	if name == "." {
		return Question{name, kind}, nil
	}
	for label := range strings.SplitSeq(strings.TrimSuffix(name, "."), ".") {
		if len(label) == 0 || len(label) > 63 || !readable([]byte(label)) {
			return Question{}, errName
		}
	}
	if len(name) > 254 {
		return Question{}, errName
	}
	return Question{name, kind}, nil
}

// target is the name in the data of an NS or CNAME record.
func (rec Record) target() string {
	r := &reader{packet: rec.Data}
	return r.name()
}
