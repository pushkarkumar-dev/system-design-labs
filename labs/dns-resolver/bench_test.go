package dnsresolver

import (
	"fmt"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/dns-resolver/pkg/dns"
	"github.com/pushkar1005/system-design-labs/labs/dns-resolver/pkg/world"
)

// How long our own code takes. The name servers are inside this program and
// answer at once, so nothing in here is the time that a real network needs.

// The name is in the notes. v0 has no notes, it goes the whole way each time.
func BenchmarkKnownName(b *testing.B) {
	for version := range 3 {
		b.Run(fmt.Sprint("v", version), func(b *testing.B) {
			r := dns.New(version, world.New().Network, world.Root)
			q := dns.Question{Name: "www.example.com.", Type: dns.A}
			before := r.Stats().Sent
			for b.Loop() {
				if a, err := r.Resolve(q); err != nil || len(a.Records) != 1 {
					b.Fatal(a, err)
				}
			}
			b.ReportMetric(float64(r.Stats().Sent-before)/float64(b.N), "questions/op")
		})
	}
}

// Every name is a new one in a zone that we know.
func BenchmarkNewNameInAKnownZone(b *testing.B) {
	for version := range 3 {
		b.Run(fmt.Sprint("v", version), func(b *testing.B) {
			r := dns.New(version, world.New().Network, world.Root)
			for i := 0; b.Loop(); i++ {
				q := dns.Question{Name: fmt.Sprintf("n%d.example.com.", i), Type: dns.A}
				if a, err := r.Resolve(q); err != nil || a.Code != dns.NXDomain {
					b.Fatal(a, err)
				}
			}
			b.ReportMetric(float64(r.Stats().Sent)/float64(b.N), "questions/op")
		})
	}
}

// Reading one reply packet.
func BenchmarkParse(b *testing.B) {
	q := dns.Question{Name: "www.shop.test.", Type: dns.A}
	a, _ := dns.New(2, world.New().Network, world.Root).Resolve(q)
	packet := (&dns.Message{Flags: dns.Reply, Question: q, Answer: a.Records}).Pack()
	b.SetBytes(int64(len(packet)))
	for b.Loop() {
		if _, err := dns.Parse(packet); err != nil {
			b.Fatal(err)
		}
	}
}
