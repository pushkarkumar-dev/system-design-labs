// Package ws speaks the WebSocket protocol (RFC 6455): the handshake, and the
// frames after it. Every version of the gateway uses it.
package ws

import (
	"encoding/binary"
	"io"
)

// The kinds of frames. The RFC calls this number the opcode.
const (
	more   = 0x0 // the next piece of a message
	text   = 0x1
	hangUp = 0x8
	ping   = 0x9
	pong   = 0xA
)

// MaxMessage is the longest message we take.
const MaxMessage = 64 << 10

// Frame is one piece on the wire:
//
//	byte 0    last piece (1 bit), reserved (3), kind (4)
//	byte 1    masked (1 bit), length (7)
//	then      2 more bytes of length when it says 126, 8 more when it says 127
//	then      4 bytes of mask, if there is one
//	then      the body
type Frame struct {
	Last   bool
	Kind   byte
	Masked bool
	Body   []byte
}

// refusal is a reason to end a connection, with its number from the RFC.
type refusal struct {
	code uint16
	why  string
}

func (r refusal) Error() string { return r.why }

// ReadFrame reads one frame and takes its mask off.
func ReadFrame(r io.Reader) (Frame, error) {
	head := make([]byte, 2)
	if _, err := io.ReadFull(r, head); err != nil {
		return Frame{}, err
	}
	f := Frame{
		Last:   head[0]&0x80 != 0,
		Kind:   head[0] & 0x0F,
		Masked: head[1]&0x80 != 0,
	}
	if head[0]&0x70 != 0 {
		return f, refusal{1002, "a reserved bit is set"}
	}

	// The length has no sign. As a signed number, a very long length would turn
	// negative, and pass every "is it too long?".
	size := uint64(head[1] & 0x7F)
	var err error
	switch size {
	case 126:
		size, err = readNumber(r, 2)
	case 127:
		size, err = readNumber(r, 8)
	}
	if err != nil {
		return f, err
	}
	if size > MaxMessage {
		return f, refusal{1009, "the message is too long"}
	}

	var mask [4]byte
	if f.Masked {
		if _, err := io.ReadFull(r, mask[:]); err != nil {
			return f, err
		}
	}
	f.Body = make([]byte, size)
	if _, err := io.ReadFull(r, f.Body); err != nil {
		return f, err
	}
	for i := range f.Body {
		f.Body[i] ^= mask[i%4]
	}
	return f, nil
}

func readNumber(r io.Reader, size int) (uint64, error) {
	var b [8]byte
	_, err := io.ReadFull(r, b[8-size:])
	return binary.BigEndian.Uint64(b[:]), err
}

// writeFrame sends a frame from the server, which has no mask.
//
// Head and body go out in one Write. Two goroutines write to a connection: one
// sends the messages, the other one answers pings. A connection finishes one
// Write before it starts the next, so their frames never mix.
func writeFrame(w io.Writer, kind byte, body []byte) error {
	frame := head(kind, len(body), 0)
	frame = append(frame, body...)
	_, err := w.Write(frame)
	return err
}

// head writes the first bytes of a frame that is whole. `masked` is 0 or 0x80.
func head(kind byte, size int, masked byte) []byte {
	first := 0x80 | kind
	switch {
	case size < 126:
		return []byte{first, masked | byte(size)}
	case size < 1<<16:
		return binary.BigEndian.AppendUint16([]byte{first, masked | 126}, uint16(size))
	default:
		return binary.BigEndian.AppendUint64([]byte{first, masked | 127}, uint64(size))
	}
}
