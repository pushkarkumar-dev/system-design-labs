// Package world is a very small Internet inside the program, with name servers
// for a handful of names. It is for the tests, and for trying the resolver out
// without a network. The names and addresses are reserved for examples.
package world

import (
	"bufio"
	"context"
	"encoding/binary"
	"fmt"
	"net/netip"
	"strings"
	"sync"

	"github.com/pushkar1005/system-design-labs/labs/dns-resolver/pkg/dns"
)

// The zones. Each one starts with its name and the address of its name server.
// The records of a zone below it (NS, and the address that goes with it) say
// where to go on.
const zones = `
zone . 198.51.100.1
	com.               172800 NS    ns.com.
	ns.com.            172800 A     198.51.100.2
	test.              172800 NS    ns.test.
	ns.test.           172800 A     198.51.100.3
	org.               172800 NS    ns.org.
	ns.org.            172800 A     198.51.100.4

zone com. 198.51.100.2
	example.com.       172800 NS    ns1.example.com.
	ns1.example.com.   172800 A     192.0.2.53

zone org. 198.51.100.4

zone example.com. 192.0.2.53
	example.com.       300    A     192.0.2.80
	www.example.com.   300    A     192.0.2.80
	mail.example.com.  300    A     192.0.2.25
	mail.example.com.  300    A     192.0.2.26
	ns1.example.com.   172800 A     192.0.2.53

zone test. 198.51.100.3
	shop.test.         172800 NS    ns1.example.com.
	bank.test.         172800 NS    ns.bank.test.
	ns.bank.test.      172800 A     203.0.113.53

zone shop.test. 192.0.2.53
	www.shop.test.     300    CNAME www.example.com.
	a.shop.test.       300    CNAME b.shop.test.
	b.shop.test.       300    CNAME a.shop.test.

zone bank.test. 203.0.113.53
	www.bank.test.     60     A     203.0.113.80
`

// Root is the address of the only root server in this world.
var Root = []netip.Addr{netip.MustParseAddr("198.51.100.1")}

// World is the name servers and what they say.
type World struct {
	mu    sync.Mutex
	zones []*zone
	down  map[netip.Addr]bool
	asked int
}

type zone struct {
	name    string
	server  netip.Addr
	records []dns.Record
}

// New builds the world from the list above.
func New() *World {
	w := &World{down: map[netip.Addr]bool{}}
	for lines := bufio.NewScanner(strings.NewReader(zones)); lines.Scan(); {
		var a, b, c, d string
		fmt.Sscan(lines.Text(), &a, &b, &c, &d)
		if a == "zone" {
			w.zones = append(w.zones, &zone{name: b, server: netip.MustParseAddr(c)})
		} else if a != "" {
			w.add(w.zones[len(w.zones)-1], a, b, c, d)
		}
	}
	return w
}

func (w *World) add(z *zone, name, ttl, kind, value string) {
	rec := dns.Record{Name: name}
	fmt.Sscan(ttl, &rec.TTL)
	switch kind {
	case "A":
		rec.Type, rec.Data = dns.A, netip.MustParseAddr(value).AsSlice()
	case "NS":
		rec.Type, rec.Data = dns.NS, packed(value)
	case "CNAME":
		rec.Type, rec.Data = dns.CNAME, packed(value)
	}
	z.records = append(z.records, rec)
}

// packed is a name as it stands in a packet.
func packed(name string) []byte {
	question := (&dns.Message{Question: dns.Question{Name: name}}).Pack()
	return question[12 : len(question)-4]
}

// Asked is how many questions have reached a name server so far.
func (w *World) Asked() int {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.asked
}

// SetDown switches a name server off or on.
func (w *World) SetDown(server string, down bool) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.down[netip.MustParseAddr(server)] = down
}

// Move gives a name another address.
func (w *World) Move(name, address string) {
	w.mu.Lock()
	defer w.mu.Unlock()
	for _, z := range w.zones {
		for i, rec := range z.records {
			if rec.Name == name && rec.Type == dns.A {
				z.records[i].Data = netip.MustParseAddr(address).AsSlice()
			}
		}
	}
}

// Hand gives a zone to another name server. The old one is switched off, and the
// zone above knows the new one.
func (w *World) Hand(name, server string) {
	w.mu.Lock()
	defer w.mu.Unlock()
	for _, z := range w.zones {
		if z.name == name {
			w.down[z.server] = true
			for _, above := range w.zones {
				for i, rec := range above.records {
					if rec.Type == dns.A && string(rec.Data) == string(z.server.AsSlice()) {
						above.records[i].Data = netip.MustParseAddr(server).AsSlice()
					}
				}
			}
			z.server = netip.MustParseAddr(server)
		}
	}
}

// Network brings questions to the name servers of this world.
func (w *World) Network(ctx context.Context, server netip.Addr, _ bool, question []byte,
	accept func(packet []byte) bool) error {
	w.mu.Lock()
	w.asked++
	reply := w.reply(server, question)
	w.mu.Unlock()
	if reply == nil || !accept(reply) {
		<-ctx.Done() // nobody there
		return fmt.Errorf("no reply")
	}
	return nil
}

// reply is what a name server says that knows only its own zones.
func (w *World) reply(server netip.Addr, question []byte) []byte {
	m, err := dns.Parse(question)
	if err != nil || w.down[server] {
		return nil
	}
	q := m.Question
	var mine *zone
	for _, z := range w.zones {
		if z.server == server && within(q.Name, z.name) && (mine == nil || len(z.name) > len(mine.name)) {
			mine = z
		}
	}
	m.Flags = dns.Reply | 5 // "refused"
	if mine == nil {
		return m.Pack()
	}

	exists := false
	m.Flags = dns.Reply
	for _, rec := range mine.records {
		switch {
		case rec.Type == dns.NS && rec.Name != mine.name && within(q.Name, rec.Name):
			m.Authority = append(m.Authority, rec)
			m.Extra = append(m.Extra, mine.address(rec)...)
		case rec.Name == q.Name && (rec.Type == q.Type || rec.Type == dns.CNAME):
			m.Answer = append(m.Answer, rec)
		case within(rec.Name, q.Name):
			exists = true
		}
	}
	if len(m.Authority) > 0 {
		m.Answer = nil
		return m.Pack()
	}
	m.Flags |= dns.Authoritative
	if len(m.Answer) == 0 {
		m.Authority = []dns.Record{mine.soa()}
		if !exists {
			m.Flags |= dns.NXDomain
		}
	}
	return m.Pack()
}

// address is the address of a name server, if this zone knows it.
func (z *zone) address(ns dns.Record) (all []dns.Record) {
	for _, rec := range z.records {
		if rec.Type == dns.A && rec.Name == ns.String() {
			all = append(all, rec)
		}
	}
	return all
}

// soa says that a "no" of this zone is good for 60 seconds.
func (z *zone) soa() dns.Record {
	data := append(packed("ns."+z.name), packed("admin."+z.name)...)
	for _, n := range []uint32{1, 7200, 3600, 1209600, 60} {
		data = binary.BigEndian.AppendUint32(data, n)
	}
	return dns.Record{Name: z.name, Type: dns.SOA, TTL: 3600, Data: data}
}

func within(name, zone string) bool {
	return zone == "." || name == zone || strings.HasSuffix(name, "."+zone)
}
