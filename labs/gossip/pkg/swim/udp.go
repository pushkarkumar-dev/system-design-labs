package swim

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand/v2"
	"net"
	"net/netip"
	"sync"
	"time"
)

// Process runs one node on a real UDP socket.
type Process struct {
	conn *net.UDPConn

	mu    sync.Mutex // the clock and the socket have a goroutine each
	node  Node
	stats Stats
}

// Stats counts what a process has sent.
type Stats struct {
	Messages int
	Bytes    int
	Failed   int // the system refused them, most likely because they were too long
}

// Listen opens the socket. Its address is also the name of the node, so it must
// be one that the others can reach.
func Listen(version, addr string) (*Process, error) {
	at, err := net.ResolveUDPAddr("udp", addr)
	if err != nil {
		return nil, err
	}
	if at.IP == nil || at.IP.IsUnspecified() {
		return nil, fmt.Errorf("%q is no address that others can send to", addr)
	}
	conn, err := net.ListenUDP("udp", at)
	if err != nil {
		return nil, err
	}
	p := &Process{conn: conn}
	rng := rand.New(rand.NewPCG(rand.Uint64(), rand.Uint64()))
	p.node, err = New(version, p.Addr(), p.send, rng)
	if err != nil {
		return nil, errors.Join(err, conn.Close())
	}
	return p, nil
}

// Run feeds the node with time and messages until the context ends.
func (p *Process) Run(ctx context.Context) {
	defer p.conn.Close()
	go func() {
		for !errors.Is(p.receiveOne(time.Now), net.ErrClosed) {
		}
	}()
	ticker := time.NewTicker(TickInterval)
	defer ticker.Stop()
	for {
		select {
		case now := <-ticker.C:
			p.tick(now)
		case <-ctx.Done():
			return
		}
	}
}

// Addr returns the address and name of the node.
func (p *Process) Addr() string { return p.conn.LocalAddr().String() }

// Join tells the node about another one.
func (p *Process) Join(seed string) error {
	addr, err := net.ResolveUDPAddr("udp", seed)
	if err != nil {
		return err
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	p.node.Join(addr.String())
	return nil
}

// Members returns the list of the node.
func (p *Process) Members() []Member {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.node.Members()
}

// Stats returns what the process has sent so far.
func (p *Process) Stats() Stats {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.stats
}

func (p *Process) tick(now time.Time) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.node.Tick(now)
}

// receiveOne waits for one packet and gives it to the node.
func (p *Process) receiveOne(clock func() time.Time) error {
	packet := make([]byte, 65_536)
	size, from, err := p.conn.ReadFromUDPAddrPort(packet)
	if err != nil {
		return err
	}
	var m Message
	if json.Unmarshal(packet[:size], &m) != nil {
		return nil // not from one of us
	}
	m.From = netip.AddrPortFrom(from.Addr().Unmap(), from.Port()).String()
	p.mu.Lock()
	defer p.mu.Unlock()
	p.node.Receive(clock(), m)
	return nil
}

// send is called by the node, so the lock is ours already.
func (p *Process) send(to string, m Message) {
	packet, err := json.Marshal(m)
	if err == nil {
		var addr netip.AddrPort
		if addr, err = netip.ParseAddrPort(to); err == nil {
			_, err = p.conn.WriteToUDPAddrPort(packet, addr)
		}
	}
	if err != nil {
		p.stats.Failed++
		return
	}
	p.stats.Messages++
	p.stats.Bytes += len(packet)
}
