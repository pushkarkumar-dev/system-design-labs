package broker

import (
	"errors"
	"fmt"
	"path/filepath"
	"testing"
)

// small makes files of a few messages, so that a test really has many files.
var small = Sizes{FlushEvery: 4, SegmentBytes: 200, IndexEvery: 4}

// eachVersion runs a test with v0, v1 and v2. All three keep these promises.
func eachVersion(t *testing.T, test func(t *testing.T, log Log)) {
	v1, err := OpenFileLog(filepath.Join(t.TempDir(), "orders.log"), 4)
	must(t, err)
	v2, err := OpenSegmentLog(t.TempDir(), small)
	must(t, err)
	for name, log := range map[string]Log{"v0": NewMemLog(), "v1": v1, "v2": v2} {
		t.Run(name, func(t *testing.T) { test(t, log) })
		must(t, log.Close())
	}
}

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

// fill writes the messages from-to: "message 0", "message 1" …
func fill(t *testing.T, log Log, from, to int) {
	t.Helper()
	for i := from; i < to; i++ {
		offset, err := log.Append([]byte(fmt.Sprintf("message %d", i)))
		must(t, err)
		if offset != int64(i) {
			t.Fatalf("message %d got the number %d", i, offset)
		}
	}
}

// expect reads and checks that exactly the messages from-to come out.
func expect(t *testing.T, log Log, start int64, max, from, to int) {
	t.Helper()
	msgs, err := log.Read(start, max)
	must(t, err)
	if len(msgs) != to-from {
		t.Fatalf("read(%d, %d) gives %d messages, want %d", start, max, len(msgs), to-from)
	}
	for i, m := range msgs {
		want := fmt.Sprintf("message %d", from+i)
		if m.Offset != int64(from+i) || string(m.Payload) != want {
			t.Fatalf("got number %d with %q, want %q", m.Offset, m.Payload, want)
		}
	}
}

func TestLog_ReadGivesBackWhatWasWritten(t *testing.T) {
	eachVersion(t, func(t *testing.T, log Log) {
		fill(t, log, 0, 100)
		expect(t, log, 0, 1000, 0, 100)
		expect(t, log, 50, 5, 50, 55)
		expect(t, log, 99, 5, 99, 100)
	})
}

func TestLog_ReadingTakesNothingAway(t *testing.T) {
	eachVersion(t, func(t *testing.T, log Log) {
		fill(t, log, 0, 2)
		expect(t, log, 0, 10, 0, 2) // the first reader
		expect(t, log, 0, 10, 0, 2) // the second one gets the same
	})
}

func TestLog_AtTheEndThereIsNothingYet(t *testing.T) {
	eachVersion(t, func(t *testing.T, log Log) {
		expect(t, log, 0, 10, 0, 0)
		fill(t, log, 0, 3)
		expect(t, log, 3, 10, 0, 0)
		expect(t, log, 0, 0, 0, 0)
		if log.End() != 3 {
			t.Fatalf("end is %d, want 3", log.End())
		}
	})
}

func TestLog_ANumberThatDoesNotExistIsAnError(t *testing.T) {
	eachVersion(t, func(t *testing.T, log Log) {
		fill(t, log, 0, 3)
		for _, wrong := range []int64{-1, 4} {
			if _, err := log.Read(wrong, 1); !errors.Is(err, ErrOffset) {
				t.Fatalf("read(%d): %v, want ErrOffset", wrong, err)
			}
		}
	})
}

func TestLog_TheWriterMayUseItsBufferAgain(t *testing.T) {
	eachVersion(t, func(t *testing.T, log Log) {
		buf := []byte("message 0")
		_, err := log.Append(buf)
		must(t, err)
		copy(buf, "XXXXXXXXX")
		expect(t, log, 0, 1, 0, 1)
	})
}
