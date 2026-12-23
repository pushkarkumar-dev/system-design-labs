package dns_test

import (
	"context"
	"fmt"
	"net/netip"
	"os"
	"strconv"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/dns-resolver/pkg/dns"
	"github.com/pushkar1005/system-design-labs/labs/dns-resolver/pkg/world"
)

// The page of this lab has its own small resolver. testdata/page_cases.txt says
// what it did with a row of events, and here the real one has to do the same.
func TestThePageDoesWhatTheCodeDoes(t *testing.T) {
	text, err := os.ReadFile("testdata/page_cases.txt")
	if err != nil {
		t.Fatal(err)
	}
	cases := 0
	for i, block := range strings.Split(strings.TrimSpace(string(text)), "\n\n") {
		if strings.HasPrefix(block, "#") {
			continue
		}
		cases++
		lines := strings.Split(block, "\n")
		version, err := strconv.Atoi(strings.TrimPrefix(lines[0], "case v"))
		if err != nil {
			t.Fatal(err)
		}
		t.Run(fmt.Sprintf("%d v%d", i, version), func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				play(t, version, lines[1:])
			})
		})
	}
	if cases < 15 {
		t.Fatalf("only %d cases", cases)
	}
}

func play(t *testing.T, version int, lines []string) {
	w := world.New()
	lying := false
	liar := stranger(w.Network, func(q *dns.Message) *dns.Message {
		return &dns.Message{ID: q.ID + 1, Flags: dns.Reply, Question: q.Question, Answer: bad(q.Question.Name)}
	})
	network := w.Network
	r := dns.New(version, func(ctx context.Context, server netip.Addr, tcp bool, question []byte, accept func([]byte) bool) error {
		if lying {
			return liar(ctx, server, tcp, question, accept)
		}
		return network(ctx, server, tcp, question, accept)
	}, world.Root)

	for _, line := range lines {
		words := strings.Fields(line)
		switch words[0] {
		case "wait":
			seconds, _ := strconv.Atoi(words[1])
			time.Sleep(time.Duration(seconds) * time.Second)
		case "move":
			w.Move(words[1], words[2])
		case "down":
			w.SetDown(words[1], true)
		default:
			lying = words[0] == "liar"
			before := w.Asked()
			a, _ := r.Resolve(dns.Question{Name: words[1], Type: dns.A})
			address, left := "none", uint32(0)
			for _, rec := range a.Records {
				if rec.Type == dns.A && address == "none" {
					address, left = rec.String(), rec.TTL
				}
			}
			// An alias has a time too, and the shortest one counts.
			for _, rec := range a.Records {
				left = min(left, rec.TTL)
			}
			got := fmt.Sprintf("%s %s code=%d sent=%d left=%d address=%s",
				words[0], words[1], a.Code, w.Asked()-before, left, address)
			if got != line {
				t.Errorf("the page says %q, the code does %q", line, got)
			}
		}
	}
}
