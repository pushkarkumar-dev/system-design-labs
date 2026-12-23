package cron

import (
	"encoding/json"
	"errors"
	"io/fs"
	"log"
	"os"
	"sync"
	"time"
)

// Lease is a lock that runs out by itself.
type Lease struct {
	Holder string
	Until  time.Time
}

// Notes is the store: who has the lease, and what is done. It keeps both in a
// file, so that they are still there after a restart.
type Notes struct {
	LeaseTime time.Duration `json:"-"`

	mu     sync.Mutex
	path   string
	Leases map[string]Lease
	Ticks  map[string]time.Time // the last tick that is done, for every job
}

// OpenNotes reads the file, or begins a new one. Without a path the notes are
// only in memory.
func OpenNotes(path string) (*Notes, error) {
	n := &Notes{
		LeaseTime: 15 * time.Second,
		path:      path,
		Leases:    make(map[string]Lease),
		Ticks:     make(map[string]time.Time),
	}
	if path == "" {
		return n, nil
	}
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return n, nil
	}
	if err != nil {
		return nil, err
	}
	return n, json.Unmarshal(data, n)
}

func (s *Notes) Hold(node string) bool {
	return s.Lease("cron", node, s.LeaseTime)
}

// Lease gives a lease to one holder for some time. The holder can ask again, to
// keep it longer or (with 0) to give it back.
func (s *Notes) Lease(name, holder string, hold time.Duration) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	lease := s.Leases[name]
	if lease.Holder != holder && now.Before(lease.Until) {
		return false // somebody else has it
	}
	s.Leases[name] = Lease{Holder: holder, Until: now.Add(hold)}
	s.save()
	return true
}

func (s *Notes) Last(job string) time.Time {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, known := s.Ticks[job]; !known {
		s.Ticks[job] = time.Now()
		s.save()
	}
	return s.Ticks[job]
}

// Done never goes back: a node that was frozen for an hour writes down an old
// tick when it wakes up.
func (s *Notes) Done(job string, tick time.Time) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if tick.After(s.Ticks[job]) {
		s.Ticks[job] = tick
		s.save()
	}
}

// Holder says who has the lease of the nodes now.
func (s *Notes) Holder() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	if lease := s.Leases["cron"]; time.Now().Before(lease.Until) {
		return lease.Holder
	}
	return ""
}

// save writes a new file and then puts it in the place of the old one. So there
// is always one that is complete.
func (s *Notes) save() {
	if s.path == "" {
		return
	}
	data, err := json.Marshal(s)
	if err == nil {
		err = os.WriteFile(s.path+".new", data, 0o600)
	}
	if err == nil {
		err = os.Rename(s.path+".new", s.path)
	}
	if err != nil {
		log.Printf("cron: the notes are only in memory: %v", err)
	}
}

// Inbox is the mailbox of this lab. It keeps everything that has arrived.
type Inbox struct {
	mu    sync.Mutex
	mails []Mail
	known map[string]bool
}

// Send says true for a key that it knows already: that mail is there.
func (b *Inbox) Send(mail Mail) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	if mail.Key != "" && b.known[mail.Key] {
		return true
	}
	if b.known == nil {
		b.known = make(map[string]bool)
	}
	b.known[mail.Key] = true
	b.mails = append(b.mails, mail)
	return true
}

// Mails returns a copy. An empty mailbox is an empty list, so that JSON says []
// and not null.
func (b *Inbox) Mails() []Mail {
	b.mu.Lock()
	defer b.mu.Unlock()
	return append([]Mail{}, b.mails...)
}
