package dns

import (
	"context"
	"encoding/binary"
	"io"
	"net"
	"net/netip"
)

// Network carries a question to a name server. Whatever comes back goes to
// accept, until accept takes it: a packet can come from anybody.
type Network func(ctx context.Context, server netip.Addr, tcp bool, question []byte,
	accept func(packet []byte) bool) error

// Internet is the real network.
func Internet(ctx context.Context, server netip.Addr, tcp bool, question []byte,
	accept func(packet []byte) bool) error {
	kind := "udp"
	if tcp {
		kind = "tcp"
	}
	// A new connection has a new random port. A stranger has to guess it too.
	conn, err := new(net.Dialer).DialContext(ctx, kind, netip.AddrPortFrom(server, 53).String())
	if err != nil {
		return err
	}
	defer conn.Close()
	if deadline, ok := ctx.Deadline(); ok {
		conn.SetDeadline(deadline)
	}
	if err := Write(conn, question, tcp); err != nil {
		return err
	}
	for {
		packet, err := Read(conn, tcp)
		if err != nil {
			return err
		}
		if accept(packet) {
			return nil
		}
	}
}

// Read gets one message. TCP is a stream without gaps, so there each message
// starts with its length.
func Read(conn io.Reader, tcp bool) ([]byte, error) {
	if !tcp {
		packet := make([]byte, 65535)
		n, err := conn.Read(packet)
		return packet[:n], err
	}
	var size [2]byte
	if _, err := io.ReadFull(conn, size[:]); err != nil {
		return nil, err
	}
	packet := make([]byte, binary.BigEndian.Uint16(size[:]))
	_, err := io.ReadFull(conn, packet)
	return packet, err
}

// Write sends one message.
func Write(conn io.Writer, packet []byte, tcp bool) error {
	if tcp {
		packet = append(binary.BigEndian.AppendUint16(nil, uint16(len(packet))), packet...)
	}
	_, err := conn.Write(packet)
	return err
}

// RootServers are the only addresses that a resolver has to know by heart. The
// list changes every few years: https://www.iana.org/domains/root/servers
var RootServers = []netip.Addr{
	netip.MustParseAddr("198.41.0.4"),     // a.root-servers.net
	netip.MustParseAddr("170.247.170.2"),  // b
	netip.MustParseAddr("192.33.4.12"),    // c
	netip.MustParseAddr("199.7.91.13"),    // d
	netip.MustParseAddr("192.203.230.10"), // e
	netip.MustParseAddr("192.5.5.241"),    // f
	netip.MustParseAddr("192.112.36.4"),   // g
	netip.MustParseAddr("198.97.190.53"),  // h
	netip.MustParseAddr("192.36.148.17"),  // i
	netip.MustParseAddr("192.58.128.30"),  // j
	netip.MustParseAddr("193.0.14.129"),   // k
	netip.MustParseAddr("199.7.83.42"),    // l
	netip.MustParseAddr("202.12.27.33"),   // m
}
