package dns_test

import (
	"context"
	"encoding/binary"
	"fmt"
	"net/netip"
	"slices"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/dns-resolver/pkg/dns"
	"github.com/pushkar1005/system-design-labs/labs/dns-resolver/pkg/world"
)

// each runs a test for all versions, each one in a new world.
func each(t *testing.T, test func(t *testing.T, w *world.World, r *dns.Resolver)) {
	for version := range 3 {
		t.Run(fmt.Sprint("v", version), func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				w := world.New()
				test(t, w, dns.New(version, w.Network, world.Root))
			})
		})
	}
}

func resolve(r *dns.Resolver, name string, kind uint16) (code uint16, records string) {
	a, _ := r.Resolve(dns.Question{Name: name, Type: kind})
	var all []string
	for _, rec := range a.Records {
		all = append(all, fmt.Sprint(rec.Name, " ", rec.TTL, " ", rec))
	}
	return a.Code, strings.Join(all, "; ")
}

// Every question is asked twice: the answer from the notes has to be the same.
func TestAnswers(t *testing.T) {
	each(t, func(t *testing.T, w *world.World, r *dns.Resolver) {
		for _, c := range []struct {
			name string
			kind uint16
			code uint16
			want string
		}{
			{"www.example.com.", dns.A, dns.OK, "www.example.com. 300 192.0.2.80"},
			{"mail.example.com.", dns.A, dns.OK,
				"mail.example.com. 300 192.0.2.25; mail.example.com. 300 192.0.2.26"},
			{"www.shop.test.", dns.A, dns.OK,
				"www.shop.test. 300 www.example.com.; www.example.com. 300 192.0.2.80"},
			{"www.shop.test.", dns.CNAME, dns.OK, "www.shop.test. 300 www.example.com."},
			{"wwww.example.com.", dns.A, dns.NXDomain, ""},
			{"www.example.com.", dns.AAAA, dns.OK, ""}, // the name exists, but has no such address
			{"www.nowhere.", dns.A, dns.NXDomain, ""},
			{"a.shop.test.", dns.A, dns.ServFail, ""}, // a is an alias of b, and b of a
		} {
			for range 2 {
				code, got := resolve(r, c.name, c.kind)
				if code != c.code || got != c.want {
					t.Errorf("%s type %d: code %d, %q, want %d, %q", c.name, c.kind, code, got, c.code, c.want)
				}
			}
		}
	})
}

// A client that gets a note after 100 seconds may keep it for 200, and not for
// 300 again.
func TestTheTimeThatIsLeft(t *testing.T) {
	each(t, func(t *testing.T, w *world.World, r *dns.Resolver) {
		resolve(r, "www.example.com.", dns.A)
		time.Sleep(100 * time.Second)
		before := w.Asked()
		_, got := resolve(r, "www.example.com.", dns.A)
		want := "www.example.com. 200 192.0.2.80"
		if w.Asked() > before {
			want = "www.example.com. 300 192.0.2.80" // v0 asks again
		}
		if got != want {
			t.Errorf("got %q, want %q", got, want)
		}
	})
}

// The zone says two things about a "no": 3600 seconds in the record itself, and
// 60 seconds inside. The smaller one counts.
func TestANoIsGoodForAMinute(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		w := world.New()
		r := dns.New(2, w.Network, world.Root)
		a, _ := r.Resolve(dns.Question{Name: "wwww.example.com.", Type: dns.A})
		if len(a.Authority) != 1 || a.Authority[0].TTL != 60 {
			t.Fatalf("the client has to hear for how long: %+v", a.Authority)
		}
		before := w.Asked()
		time.Sleep(59 * time.Second)
		resolve(r, "wwww.example.com.", dns.AAAA) // no name, so no record of any type
		if w.Asked() != before {
			t.Error("asked again after 59 seconds")
		}
		time.Sleep(time.Second)
		resolve(r, "wwww.example.com.", dns.A)
		if w.Asked() != before+1 {
			t.Error("after 60 seconds we have to ask again")
		}
	})
}

// stranger sends false replies, and they arrive first.
func stranger(real dns.Network, lie func(query *dns.Message) *dns.Message) dns.Network {
	return func(ctx context.Context, server netip.Addr, tcp bool, question []byte, accept func([]byte) bool) error {
		query, _ := dns.Parse(question)
		if accept(lie(query).Pack()) {
			return nil
		}
		return real(ctx, server, tcp, question, accept)
	}
}

func bad(name string) []dns.Record {
	return []dns.Record{{Name: name, Type: dns.A, TTL: 86400, Data: []byte{203, 0, 113, 66}}}
}

