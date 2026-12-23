package broker

import (
	"encoding/binary"
	"errors"
	"hash/crc32"
	"io"
)

// A record is a message on the disk:
//
//	number (8 bytes) | length (4) | checksum (4) | content
const headerSize = 16

// maxPayload keeps a damaged length from asking for gigabytes of memory.
const maxPayload = 1 << 20

var ErrTooBig = errors.New("a message can have 1 MiB at most")

// errTorn means: this record was not written to its end, or it is damaged.
var errTorn = errors.New("torn record")

func encode(offset int64, payload []byte) []byte {
	rec := make([]byte, headerSize+len(payload))
	binary.BigEndian.PutUint64(rec[0:], uint64(offset))
	binary.BigEndian.PutUint32(rec[8:], uint32(len(payload)))
	copy(rec[headerSize:], payload)
	binary.BigEndian.PutUint32(rec[12:], checksum(rec))
	return rec
}

// checksum covers the whole record except for the checksum itself.
func checksum(rec []byte) uint32 {
	sum := crc32.ChecksumIEEE(rec[:12])
	return crc32.Update(sum, crc32.IEEETable, rec[headerSize:])
}

// readRecord reads one record. The answer io.EOF means that the file ends
// cleanly here, errTorn that it ends in the middle of a record.
func readRecord(r io.Reader) (Message, error) {
	head := make([]byte, headerSize)
	if _, err := io.ReadFull(r, head); err != nil {
		return Message{}, tornIfCut(err)
	}
	length := binary.BigEndian.Uint32(head[8:])
	if length > maxPayload {
		return Message{}, errTorn
	}
	rec := append(head, make([]byte, length)...)
	if _, err := io.ReadFull(r, rec[headerSize:]); err != nil {
		if err == io.EOF {
			err = errTorn // a header without its content
		}
		return Message{}, tornIfCut(err)
	}
	if binary.BigEndian.Uint32(rec[12:]) != checksum(rec) {
		return Message{}, errTorn
	}
	offset := int64(binary.BigEndian.Uint64(rec))
	return Message{offset, rec[headerSize:]}, nil
}

func tornIfCut(err error) error {
	if err == io.ErrUnexpectedEOF {
		return errTorn
	}
	return err
}
