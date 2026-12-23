package stream

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"sync"
)

// FileStore keeps a checkpoint in a file.
type FileStore struct {
	path string
}

func NewFileStore(path string) FileStore {
	return FileStore{path}
}

// Load returns an empty checkpoint if there is none yet.
func (s FileStore) Load() (Checkpoint, error) {
	var c Checkpoint
	data, err := os.ReadFile(s.path)
	if errors.Is(err, os.ErrNotExist) {
		return c, nil
	}
	if err != nil {
		return c, err
	}
	return c, json.Unmarshal(data, &c)
}

// Save writes a new file next to the old one and flushes it. Then it takes the
// place of the old one in a single move. A reader sees the old file or the new
// one, and never a half.
func (s FileStore) Save(c Checkpoint) error {
	data, err := json.Marshal(c)
	if err != nil {
		return err
	}
	fresh := s.path + ".new"
	if err := writeAndFlush(fresh, data); err != nil {
		return err
	}
	if err := os.Rename(fresh, s.path); err != nil {
		return err
	}
	return flushDir(filepath.Dir(s.path))
}

func writeAndFlush(path string, data []byte) error {
	file, err := os.Create(path)
	if err != nil {
		return err
	}
	_, err = file.Write(data)
	return errors.Join(err, file.Sync(), file.Close())
}

// flushDir puts the new name on the disk. It is kept in the folder.
func flushDir(path string) error {
	dir, err := os.Open(path)
	if err != nil {
		return err
	}
	return errors.Join(dir.Sync(), dir.Close())
}

// Table stands in for a database. A real one would write the results and the
// number of the batch in one transaction.
type Table struct {
	mu   sync.Mutex
	last int64
	rows []Result
	late []Event
}

func (t *Table) Write(o Output) error {
	t.mu.Lock()
	defer t.mu.Unlock()

	if o.Batch <= t.last {
		return nil // this one is here already
	}
	t.rows = append(t.rows, o.Ended...)
	t.late = append(t.late, o.Late...)
	t.last = o.Batch
	return nil
}

func (t *Table) Rows() (ended []Result, late []Event) {
	t.mu.Lock()
	defer t.mu.Unlock()
	return slices.Clone(t.rows), slices.Clone(t.late)
}

// Tape is a log in memory. The number of an event is its place in the list.
type Tape []Event

func (t Tape) Read(from int64, max int) ([]Event, error) {
	if from >= int64(len(t)) {
		return nil, nil
	}
	rest := t[from:]
	return rest[:min(max, len(rest))], nil
}
