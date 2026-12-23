package dns

import (
	"encoding/binary"
	"fmt"
	"net/netip"
	"slices"
	"strings"
	"time"
)

// A reply can say much more than we asked for. The name server of a small shop
// could tell us where the bank is. So nobody looks at the rest: finding only
// reads records with the name of the question, and referral only leads to zones
// further down, on the way to this name.

// finding is what we know about one question: records, an alias, or a "no".
type finding struct {
	code    uint16 // OK or NXDomain
	records []Record
	soa     []Record // with a "no": the record that says how long it is good
	until   time.Time
}

// finding is what a reply says about its question, if it says something.
func (m *Message) finding() (f finding, ok bool) {
	f.records = m.answers(m.Question.Type)
	if f.records == nil {
		f.records = m.answers(CNAME)
	}
	if f.records != nil {
		f.until = goodFor(f.records, maxKeep)
		return f, true
	}

	// A "no": the name does not exist, or it has no record of this type.
	for _, rec := range m.Authority {
		if rec.Type == SOA {
			f.soa = []Record{rec}
		}
	}
	if m.Code() == NXDomain || m.Code() == OK && f.soa != nil {
		f.code = m.Code()
		f.until = goodForNo(f.soa)
		return f, true
	}
	return f, false
}

func (m *Message) answers(kind uint16) (some []Record) {
	for _, rec := range m.Answer {
		if rec.Name == m.Question.Name && rec.Type == kind {
			some = append(some, rec)
		}
	}
	return some
}

const (
	maxKeep   = 24 * time.Hour // an answer, whatever its TTL says
	maxKeepNo = time.Hour      // a "no"
)

// goodFor is the moment when the first one of these records is too old.
func goodFor(records []Record, most time.Duration) time.Time {
	for _, rec := range records {
		most = min(most, time.Duration(rec.TTL)*time.Second)
	}
	return time.Now().Add(most)
}

// goodForNo takes the smaller one of two numbers in the SOA record: its own TTL,
// and the last number in its data (RFC 2308).
func goodForNo(soa []Record) time.Time {
	if soa == nil {
		return time.Now()
	}
	data := soa[0].Data
	last := binary.BigEndian.Uint32(data[len(data)-4:])
	soa[0].TTL = min(soa[0].TTL, last)
	return goodFor(soa, maxKeepNo)
}

// referral is the zone further down that the name server sends us to, and the
// names of its name servers. It has to be closer to the name than the zone we
// are in, otherwise we go in circles.
func (m *Message) referral(from string) (next *zone, names []string) {
	for _, rec := range m.Authority {
		if rec.Type == NS && inside(m.Question.Name, rec.Name) && len(rec.Name) > len(from) {
			next = &zone{name: rec.Name}
			names = append(names, rec.target())
		}
	}
	if next == nil {
		return nil, nil
	}
	// Often their addresses are in the reply too. They have to be, when the name
	// server of example.com is called ns.example.com.
	glue := slices.DeleteFunc(slices.Clone(m.Extra), func(rec Record) bool {
		return !slices.Contains(names, rec.Name)
	})
	next.servers = addresses(glue)
	next.until = goodFor(slices.Concat(m.Authority, glue), maxKeep)
	return next, names
}

func inside(name, zone string) bool {
	return zone == "." || name == zone || strings.HasSuffix(name, "."+zone)
}

func addresses(records []Record) (all []netip.Addr) {
	for _, rec := range records {
		if rec.Type == A && len(rec.Data) == 4 {
			all = append(all, netip.AddrFrom4([4]byte(rec.Data)))
		}
	}
	return all
}

// alias is the other name, if this finding is only an alias.
func (f finding) alias(q Question) (name string, ok bool) {
	if len(f.records) > 0 && f.records[0].Type == CNAME && q.Type != CNAME {
		return f.records[0].target(), true
	}
	return "", false
}

// left are the records with the time that is left, and not the time they had at
// the beginning. The client writes them down too, and starts counting now.
func (f finding) left(records []Record) []Record {
	some := slices.Clone(records)
	for i := range some {
		some[i].TTL = uint32(max(0, time.Until(f.until)).Seconds())
	}
	return some
}

func (f finding) String() string {
	if f.code == NXDomain {
		return "this name does not exist"
	}
	if len(f.records) == 0 {
		return "this name has no record of this type"
	}
	var all []string
	for _, rec := range f.records {
		all = append(all, rec.String())
	}
	return strings.Join(all, ", ")
}

func (rec Record) String() string {
	switch {
	case rec.Type == CNAME || rec.Type == NS || rec.Type == PTR:
		return rec.target()
	case rec.Type == A && len(rec.Data) == 4, rec.Type == AAAA && len(rec.Data) == 16:
		address, _ := netip.AddrFromSlice(rec.Data)
		return address.String()
	}
	return fmt.Sprintf("%d bytes of type %d", len(rec.Data), rec.Type)
}

// ahead says whether a moment is still to come.
func ahead(moment time.Time) bool { return time.Now().Before(moment) }
