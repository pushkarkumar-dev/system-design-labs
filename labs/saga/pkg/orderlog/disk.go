package orderlog

import (
	"bytes"
	"io"
	"os"
	"slices"
)

// Disk keeps lines. When Append has returned, the line survives a crash.
type Disk interface {
	Append(line []byte) error
	Lines() ([][]byte, error)
}

// File is a disk with one line of text for each event.
type File struct{ file *os.File }

func OpenFile(path string) (*File, error) {
	file, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR|os.O_APPEND, 0o600)
	if err != nil {
		return nil, err
	}
	return &File{file}, nil
}

func (f *File) Append(line []byte) error {
	if _, err := f.file.Write(append(slices.Clone(line), '\n')); err != nil {
		return err
	}
	return f.file.Sync()
}

// Lines reads the file from the start. A crash can cut the last line in two. Its
// Append has never returned, so the half line is thrown away.
func (f *File) Lines() ([][]byte, error) {
	if _, err := f.file.Seek(0, io.SeekStart); err != nil {
		return nil, err
	}
	rest, err := io.ReadAll(f.file)
	if err != nil {
		return nil, err
	}
	size := len(rest)
	var lines [][]byte
	for len(rest) > 0 {
		line, after, whole := bytes.Cut(rest, []byte("\n"))
		if !whole {
			return lines, f.file.Truncate(int64(size - len(rest)))
		}
		lines = append(lines, line)
		rest = after
	}
	return lines, nil
}

func (f *File) Close() error { return f.file.Close() }

// Memory is a disk for tests and for the demo. Like a real one, it is still there
// when the coordinator is gone.
type Memory struct{ lines [][]byte }

func (m *Memory) Append(line []byte) error {
	m.lines = append(m.lines, slices.Clone(line))
	return nil
}

func (m *Memory) Lines() ([][]byte, error) { return m.lines, nil }
