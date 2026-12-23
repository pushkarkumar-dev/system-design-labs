package raft

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
)

// Saved is what a node must still know after a restart.
type Saved struct {
	Term     int      `json:"term"`
	VotedFor int      `json:"votedFor"`
	Log      []Entry  `json:"log"`
	Snapshot Snapshot `json:"snapshot"` // v3
}

// Disk keeps it. Save returns when it is safe.
type Disk interface {
	Save(Saved)
	Load() Saved
}

// NewLog is a log without commands. Place 0 is a blank, so commands start at 1.
func NewLog() []Entry { return []Entry{{}} }

// MemDisk plays a disk: a node that is stopped and started again finds
// everything there.
type MemDisk struct {
	saved *Saved
	Saves int // how often a node had to wait for its disk
}

func (d *MemDisk) Save(s Saved) {
	s.Log = slices.Clone(s.Log)
	d.saved = &s
	d.Saves++
}

func (d *MemDisk) Load() Saved {
	if d.saved == nil {
		return Saved{Log: NewLog()}
	}
	s := *d.saved
	s.Log = slices.Clone(s.Log)
	return s
}

// FileDisk is a real file. It writes all of it every time, which is simple and
// slow. A log on a disk should be a file that only grows at its end: the
// write-ahead log lab builds one.
type FileDisk struct{ Path string }

// Save writes a new file next to the old one, waits until it is on the disk,
// and then puts it in the place of the old one. After a power cut there is
// either the old state or the new one, never half of one.
//
// A node that cannot save has to stop. A silent node does no harm, but one that
// forgets a promise does.
func (d FileDisk) Save(s Saved) {
	if err := d.write(s); err != nil {
		panic("raft: this node cannot save and has to stop: " + err.Error())
	}
}

func (d FileDisk) write(s Saved) error {
	text, err := json.Marshal(s)
	if err != nil {
		return err
	}
	file, err := os.Create(d.Path + ".new")
	if err != nil {
		return err
	}
	_, err = file.Write(text)
	if err = errors.Join(err, file.Sync(), file.Close()); err != nil {
		return err
	}
	if err = os.Rename(d.Path+".new", d.Path); err != nil {
		return err
	}
	dir, err := os.Open(filepath.Dir(d.Path))
	if err != nil {
		return err
	}
	return errors.Join(dir.Sync(), dir.Close())
}

func (d FileDisk) Load() Saved {
	text, err := os.ReadFile(d.Path)
	if errors.Is(err, fs.ErrNotExist) {
		return Saved{Log: NewLog()}
	}
	var s Saved
	if err = errors.Join(err, json.Unmarshal(text, &s)); err != nil {
		panic("raft: this node cannot read what it saved: " + err.Error())
	}
	return s
}
