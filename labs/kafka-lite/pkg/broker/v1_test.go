package broker

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func openV1(t *testing.T, path string, flushEvery int64) *FileLog {
	t.Helper()
	log, err := OpenFileLog(path, flushEvery)
	must(t, err)
	t.Cleanup(func() { log.Close() })
	return log
}

// pullThePlug cuts a file to the part that was flushed. The rest was only in
// the memory of the operating system.
func pullThePlug(t *testing.T, log *FileLog) {
	t.Helper()
	msgs, err := log.scan(0, log.base, int(log.flushed-log.base))
	must(t, err)
	size := 0
	for _, m := range msgs {
		size += headerSize + len(m.Payload)
	}
	must(t, os.Truncate(log.file.Name(), int64(size)))
}

func TestV1_AKilledProcessLosesNothing(t *testing.T) {
	path := filepath.Join(t.TempDir(), "log")
	fill(t, openV1(t, path, 64), 0, 10) // no Close and no flush

	expect(t, openV1(t, path, 64), 0, 100, 0, 10)
}

func TestV1_APulledPlugTakesWhatWasNotFlushed(t *testing.T) {
	path := filepath.Join(t.TempDir(), "log")
	log := openV1(t, path, 4)
	fill(t, log, 0, 10)
	if log.Flushed() != 8 {
		t.Fatalf("flushed up to %d, want 8", log.Flushed())
	}
	pullThePlug(t, log)

	log = openV1(t, path, 4)
	expect(t, log, 0, 100, 0, 8)
	fill(t, log, 8, 12) // the numbers go on where the log ends
	expect(t, log, 0, 100, 0, 12)
}

// The plug is pulled in the middle of a write. Every place in the last record
// is tried, in its header and in its content.
func TestV1_ATornRecordIsCutOff(t *testing.T) {
	for torn := int64(1); torn < headerSize+9; torn++ {
		path := filepath.Join(t.TempDir(), "log")
		log := openV1(t, path, 64)
		fill(t, log, 0, 10)
		must(t, os.Truncate(path, log.size-torn))

		log = openV1(t, path, 64)
		if log.End() != 9 {
			t.Fatalf("%d bytes missing: the log counts %d messages, want 9", torn, log.End())
		}
		fill(t, log, 9, 15)
		expect(t, log, 0, 100, 0, 15)
		expect(t, openV1(t, path, 64), 0, 100, 0, 15) // and after one more restart
	}
}

// After a power cut the end can also be as long as it should be, with
// something else in it.
func TestV1_RubbishAtTheEndIsCutOff(t *testing.T) {
	record := encode(3, []byte("message 3"))
	flipped := bytes.Clone(record)
	flipped[len(flipped)-1] ^= 1
	for name, end := range map[string][]byte{
		"zeros":            make([]byte, 100),
		"one bit is wrong": flipped,
		"huge length":      {0, 0, 0, 0, 0, 0, 0, 3, 0xff, 0xff, 0xff, 0xff, 0, 0, 0, 0},
		"an old record":    encode(1, []byte("message 1")),
	} {
		t.Run(name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "log")
			fill(t, openV1(t, path, 64), 0, 3)
			file, err := os.OpenFile(path, os.O_APPEND|os.O_WRONLY, 0)
			must(t, err)
			_, err = file.Write(end)
			must(t, errors.Join(err, file.Close()))

			log := openV1(t, path, 64)
			fill(t, log, 3, 6)
			expect(t, log, 0, 100, 0, 6)
		})
	}
}

// What v1 cannot do, written down: a bad bit in an old record, and the good
// records behind it are cut off too.
func TestV1_DamageInTheMiddleTakesEverythingAfterIt(t *testing.T) {
	path := filepath.Join(t.TempDir(), "log")
	fill(t, openV1(t, path, 64), 0, 10)
	data, err := os.ReadFile(path)
	must(t, err)
	data[3*(headerSize+9)+headerSize] ^= 1 // first letter of message 3
	must(t, os.WriteFile(path, data, 0o644))

	expect(t, openV1(t, path, 64), 0, 100, 0, 3)
}

func TestV1_AfterAFailedWriteTheLogTakesNoMore(t *testing.T) {
	log := openV1(t, filepath.Join(t.TempDir(), "log"), 64)
	fill(t, log, 0, 3)
	log.file.Close() // now every write fails
	for range 2 {
		if _, err := log.Append([]byte("x")); err == nil {
			t.Fatal("a write that failed was answered with a number")
		}
	}
	if log.End() != 3 {
		t.Fatalf("end is %d, want 3", log.End())
	}
}

func TestV1_ReadStartsAtTheFront(t *testing.T) {
	log := openV1(t, filepath.Join(t.TempDir(), "log"), 64)
	fill(t, log, 0, 500)
	expect(t, log, 400, 1, 400, 401)
	if log.skipped != 400 {
		t.Fatalf("stepped over %d messages, want 400", log.skipped)
	}
}

func TestV1_AMessageCanBeTooBig(t *testing.T) {
	log := openV1(t, filepath.Join(t.TempDir(), "log"), 64)
	if _, err := log.Append(make([]byte, maxPayload+1)); !errors.Is(err, ErrTooBig) {
		t.Fatalf("got %v, want ErrTooBig", err)
	}
	fill(t, log, 0, 1) // the log is still fine
}
