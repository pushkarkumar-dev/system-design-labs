package flags

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"os"
	"slices"
	"strings"
	"sync"
	"time"
)

// Change says who changed which flag, and when. It has the flag before and
// after, so everybody can see what happened, and how to undo it.
type Change struct {
	Time time.Time `json:"time"`
	Who  string    `json:"who"`
	Name string    `json:"name"`
	Old  *Flag     `json:"old"` // nil: the flag is new
	New  *Flag     `json:"new"` // nil: the flag was deleted
}

// ErrUnknown: there is no flag with this name.
var ErrUnknown = errors.New("there is no such flag")

// Store has the flags of the server. On disk it is a list of changes, and the
// flags are what the changes add up to. So there is no change without a name.
type Store struct {
	clock func() time.Time

	mu    sync.Mutex
	flags map[string]Flag
	log   []Change
	file  *os.File             // nil: only in memory
	lines map[chan Change]bool // v2: the apps that listen

	tooLong time.Duration // v2: an app that takes nothing for so long loses its line
}

// Open reads the changes in path and adds them up. With an empty path, the
// store is only in memory.
func Open(path string, clock func() time.Time) (*Store, error) {
	s := &Store{clock: clock, flags: map[string]Flag{}, lines: map[chan Change]bool{}, tooLong: 10 * time.Second}
	if path == "" {
		return s, nil
	}
	data, err := os.ReadFile(path)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	// a crash in the middle of a write leaves half a line: nobody was told
	// that this change is done
	whole := bytes.LastIndexByte(data, '\n') + 1
	for i, line := range bytes.Split(data[:whole], []byte("\n")) {
		if len(line) == 0 {
			continue
		}
		var change Change
		if err := json.Unmarshal(line, &change); err != nil {
			return nil, fmt.Errorf("%s, line %d: %w", path, i+1, err)
		}
		apply(s.flags, change)
		s.log = append(s.log, change)
	}
	if s.file, err = os.OpenFile(path, os.O_CREATE|os.O_WRONLY, 0o644); err != nil {
		return nil, err
	}
	if err := errors.Join(s.file.Truncate(int64(whole)), seekEnd(s.file)); err != nil {
		return nil, err
	}
	return s, nil
}

// Put makes a new flag, or replaces the whole flag with this name.
func (s *Store) Put(flag Flag, who string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	change := Change{Name: flag.Name, New: &flag}
	if old, known := s.flags[flag.Name]; known {
		change.Old = &old
	}
	return s.do(change, who)
}

// Edit changes a part of a flag. What edit does not touch stays as it is.
func (s *Store) Edit(name, who string, edit func(*Flag)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	old, known := s.flags[name]
	if !known {
		return ErrUnknown
	}
	flag := old
	flag.Rules = slices.Clone(old.Rules)
	edit(&flag)
	return s.do(Change{Name: name, Old: &old, New: &flag}, who)
}

// Delete removes a flag. For the apps it is off from then on.
func (s *Store) Delete(name, who string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	old, known := s.flags[name]
	if !known {
		return ErrUnknown
	}
	return s.do(Change{Name: name, Old: &old}, who)
}

// do writes the change down, and then carries it out: nobody hears of a change
// that a crash could undo. s.mu is locked.
func (s *Store) do(change Change, who string) error {
	if who == "" {
		return errors.New("a change needs the name of who makes it")
	}
	if change.New != nil {
		if err := change.New.Check(); err != nil {
			return err
		}
	}
	change.Who = who
	change.Time = s.clock().UTC()
	if s.file != nil {
		line, err := json.Marshal(change)
		if err != nil {
			return err
		}
		if err := s.append(append(line, '\n')); err != nil {
			return err
		}
	}
	s.log = append(s.log, change)
	apply(s.flags, change)
	s.tell(change)
	return nil
}

// append adds a line to the file, or nothing: after an error, half a line in the
// middle of the file would make the rest unreadable.
func (s *Store) append(line []byte) error {
	end, err := s.file.Seek(0, 1)
	if err != nil {
		return err
	}
	_, err = s.file.Write(line)
	if err == nil {
		err = s.file.Sync()
	}
	if err != nil {
		_, back := s.file.Seek(end, 0)
		return errors.Join(err, s.file.Truncate(end), back)
	}
	return nil
}

// Get finds one flag.
func (s *Store) Get(name string) (Flag, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	flag, known := s.flags[name]
	return flag, known
}

// All lists the flags by name.
func (s *Store) All() []Flag {
	s.mu.Lock()
	defer s.mu.Unlock()
	return sorted(s.flags)
}

// Log lists the changes of a flag, or of all flags, the oldest first.
func (s *Store) Log(name string) []Change {
	s.mu.Lock()
	defer s.mu.Unlock()
	all := []Change{}
	for _, change := range s.log {
		if name == "" || change.Name == name {
			all = append(all, change)
		}
	}
	return all
}

// Close hangs up all lines and closes the file.
func (s *Store) Close() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for line := range s.lines {
		s.hangUp(line)
	}
	if s.file == nil {
		return nil
	}
	return s.file.Close()
}

func apply(flags map[string]Flag, change Change) {
	if change.New == nil {
		delete(flags, change.Name)
	} else {
		flags[change.Name] = *change.New
	}
}

func sorted(flags map[string]Flag) []Flag {
	return slices.SortedFunc(maps.Values(flags), func(a, b Flag) int { return strings.Compare(a.Name, b.Name) })
}

func seekEnd(f *os.File) error {
	_, err := f.Seek(0, 2)
	return err
}
