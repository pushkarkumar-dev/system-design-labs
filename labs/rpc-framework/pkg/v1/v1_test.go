package v1

import (
	"bytes"
	"io"
	"net"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/rpc"
)

// bytesOnly is a connection that can only be read.
type bytesOnly struct {
	net.Conn
	from io.Reader
}

func (b bytesOnly) Read(p []byte) (int, error) { return b.from.Read(p) }

func TestMessagesArriveWholeInLumpsOfAnySize(t *testing.T) {
	messages := []string{`{"method":"Stock.Count","args":"tea"}`, "", "x"}
	var wire bytes.Buffer
	for _, m := range messages {
		if err := writeFrame(&wire, []byte(m)); err != nil {
			t.Fatal(err)
		}
	}
	for size := 1; size <= wire.Len(); size++ {
		r := &rpc.Lumps{Conn: bytesOnly{from: bytes.NewReader(wire.Bytes())}, Size: size}
		for _, want := range messages {
			got, err := readFrame(r)
			if err != nil || string(got) != want {
				t.Fatalf("lumps of %d bytes: got %q, %v, want %q", size, got, err, want)
			}
		}
	}
}

func TestTheBytesOnTheWire(t *testing.T) {
	var wire bytes.Buffer
	writeFrame(&wire, []byte("tea"))
	if want := []byte{0, 0, 0, 3, 't', 'e', 'a'}; !bytes.Equal(wire.Bytes(), want) {
		t.Errorf("got %v, want %v", wire.Bytes(), want)
	}
}

// Somebody who talks without a length: the letters {"me are read as the number
// 2,065,853,797. Nothing follows here, so an attempt to read that many bytes
// would end with an EOF and not with ErrTooBig.
func TestTextIsNotTakenForALength(t *testing.T) {
	_, err := readFrame(bytes.NewReader([]byte(`{"me`)))
	if err != rpc.ErrTooBig {
		t.Errorf("got %v", err)
	}
}

func TestAMessageThatIsCutOffIsAnError(t *testing.T) {
	var wire bytes.Buffer
	writeFrame(&wire, []byte("three pieces of tea"))
	for size := 1; size < wire.Len(); size++ {
		_, err := readFrame(bytes.NewReader(wire.Bytes()[:size]))
		if err != io.ErrUnexpectedEOF && err != io.EOF {
			t.Errorf("%d of %d bytes: got %v", size, wire.Len(), err)
		}
	}
}
