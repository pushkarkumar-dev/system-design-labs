package broker

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
)

// Broker is v3: topics, and groups of readers.
//
// A topic has a few partitions, and each partition is a v2 log. A group has
// its own place in each of them: the number of the next message. The broker
// keeps the places in a log too, and reads them back when it starts.
//
// The members of a group share the partitions. A member that is silent for
// too long is out, and others read its partitions. If it wakes up again, it
// may not save a place any more: its place is old, and the group would go
// back.
//
// What a reader has done but not saved comes a second time after a crash. So
// each message arrives at least once, not exactly once.
type Broker struct {
	dir string
	cfg Config

	logsMu sync.Mutex
	logs   map[string]*SegmentLog // "orders/0"

	groupsMu sync.Mutex
	groups   map[string]*group
	places   *SegmentLog
}

type Config struct {
	Sizes
	Partitions    int // of each topic
	MemberTimeout time.Duration
	Now           func() time.Time // a test can turn this clock
}

func DefaultConfig() Config {
	return Config{
		Sizes:         Sizes{FlushEvery: 64, SegmentBytes: 64 << 20, IndexEvery: 4},
		Partitions:    4,
		MemberTimeout: 3 * time.Second,
		Now:           time.Now,
	}
}

type group struct {
	members []member         // in the order in which they came
	places  map[string]int64 // "orders/0": the next message to read
}

type member struct {
	id   string
	seen time.Time // its last heartbeat
}

// Place says how far a group is: everything below Offset is done.
type Place struct {
	Group     string `json:"group"`
	Topic     string `json:"topic"`
	Partition int    `json:"partition"`
	Offset    int64  `json:"offset"`
}

var (
	ErrTopic     = errors.New("a topic name has letters, digits, dots, dashes and underscores, and does not start with two underscores")
	ErrPartition = errors.New("no such partition")
	ErrNotMember = errors.New("not a member of this group: join again")
	ErrNotOwner  = errors.New("this member does not read this partition: join again")
)

// The places are messages in a topic of their own, as in Kafka.
const placesTopic = "__consumer_offsets"

func OpenBroker(dir string, cfg Config) (*Broker, error) {
	b := &Broker{
		dir:    dir,
		cfg:    cfg,
		logs:   map[string]*SegmentLog{},
		groups: map[string]*group{},
	}
	sizes := cfg.Sizes
	sizes.FlushEvery = 1 // a saved place is on the disk
	log, err := OpenSegmentLog(filepath.Join(dir, logName(placesTopic, 0)), sizes)
	if err != nil {
		return nil, err
	}
	b.places = log
	b.logs[logName(placesTopic, 0)] = log
	if err := b.loadPlaces(); err != nil {
		b.Close()
		return nil, err
	}
	return b, nil
}

// ── Messages ────────────────────────────────────────────────────────────────

func (b *Broker) Produce(topic string, partition int, payload []byte) (int64, error) {
	if strings.HasPrefix(topic, "__") {
		return 0, ErrTopic // only the broker writes there
	}
	log, err := b.log(topic, partition, true)
	if err != nil {
		return 0, err
	}
	return log.Append(payload)
}

func (b *Broker) Consume(topic string, partition int, from int64, max int) ([]Message, error) {
	log, err := b.log(topic, partition, false)
	if log == nil {
		return nil, err
	}
	return log.Read(from, max)
}

// LogLength is the number that the next message of a partition gets.
func (b *Broker) LogLength(topic string, partition int) (int64, error) {
	log, err := b.log(topic, partition, false)
	if log == nil {
		return 0, err
	}
	return log.End(), nil
}

// The name becomes a folder, so it must not lead out of the data folder.
var topicName = regexp.MustCompile(`^[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$`)

func logName(topic string, partition int) string {
	return fmt.Sprintf("%s/%d", topic, partition)
}

// log finds the log of a partition. Without create it gives nil for one that
// nobody has written to: a typo in a reader should not make a topic.
func (b *Broker) log(topic string, partition int, create bool) (*SegmentLog, error) {
	if !topicName.MatchString(topic) {
		return nil, ErrTopic
	}
	if partition < 0 || partition >= b.cfg.Partitions {
		return nil, ErrPartition
	}
	b.logsMu.Lock()
	defer b.logsMu.Unlock()

	name := logName(topic, partition)
	if log := b.logs[name]; log != nil {
		return log, nil
	}
	dir := filepath.Join(b.dir, name)
	if _, err := os.Stat(dir); err != nil && !create {
		return nil, nil
	}
	log, err := OpenSegmentLog(dir, b.cfg.Sizes)
	if err != nil {
		return nil, err
	}
	b.logs[name] = log
	return log, nil
}

func (b *Broker) Close() error {
	b.logsMu.Lock()
	defer b.logsMu.Unlock()

	var err error
	for _, log := range b.logs {
		err = errors.Join(err, log.Close())
	}
	return err
}

