package broker

import (
	"bufio"
	"errors"
	"io"
	"os"
	"path/filepath"
	"sync"
)

// FileLog is v1: one file. A new message goes to its end.
//
// Append answers before the message is on the disk. The operating system has
// it by then, so a killed process loses nothing. Pull the plug, and the last
// messages are gone: up to flushEvery-1 of them.
//
// What is left open: Read does not know where a number is in the file. It
// starts at the front and steps over everything before it.
type FileLog struct {
	mu         sync.Mutex
	file       *os.File
	flushEvery int64

	base    int64 // number of the first message in the file
	next    int64 // number that the next message gets
	flushed int64 // all messages below this number are on the disk
	size    int64 // bytes of all whole records
	broken  error // the first write that failed
	skipped int   // messages that the last Read had to step over
}

// OpenFileLog opens a log, or makes a new one. What a crash has torn at the
// end of the file is cut off.
func OpenFileLog(path string, flushEvery int64) (*FileLog, error) {
	l, err := openFile(path, 0, flushEvery, func(offset, pos int64) {})
	if err != nil {
		return nil, err
	}
	if err := l.cut(); err != nil {
		l.file.Close()
		return nil, err
	}
	return l, nil
}

func (l *FileLog) Append(payload []byte) (int64, error) {
	l.mu.Lock()
	defer l.mu.Unlock()

	offset := l.next
	if err := l.write(offset, payload); err != nil {
		return 0, err
	}
	l.next++
	waiting := l.next - l.flushed
	if waiting >= l.flushEvery {
		return offset, l.flush()
	}
	return offset, nil
}

func (l *FileLog) Read(from int64, max int) ([]Message, error) {
	l.mu.Lock()
	defer l.mu.Unlock()

	if from < l.base || from > l.next {
		return nil, ErrOffset
	}
	return l.scan(0, from, max)
}

// End is the number that the next message gets.
func (l *FileLog) End() int64 {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.next
}

// Flushed says what survives a pulled plug: all messages below this number.
func (l *FileLog) Flushed() int64 {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.flushed
}

// Flush does not wait for more messages.
func (l *FileLog) Flush() error {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.flush()
}

func (l *FileLog) Close() error {
	l.mu.Lock()
	defer l.mu.Unlock()
	return errors.Join(l.flush(), l.file.Close())
}

// ── The same steps, used by v2 too ──────────────────────────────────────────

// write adds one record. After an error nobody knows how much of it is in the
// file, so the log takes no more messages until it is opened again.
func (l *FileLog) write(offset int64, payload []byte) error {
	if len(payload) > maxPayload {
		return ErrTooBig
	}
	record := encode(offset, payload)
	if l.broken == nil {
		_, l.broken = l.file.Write(record)
	}
	if l.broken == nil {
		l.size += int64(len(record))
	}
	return l.broken
}

// flush waits until the disk itself has everything.
func (l *FileLog) flush() error {
	if l.broken == nil && l.flushed < l.next {
		l.broken = l.file.Sync()
	}
	if l.broken == nil {
		l.flushed = l.next
	}
	return l.broken
}

// scan starts at a byte of the file, steps over the messages before from, and
// returns the ones after it.
func (l *FileLog) scan(start, from int64, max int) ([]Message, error) {
	r := bufio.NewReader(io.NewSectionReader(l.file, start, l.size-start))
	l.skipped = 0
	var out []Message
	for len(out) < max {
		m, err := readRecord(r)
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, err
		}
		if m.Offset < from {
			l.skipped++
			continue
		}
		out = append(out, m)
	}
	return out, nil
}

// ── After a crash ───────────────────────────────────────────────────────────

// openFile counts the whole records of a file. It tells found the number of
// each one, and the byte where it starts.
func openFile(path string, base, flushEvery int64, found func(offset, pos int64)) (*FileLog, error) {
	file, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR|os.O_APPEND, 0o644)
	if err != nil {
		return nil, err
	}
	l := &FileLog{file: file, base: base, next: base, flushed: base, flushEvery: flushEvery}
	r := bufio.NewReader(file)
	for {
		m, err := readRecord(r)
		if err == io.EOF || err == errTorn || (err == nil && m.Offset != l.next) {
			break // the end, or a record that is not whole
		}
		if err != nil {
			file.Close()
			return nil, err
		}
		found(m.Offset, l.size)
		l.size += int64(headerSize + len(m.Payload))
		l.next++
	}
	return l, nil
}

// cut makes the file end after its last whole record. Without this, new
// messages would go behind the torn one, and no reader would find them.
func (l *FileLog) cut() error {
	if err := l.file.Truncate(l.size); err != nil {
		return err
	}
	if err := l.file.Sync(); err != nil {
		return err
	}
	l.flushed = l.next
	return syncDir(filepath.Dir(l.file.Name()))
}

// syncDir puts the names of new files on the disk. They are kept in the
// folder, not in the file.
func syncDir(dir string) error {
	d, err := os.Open(dir)
	if err != nil {
		return err
	}
	defer d.Close()
	return d.Sync()
}