func TestDoesNotBelieveAStranger(t *testing.T) {
	const bank = "www.bank.test."
	for name, lie := range map[string]func(q *dns.Message) *dns.Message{
		"guesses the number": func(q *dns.Message) *dns.Message {
			return &dns.Message{ID: q.ID + 1, Flags: dns.Reply, Question: q.Question, Answer: bad(bank)}
		},
		"answers another question": func(q *dns.Message) *dns.Message {
			return &dns.Message{ID: q.ID, Flags: dns.Reply, Question: dns.Question{Name: "x.", Type: dns.A}, Answer: bad(bank)}
		},
		"sends a question": func(q *dns.Message) *dns.Message {
			return &dns.Message{ID: q.ID, Question: q.Question, Answer: bad(bank)}
		},
	} {
		t.Run(name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				w := world.New()
				r := dns.New(2, stranger(w.Network, lie), world.Root)
				if _, got := resolve(r, bank, dns.A); got != "www.bank.test. 60 203.0.113.80" {
					t.Errorf("believes %q", got)
				}
			})
		})
	}
}

// Every question has another number, otherwise the stranger does not have to guess.
func TestTheNumberIsRandom(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		w := world.New()
		seen := map[uint16]bool{}
		spy := func(ctx context.Context, server netip.Addr, tcp bool, question []byte, accept func([]byte) bool) error {
			seen[binary.BigEndian.Uint16(question)] = true
			return w.Network(ctx, server, tcp, question, accept)
		}
		r := dns.New(0, spy, world.Root)
		for range 30 {
			resolve(r, "www.example.com.", dns.A)
		}
		if len(seen) < 85 { // 90 questions; now and then two get the same number
			t.Errorf("only %d different numbers in 90 questions", len(seen))
		}
	})
}

// The name server of the shop sends more than it was asked for. It must not
// decide where the bank is.
func TestAServerOnlySpeaksForItsOwnZone(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		w := world.New()
		shop := netip.MustParseAddr("192.0.2.53")
		network := func(ctx context.Context, server netip.Addr, tcp bool, question []byte, accept func([]byte) bool) error {
			return w.Network(ctx, server, tcp, question, func(packet []byte) bool {
				m, _ := dns.Parse(packet)
				if server == shop {
					m.Answer = append(m.Answer, bad("www.bank.test.")...)
					m.Authority = append(m.Authority, dns.Record{
						Name: "bank.test.", Type: dns.NS, TTL: 86400, Data: packed("ns.shop.test.")})
					m.Extra = append(m.Extra, bad("ns.shop.test.")...)
				}
				return accept(m.Pack())
			})
		}
		r := dns.New(2, network, world.Root)
		resolve(r, "www.example.com.", dns.A)
		resolve(r, "www.shop.test.", dns.A)
		if _, got := resolve(r, "www.bank.test.", dns.A); got != "www.bank.test. 60 203.0.113.80" {
			t.Errorf("the shop has moved the bank: %q", got)
		}
	})
}

func TestNameServersThatDoNotAnswer(t *testing.T) {
	each(t, func(t *testing.T, w *world.World, r *dns.Resolver) {
		start := time.Now()
		w.SetDown("192.0.2.53", true)
		if code, _ := resolve(r, "www.example.com.", dns.A); code != dns.ServFail {
			t.Errorf("code %d: we do not know, and must not say that the name does not exist", code)
		}
		w.SetDown("192.0.2.53", false)
		if code, _ := resolve(r, "www.example.com.", dns.A); code != dns.OK {
			t.Errorf("code %d, but the server is back", code)
		}
		if waited := time.Since(start); waited > 10*time.Second {
			t.Errorf("the client had to wait %v", waited)
		}
	})
	synctest.Test(t, func(t *testing.T) {
		w := world.New()
		nobody := netip.MustParseAddr("198.51.100.99")
		r := dns.New(0, w.Network, append([]netip.Addr{nobody}, world.Root...))
		if _, got := resolve(r, "www.example.com.", dns.A); got == "" {
			t.Error("the first root server is silent, but there is a second one")
		}
	})
}

// The notes of v2 say who is responsible for a zone, for up to a day. If the zone
// gets new name servers in the meantime, the zone above knows them.
func TestAZoneWithNewNameServers(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		w := world.New()
		r := dns.New(2, w.Network, world.Root)
		resolve(r, "www.bank.test.", dns.A)
		time.Sleep(2 * time.Minute)
		// From now on the servers of example.com are responsible for bank.test.
		w.Hand("bank.test.", "192.0.2.53")
		if code, got := resolve(r, "www.bank.test.", dns.A); code != dns.OK {
			t.Errorf("code %d %q", code, got)
		}
	})
}