// ── Groups ──────────────────────────────────────────────────────────────────

// JoinGroup makes a new member and returns its ID.
func (b *Broker) JoinGroup(groupID, client string) (string, error) {
	b.groupsMu.Lock()
	defer b.groupsMu.Unlock()

	random := make([]byte, 6)
	if _, err := rand.Read(random); err != nil {
		return "", err
	}
	id := client + "-" + hex.EncodeToString(random)
	g := b.group(groupID)
	g.members = append(g.members, member{id, b.cfg.Now()})
	return id, nil
}

// Heartbeat says: I am still here.
func (b *Broker) Heartbeat(groupID, memberID string) error {
	b.groupsMu.Lock()
	defer b.groupsMu.Unlock()

	g := b.group(groupID)
	for i := range g.members {
		if g.members[i].id == memberID {
			g.members[i].seen = b.cfg.Now()
			return nil
		}
	}
	return ErrNotMember
}

// Assignment lists the partitions that a member reads. The answer changes
// when somebody joins or drops out, so ask before every read.
func (b *Broker) Assignment(groupID, memberID string) ([]int, error) {
	b.groupsMu.Lock()
	defer b.groupsMu.Unlock()

	g := b.group(groupID)
	if !slices.ContainsFunc(g.members, func(m member) bool { return m.id == memberID }) {
		return nil, ErrNotMember
	}
	mine := []int{} // can stay empty: more members than partitions
	for p := 0; p < b.cfg.Partitions; p++ {
		if g.owns(memberID, p) {
			mine = append(mine, p)
		}
	}
	return mine, nil
}

// CommitOffset saves the place of a group. Only the member that reads the
// partition may do that.
func (b *Broker) CommitOffset(memberID string, p Place) error {
	b.groupsMu.Lock()
	defer b.groupsMu.Unlock()

	g := b.group(p.Group)
	if !g.owns(memberID, p.Partition) {
		return ErrNotOwner
	}
	if err := b.savePlace(p); err != nil {
		return err
	}
	g.places[logName(p.Topic, p.Partition)] = p.Offset
	return nil
}

// FetchOffset says where a group goes on: at its saved place, or at the
// oldest message if it has none.
func (b *Broker) FetchOffset(groupID, topic string, partition int) (int64, error) {
	log, err := b.log(topic, partition, false)
	if err != nil {
		return 0, err
	}
	b.groupsMu.Lock()
	defer b.groupsMu.Unlock()

	place, saved := b.group(groupID).places[logName(topic, partition)]
	if !saved && log != nil {
		return log.Start(), nil
	}
	return place, nil
}

// ActiveMembers lists the members that are not silent.
func (b *Broker) ActiveMembers(groupID string) []string {
	b.groupsMu.Lock()
	defer b.groupsMu.Unlock()

	var ids []string
	for _, m := range b.group(groupID).members {
		ids = append(ids, m.id)
	}
	return ids
}

// owns says who reads a partition: the members take turns.
func (g *group) owns(memberID string, partition int) bool {
	n := len(g.members)
	return n > 0 && g.members[partition%n].id == memberID
}

// group finds a group and throws out the members that were silent for too
// long. Every question about a group comes through here, so there is no timer.
func (b *Broker) group(id string) *group {
	g := b.groups[id]
	if g == nil {
		g = &group{places: map[string]int64{}}
		b.groups[id] = g
	}
	now := b.cfg.Now()
	g.members = slices.DeleteFunc(g.members, func(m member) bool {
		return now.Sub(m.seen) > b.cfg.MemberTimeout
	})
	return g
}

// ── Places ──────────────────────────────────────────────────────────────────

// savePlace flushes the messages before the place first. Otherwise a pulled
// plug could take messages that the group has ticked off. New ones would get
// the same numbers, and the group would never read them.
func (b *Broker) savePlace(p Place) error {
	log, err := b.log(p.Topic, p.Partition, false)
	if err != nil {
		return err
	}
	if log == nil && p.Offset == 0 {
		return nil // nobody has written there: nothing to save
	}
	if log == nil || p.Offset < 0 || p.Offset > log.End() {
		return ErrOffset
	}
	if err := log.FlushBelow(p.Offset); err != nil {
		return err
	}
	note, err := json.Marshal(p)
	if err != nil {
		return err
	}
	_, err = b.places.Append(note)
	return err
}

// loadPlaces reads all saved places back. The last one of a group counts.
func (b *Broker) loadPlaces() error {
	next, end := b.places.Start(), b.places.End()
	for next < end {
		notes, err := b.places.Read(next, 1000)
		if err != nil {
			return err
		}
		for _, note := range notes {
			var p Place
			if err := json.Unmarshal(note.Payload, &p); err != nil {
				return err
			}
			name := logName(p.Topic, p.Partition)
			b.group(p.Group).places[name] = p.Offset
		}
		next += int64(len(notes))
	}
	return nil
}
