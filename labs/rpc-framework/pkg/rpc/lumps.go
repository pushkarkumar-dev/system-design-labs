package rpc

import "net"

// Lumps is a connection whose bytes arrive in lumps of Size bytes. One Read
// gets what is left of one lump, and never more. TCP is allowed to do that. On
// a real network a lump has about 1,400 bytes; with a small Size you see the
// same thing happen to short messages.
type Lumps struct {
	net.Conn
	Size int
	left int // of the lump that is arriving
}

func (l *Lumps) Read(p []byte) (int, error) {
	if l.left == 0 {
		l.left = l.Size
	}
	n, err := l.Conn.Read(p[:min(len(p), l.left)])
	l.left -= n
	return n, err
}