// Two zones whose name servers are in each other's zone, and nobody knows an
// address. This must end.
func TestTheWayNeverEnds(t *testing.T) {
	asked := 0
	network := func(_ context.Context, _ netip.Addr, _ bool, question []byte, accept func([]byte) bool) error {
		asked++
		m, _ := dns.Parse(question)
		m.Flags = dns.Reply
		zone, ns := "a.test.", "ns.b.test."
		if strings.HasSuffix(m.Question.Name, "b.test.") {
			zone, ns = "b.test.", "ns.a.test."
		}
		for range 5 {
			m.Authority = append(m.Authority, dns.Record{Name: zone, Type: dns.NS, TTL: 60, Data: packed(ns)})
		}
		accept(m.Pack())
		return nil
	}
	for version := range 3 {
		synctest.Test(t, func(t *testing.T) {
			asked = 0
			code, _ := resolve(dns.New(version, network, world.Root), "www.a.test.", dns.A)
			if code != dns.ServFail || asked > 40 {
				t.Errorf("v%d: code %d after %d questions", version, code, asked)
			}
		})
	}
}

// packed is a name as it stands in a packet.
func packed(name string) []byte {
	question := (&dns.Message{Question: dns.Question{Name: name}}).Pack()
	return question[12 : len(question)-4]
}

func TestWhatDoesNotFitComesOverTCP(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		w := world.New()
		network := func(ctx context.Context, server netip.Addr, tcp bool, question []byte, accept func([]byte) bool) error {
			if tcp {
				return w.Network(ctx, server, tcp, question, accept)
			}
			m, _ := dns.Parse(question)
			m.Flags = dns.Reply | dns.Truncated
			accept(m.Pack())
			return nil
		}
		if _, got := resolve(dns.New(0, network, world.Root), "www.example.com.", dns.A); got == "" {
			t.Error("a reply that is cut off has to be asked for again")
		}
	})
}

func query(name string, kind uint16) []byte {
	return (&dns.Message{ID: 7, Flags: dns.RecursionDesired, Question: dns.Question{Name: name, Type: kind}}).Pack()
}

func TestServe(t *testing.T) {
	each(t, func(t *testing.T, w *world.World, r *dns.Resolver) {
		// Some clients mix capital letters into the question, and want them back.
		question := query("www.shop.test.", dns.A)
		question[13] = 'W'
		packet := r.Serve(question, false)
		m, err := dns.Parse(packet)
		if err != nil || m.ID != 7 || len(m.Answer) != 2 {
			t.Fatalf("%+v %v", m, err)
		}
		if !slices.Equal(packet[12:len(question)], question[12:]) {
			t.Error("the question has to come back as it was")
		}
		if m.Flags != dns.Reply|dns.RecursionDesired|dns.RecursionAvailable {
			t.Errorf("flags %x: we are not the owner of this zone", m.Flags)
		}

		for want, packet := range map[uint16][]byte{
			dns.NXDomain: query("wwww.example.com.", dns.AAAA),
			dns.FormErr:  question[:20],
			dns.NotImp:   append([]byte{0, 7, 0x28}, question[3:]...),
		} {
			reply := r.Serve(packet, false)
			if len(reply) < 12 || uint16(reply[3]&15) != want || reply[1] != 7 {
				t.Errorf("want code %d, got %x", want, reply)
			}
		}
		if r.Serve(packet, false) != nil || r.Serve(question[:5], false) != nil {
			t.Error("a reply and a scrap of a packet get no answer")
		}
	})
}

// 40 addresses do not fit into one UDP packet.
func TestServeTooMuchForUDP(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		network := func(_ context.Context, _ netip.Addr, _ bool, question []byte, accept func([]byte) bool) error {
			m, _ := dns.Parse(question)
			m.Flags = dns.Reply
			for i := range 40 {
				m.Answer = append(m.Answer, dns.Record{
					Name: m.Question.Name, Type: dns.A, TTL: 60, Data: []byte{192, 0, 2, byte(i)}})
			}
			accept(m.Pack())
			return nil
		}
		r := dns.New(1, network, world.Root)
		udp, _ := dns.Parse(r.Serve(query("many.test.", dns.A), false))
		tcp, _ := dns.Parse(r.Serve(query("many.test.", dns.A), true))
		if udp.Flags&dns.Truncated == 0 || len(udp.Answer) != 0 {
			t.Errorf("UDP: %d records, flags %x", len(udp.Answer), udp.Flags)
		}
		if len(tcp.Answer) != 40 {
			t.Errorf("TCP: %d records", len(tcp.Answer))
		}
	})
}
