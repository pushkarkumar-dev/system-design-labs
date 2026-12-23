package swim

import (
	"net"
	"slices"
	"testing"
	"time"
)

func listen(t *testing.T, version string) *Process {
	t.Helper()
	p, err := Listen(version, "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { p.conn.Close() })
	return p
}

// Two processes on real sockets. The test turns the clock and hands over every
// packet, so nobody has to sleep.
func TestTwoProcesses(t *testing.T) {
	for _, version := range versions {
		a, b := listen(t, version), listen(t, version)
		now := time.Now()
		clock := func() time.Time { return now }
		if err := b.Join(a.Addr()); err != nil {
			t.Fatal(err)
		}
		want := []string{a.Addr(), b.Addr()}
		slices.Sort(want)
		for step := 0; !slices.Equal(names(a), want); step++ {
			if step == 10 {
				t.Fatalf("%s: a has not heard of b: %v", version, a.Members())
			}
			before := b.Stats().Messages
			b.tick(now)
			for range b.Stats().Messages - before {
				if err := a.receiveOne(clock); err != nil {
					t.Fatal(err)
				}
			}
			now = now.Add(TickInterval)
		}
		if s := b.Stats(); s.Messages == 0 || s.Bytes == 0 || s.Failed != 0 {
			t.Errorf("%s: strange statistics: %+v", version, s)
		}
	}
}

func names(p *Process) []string {
	var addrs []string
	for _, m := range p.Members() {
		addrs = append(addrs, m.Addr)
	}
	return addrs
}

// A packet from somebody else must not stop a node.
func TestAStrangePacket(t *testing.T) {
	p := listen(t, "v3")
	other, err := net.Dial("udp", p.Addr())
	if err != nil {
		t.Fatal(err)
	}
	defer other.Close()
	for _, packet := range []string{"hello", `{"kind":"list","news":[{"addr":"a:1","status":"zombie"}]}`} {
		if _, err := other.Write([]byte(packet)); err != nil {
			t.Fatal(err)
		}
		if err := p.receiveOne(time.Now); err != nil {
			t.Fatal(err)
		}
	}
	if n := len(p.Members()); n != 1 {
		t.Errorf("want only the node itself on its list, got %v", p.Members())
	}
}

// The address is the name of the node, and others send to it.
func TestAnAddressForOthers(t *testing.T) {
	for _, addr := range []string{":7946", "0.0.0.0:7946", "nonsense"} {
		if p, err := Listen("v3", addr); err == nil {
			p.conn.Close()
			t.Errorf("%q: nobody can send to that", addr)
		}
	}
}
