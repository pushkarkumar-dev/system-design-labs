package broker

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"sync"
)

// SegmentLog is v2: the log is cut into files, and each file has an index.
//
// Every file is a v1 log. Its name is the number of its first message. The
// index knows where every 4th message starts. So a read finds the file, then
// the index entry, and steps over 3 messages at most. And old messages can be
// thrown away, one whole file at a time.
//
// The index is kept in memory and made again when the log is opened, so it
// can never disagree with the file.
//
// What is left open: the log does not know its readers. A reader that starts
// again has forgotten its place.
type SegmentLog struct {
	mu    sync.Mutex
	dir   string
	sizes Sizes
	files []*segment // the oldest first, the last one takes new messages
}

// Sizes are settings that Kafka has too.
type Sizes struct {
	FlushEvery   int64 // messages that may wait for one flush
	SegmentBytes int64 // a file of this size takes no more messages
	IndexEvery   int64 // messages for one index entry
}

type segment struct {
	*FileLog
	index []entry
	every int64
	count int64
}

// entry says where a message starts in its file.
type entry struct {
	offset int64
	pos    int64
}

func (l *SegmentLog) Append(payload []byte) (int64, error) {
	l.mu.Lock()
	defer l.mu.Unlock()

	if l.last().size >= l.sizes.SegmentBytes {
		if err := l.newFile(); err != nil {
			return 0, err
		}
	}
	file := l.last()
	pos := file.size
	offset, err := file.Append(payload)
	if err == nil {
		file.note(offset, pos)
	}
	return offset, err
}

func (l *SegmentLog) Read(from int64, max int) ([]Message, error) {
	l.mu.Lock()
	defer l.mu.Unlock()

	if from < l.files[0].base || from > l.last().next {
		return nil, ErrOffset
	}
	var out []Message
	for _, file := range l.files[l.fileOf(from):] {
		if len(out) == max {
			break
		}
		start := file.find(from)
		part, err := file.scan(start, from, max-len(out))
		if err != nil {
			return nil, err
		}
		out = append(out, part...)
	}
	return out, nil
}

// fileOf finds the last file that begins at or before a number.
func (l *SegmentLog) fileOf(offset int64) int {
	next := sort.Search(len(l.files), func(i int) bool {
		return l.files[i].base > offset
	})
	return next - 1
}

// find gives the byte where a read should start: at the last index entry
// that is not behind the number.
func (s *segment) find(offset int64) int64 {
	next := sort.Search(len(s.index), func(i int) bool {
		return s.index[i].offset > offset
	})
	if next == 0 {
		return 0
	}
	return s.index[next-1].pos
}

// note hears about every message and makes an index entry for every 4th.
func (s *segment) note(offset, pos int64) {
	if s.count%s.every == 0 {
		s.index = append(s.index, entry{offset, pos})
	}
	s.count++
}

// Start is the oldest number that is still there.
func (l *SegmentLog) Start() int64 {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.files[0].base
}

// End is the number that the next message gets.
func (l *SegmentLog) End() int64 {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.last().next
}

// Flushed says what survives a pulled plug: all messages below this number.
func (l *SegmentLog) Flushed() int64 {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.last().flushed
}

// FlushBelow makes sure that all messages below a number are on the disk.
func (l *SegmentLog) FlushBelow(offset int64) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	if offset <= l.last().flushed {
		return nil
	}
	return l.last().Flush()
}

// DropBefore deletes every file whose messages all come before a number.
func (l *SegmentLog) DropBefore(offset int64) error {
	l.mu.Lock()
	defer l.mu.Unlock()

	for len(l.files) > 1 && l.files[1].base <= offset {
		old := l.files[0]
		l.files = l.files[1:]
		err := errors.Join(old.Close(), os.Remove(old.file.Name()))
		if err != nil {
			return err
		}
	}
	return nil
}

func (l *SegmentLog) Close() error {
	l.mu.Lock()
	defer l.mu.Unlock()

	var err error
	for _, file := range l.files {
		err = errors.Join(err, file.Close())
	}
	return err
}

// ── Files ───────────────────────────────────────────────────────────────────

func (l *SegmentLog) last() *segment {
	return l.files[len(l.files)-1]
}

// newFile flushes the old file first. So only the last file can be torn.
func (l *SegmentLog) newFile() error {
	if err := l.last().Flush(); err != nil {
		return err
	}
	return l.add(l.last().next)
}

func (l *SegmentLog) add(base int64) error {
	s := &segment{every: l.sizes.IndexEvery}
	path := filepath.Join(l.dir, fmt.Sprintf("%020d.log", base))
	file, err := openFile(path, base, l.sizes.FlushEvery, s.note)
	if err != nil {
		return err
	}
	s.FileLog = file
	l.files = append(l.files, s)
	return syncDir(l.dir)
}

// OpenSegmentLog reads all files of a folder once, to count the messages and
// to make the index.
func OpenSegmentLog(dir string, sizes Sizes) (*SegmentLog, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	l := &SegmentLog{dir: dir, sizes: sizes}
	if err := l.open(); err != nil {
		l.Close()
		return nil, err
	}
	return l, nil
}

func (l *SegmentLog) open() error {
	paths, err := filepath.Glob(filepath.Join(l.dir, "*.log")) // in order
	if err != nil {
		return err
	}
	for _, path := range paths {
		var base int64
		if _, err := fmt.Sscanf(filepath.Base(path), "%d.log", &base); err != nil {
			return fmt.Errorf("%s is not a file of this log", path)
		}
		// A crash can't tear an old file. If messages are missing there, the
		// disk is damaged, and cutting would only make it worse.
		if n := len(l.files); n > 0 && l.last().next != base {
			return fmt.Errorf("%s is damaged after message %d", l.last().file.Name(), l.last().next-1)
		}
		if err := l.add(base); err != nil {
			return err
		}
	}
	if len(l.files) == 0 {
		return l.add(0)
	}
	return l.last().cut()
}
