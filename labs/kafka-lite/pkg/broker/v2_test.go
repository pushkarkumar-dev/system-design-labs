package broker

import (
	"errors"
	"fmt"
	"os"
	"testing"
)

func openV2(t *testing.T, dir string, sizes Sizes) *SegmentLog {
	t.Helper()
	log, err := OpenSegmentLog(dir, sizes)
	must(t, err)
	t.Cleanup(func() { log.Close() })
	return log
}

func TestV2_ReadsGoAcrossFiles(t *testing.T) {
	dir := t.TempDir()
	sizes := Sizes{FlushEvery: 64, SegmentBytes: 1024, IndexEvery: 4}
	log := openV2(t, dir, sizes)
	fill(t, log, 0, 500)
	if len(log.files) < 10 {
		t.Fatalf("500 messages are in %d files, want at least 10", len(log.files))
	}
	for range 2 {
		for _, file := range log.files {
			first := int(file.base)
			expect(t, log, file.base, 60, first, min(first+60, 500))
			if first > 0 {
				expect(t, log, file.base-1, 60, first-1, min(first+59, 500))
			}
		}
		log = openV2(t, dir, sizes) // the same again after a restart
	}
}

func TestV2_ReadStepsOverThreeMessagesAtMost(t *testing.T) {
	dir := t.TempDir()
	log := openV2(t, dir, small)
	fill(t, log, 0, 200)
	for range 2 {
		for n := 0; n < 200; n++ {
			expect(t, log, int64(n), 1, n, n+1)
			if s := log.files[log.fileOf(int64(n))].skipped; s > 3 {
				t.Fatalf("read(%d) stepped over %d messages", n, s)
			}
		}
		log = openV2(t, dir, small)
	}
}

// Every new file begins with nothing in it, but what was flushed before is
// still on the disk.
func TestV2_FlushedNeverGoesBack(t *testing.T) {
	log := openV2(t, t.TempDir(), Sizes{FlushEvery: 64, SegmentBytes: 1024, IndexEvery: 4})
	before := int64(0)
	for n := 0; n < 500; n++ {
		fill(t, log, n, n+1)
		now := log.Flushed()
		if now < before {
			t.Fatalf("%d messages were on the disk, now only %d", before, now)
		}
		if waiting := log.End() - now; waiting >= 64 {
			t.Fatalf("%d messages wait, want 63 at most", waiting)
		}
		before = now
	}
	if len(log.files) < 10 {
		t.Fatalf("only %d files", len(log.files))
	}
}

func TestV2_ATornRecordIsCutOffInTheLastFile(t *testing.T) {
	dir := t.TempDir()
	log := openV2(t, dir, small)
	fill(t, log, 0, 100)
	last := log.last()
	must(t, os.Truncate(last.file.Name(), last.size-5))

	log = openV2(t, dir, small)
	fill(t, log, 99, 150)
	expect(t, log, 0, 1000, 0, 150)
}

// An index on the disk can be newer than its file after a power cut. This one
// is made from the file, so it can't.
func TestV2_TheIndexNeverPointsBehindTheEnd(t *testing.T) {
	dir := t.TempDir()
	sizes := Sizes{FlushEvery: 64, SegmentBytes: 1 << 20, IndexEvery: 4}
	log := openV2(t, dir, sizes)
	fill(t, log, 0, 40)
	must(t, os.Truncate(log.last().file.Name(), 6*(headerSize+9))) // 0 to 5 are left

	log = openV2(t, dir, sizes)
	for n := int64(6); n < 40; n++ {
		_, err := log.Append([]byte(fmt.Sprintf("a longer message %d", n)))
		must(t, err)
	}
	for n := int64(0); n < 40; n++ {
		msgs, err := log.Read(n, 1)
		must(t, err)
		if len(msgs) != 1 || msgs[0].Offset != n {
			t.Fatalf("read(%d) gives %v", n, msgs)
		}
	}
}

// Old files were flushed to the end, so a crash can't tear them. If something
// is missing there, the disk is damaged. Then the log does not open.
func TestV2_DamageInAnOldFileIsAnError(t *testing.T) {
	dir := t.TempDir()
	log := openV2(t, dir, small)
	fill(t, log, 0, 100)
	old := log.files[1]
	must(t, os.Truncate(old.file.Name(), old.size-5))

	if _, err := OpenSegmentLog(dir, small); err == nil {
		t.Fatal("a log with a hole in it was opened")
	}
	if info, _ := os.Stat(old.file.Name()); info.Size() != old.size-5 {
		t.Fatal("the damaged file was changed")
	}
}

func TestV2_OldFilesCanBeThrownAway(t *testing.T) {
	dir := t.TempDir()
	log := openV2(t, dir, small)
	fill(t, log, 0, 100)
	must(t, log.DropBefore(50))

	for range 2 {
		start := log.Start()
		if start == 0 || start > 50 {
			t.Fatalf("the log starts at %d, want a number from 1 to 50", start)
		}
		if _, err := log.Read(0, 1); !errors.Is(err, ErrOffset) {
			t.Fatalf("read(0): %v, want ErrOffset", err)
		}
		expect(t, log, 50, 1000, 50, 100)
		log = openV2(t, dir, small)
	}
	must(t, log.DropBefore(1000)) // the last file stays
	fill(t, log, 100, 101)
}
