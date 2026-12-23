package broker

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// clock stands still until a test turns it.
type clock struct{ now time.Time }

func (c *clock) turn(d time.Duration) { c.now = c.now.Add(d) }

func openV3(t *testing.T, dir string, sizes Sizes) (*Broker, *clock) {
	t.Helper()
	c := &clock{time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)}
	cfg := DefaultConfig()
	cfg.Sizes = sizes
	cfg.Now = func() time.Time { return c.now }
	b, err := OpenBroker(dir, cfg)
	must(t, err)
	t.Cleanup(func() { b.Close() })
	return b, c
}

func produce(t *testing.T, b *Broker, topic string, n int) {
	t.Helper()
	for i := 0; i < n; i++ {
		_, err := b.Produce(topic, 0, []byte(fmt.Sprintf("message %d", i)))
		must(t, err)
	}
}

func join(t *testing.T, b *Broker, group string) string {
	t.Helper()
	id, err := b.JoinGroup(group, "reader")
	must(t, err)
	return id
}

func placeOf(t *testing.T, b *Broker, group string, partition int) int64 {
	t.Helper()
	place, err := b.FetchOffset(group, "orders", partition)
	must(t, err)
	return place
}

func TestV3_AGroupGoesOnAtItsSavedPlace(t *testing.T) {
	b, _ := openV3(t, t.TempDir(), small)
	produce(t, b, "orders", 5)
	id := join(t, b, "mail")
	if p := placeOf(t, b, "mail", 0); p != 0 {
		t.Fatalf("a new group starts at %d, want 0", p)
	}
	must(t, b.CommitOffset(id, Place{"mail", "orders", 0, 3}))
	if p := placeOf(t, b, "mail", 0); p != 3 {
		t.Fatalf("the group goes on at %d, want 3", p)
	}
}

func TestV3_GroupsDoNotDisturbEachOther(t *testing.T) {
	b, _ := openV3(t, t.TempDir(), small)
	produce(t, b, "orders", 10)
	fast, slow := join(t, b, "fast"), join(t, b, "slow")
	must(t, b.CommitOffset(fast, Place{"fast", "orders", 0, 10}))
	must(t, b.CommitOffset(slow, Place{"slow", "orders", 0, 3}))

	if p := placeOf(t, b, "fast", 0); p != 10 {
		t.Errorf("fast is at %d, want 10", p)
	}
	msgs, err := b.Consume("orders", 0, placeOf(t, b, "slow", 0), 100)
	must(t, err)
	if len(msgs) != 7 {
		t.Errorf("slow has %d messages left, want 7", len(msgs))
	}
}

// A reader has read up to 120 and saved 100. It crashes, and the next one
// starts at 100: 20 messages come twice, and none is lost.
func TestV3_WhatWasNotSavedComesTwice(t *testing.T) {
	b, clock := openV3(t, t.TempDir(), small)
	produce(t, b, "orders", 150)
	first := join(t, b, "mail")
	seen := map[int64]int{}
	read := func(max int) (next int64) {
		msgs, err := b.Consume("orders", 0, placeOf(t, b, "mail", 0), max)
		must(t, err)
		for _, m := range msgs {
			seen[m.Offset]++
			next = m.Offset + 1
		}
		return next
	}
	must(t, b.CommitOffset(first, Place{"mail", "orders", 0, read(100)}))
	read(20) // the work is done, but the reader crashes before it saves

	clock.turn(4 * time.Second)
	second := join(t, b, "mail")
	must(t, b.CommitOffset(second, Place{"mail", "orders", 0, read(100)}))
	twice := 0
	for n := int64(0); n < 150; n++ {
		if seen[n] == 0 {
			t.Errorf("message %d was lost", n)
		}
		if seen[n] == 2 {
			twice++
		}
	}
	if twice != 20 {
		t.Errorf("%d messages came twice, want 20", twice)
	}
}

func TestV3_PlacesSurviveARestart(t *testing.T) {
	dir := t.TempDir()
	b, _ := openV3(t, dir, small)
	produce(t, b, "orders", 50)
	mail, stock := join(t, b, "mail"), join(t, b, "stock")
	for n := int64(1); n <= 40; n++ {
		must(t, b.CommitOffset(mail, Place{"mail", "orders", 0, n}))
	}
	must(t, b.CommitOffset(mail, Place{"mail", "orders", 0, 30})) // its owner may go back
	must(t, b.CommitOffset(stock, Place{"stock", "orders", 0, 7}))

	b, _ = openV3(t, dir, small) // killed: there was no Close
	if p := placeOf(t, b, "mail", 0); p != 30 {
		t.Errorf("mail goes on at %d, want 30", p)
	}
	if p := placeOf(t, b, "stock", 0); p != 7 {
		t.Errorf("stock goes on at %d, want 7", p)
	}
	must(t, b.CommitOffset(join(t, b, "mail"), Place{"mail", "orders", 0, 31}))
}

func TestV3_ASilentMemberIsOut(t *testing.T) {
	b, clock := openV3(t, t.TempDir(), small)
	id := join(t, b, "mail")
	clock.turn(3 * time.Second)
	if n := len(b.ActiveMembers("mail")); n != 1 {
		t.Fatalf("after 3 s there are %d members, want 1", n)
	}
	clock.turn(time.Millisecond)
	if n := len(b.ActiveMembers("mail")); n != 0 {
		t.Fatalf("silent for more than 3 s, and still in")
	}
	if err := b.Heartbeat("mail", id); !errors.Is(err, ErrNotMember) {
		t.Fatalf("heartbeat: %v, want ErrNotMember", err)
	}
}

func TestV3_AHeartbeatKeepsAMemberIn(t *testing.T) {
	b, clock := openV3(t, t.TempDir(), small)
	id := join(t, b, "mail")
	for range 10 {
		clock.turn(2 * time.Second)
		must(t, b.Heartbeat("mail", id))
	}
	if n := len(b.ActiveMembers("mail")); n != 1 {
		t.Fatalf("%d members, want 1", n)
	}
}

func TestV3_AStrangerIsRefused(t *testing.T) {
	b, _ := openV3(t, t.TempDir(), small)
	produce(t, b, "orders", 5)
	join(t, b, "mail")
	if err := b.Heartbeat("mail", "nobody"); !errors.Is(err, ErrNotMember) {
		t.Errorf("heartbeat: %v", err)
	}
	if _, err := b.Assignment("mail", "nobody"); !errors.Is(err, ErrNotMember) {
		t.Errorf("assignment: %v", err)
	}
	for _, id := range []string{"nobody", ""} {
		if err := b.CommitOffset(id, Place{"mail", "orders", 0, 1}); !errors.Is(err, ErrNotOwner) {
			t.Errorf("commit by %q: %v", id, err)
		}
		if err := b.CommitOffset(id, Place{"empty group", "orders", 0, 1}); !errors.Is(err, ErrNotOwner) {
			t.Errorf("commit by %q in an empty group: %v", id, err)
		}
	}
}

// The first reader hangs, for a long pause of its garbage collector maybe.
// A second one takes over and saves 120. Then the first wakes up with 100.
func TestV3_AReaderThatWakesUpCannotMoveThePlaceBack(t *testing.T) {
	b, clock := openV3(t, t.TempDir(), small)
	produce(t, b, "orders", 150)
	first := join(t, b, "mail")
	clock.turn(4 * time.Second)
	second := join(t, b, "mail")
	must(t, b.CommitOffset(second, Place{"mail", "orders", 0, 120}))

	err := b.CommitOffset(first, Place{"mail", "orders", 0, 100})
	if !errors.Is(err, ErrNotOwner) {
		t.Errorf("commit of the first reader: %v, want ErrNotOwner", err)
	}
	if p := placeOf(t, b, "mail", 0); p != 120 {
		t.Errorf("the group is at %d, want 120", p)
	}
}

func TestV3_EveryPartitionHasOneReader(t *testing.T) {
	b, clock := openV3(t, t.TempDir(), small)
	var ids []string
	check := func() {
		t.Helper()
		readers := make([]int, 4)
		for _, id := range ids {
			mine, err := b.Assignment("mail", id)
			must(t, err)
			for _, p := range mine {
				readers[p]++
			}
		}
		for p, n := range readers {
			if n != 1 {
				t.Errorf("%d members: partition %d has %d readers", len(ids), p, n)
			}
		}
	}
	for range 6 { // more members than partitions: two have nothing to do
		ids = append(ids, join(t, b, "mail"))
		check()
	}
	clock.turn(2 * time.Second)
	for _, id := range ids[2:] {
		must(t, b.Heartbeat("mail", id))
	}
	clock.turn(2 * time.Second)
	ids = ids[2:] // the first two were silent
	check()
}

// The plug is pulled after a group has saved its place. If the messages before
// the place were gone, new ones would get their numbers, and nobody would
// read them.
func TestV3_ASavedPlaceIsNeverBehindTheEnd(t *testing.T) {
	dir := t.TempDir()
	sizes := Sizes{FlushEvery: 64, SegmentBytes: 1 << 20, IndexEvery: 4}
	b, _ := openV3(t, dir, sizes)
	produce(t, b, "orders", 10)
	must(t, b.CommitOffset(join(t, b, "mail"), Place{"mail", "orders", 0, 10}))
	for _, log := range b.logs {
		pullThePlug(t, log.last().FileLog)
	}

	b, _ = openV3(t, dir, sizes)
	end, err := b.LogLength("orders", 0)
	must(t, err)
	if p := placeOf(t, b, "mail", 0); p != 10 || end != 10 {
		t.Fatalf("the group is at %d, the log ends at %d, want 10 and 10", p, end)
	}
}

func TestV3_APlaceMustBeInTheLog(t *testing.T) {
	b, _ := openV3(t, t.TempDir(), small)
	produce(t, b, "orders", 5)
	id := join(t, b, "mail")
	for _, wrong := range []int64{-1, 6} {
		if err := b.CommitOffset(id, Place{"mail", "orders", 0, wrong}); !errors.Is(err, ErrOffset) {
			t.Errorf("place %d: %v, want ErrOffset", wrong, err)
		}
	}
	must(t, b.CommitOffset(id, Place{"mail", "orders", 0, 5}))
}

func TestV3_ATopicNameCannotLeaveTheFolder(t *testing.T) {
	root := t.TempDir()
	b, _ := openV3(t, filepath.Join(root, "data"), small)
	for _, name := range []string{"../out", "..", ".", "", "a/b", ".hidden", "a b", "__consumer_offsets"} {
		if _, err := b.Produce(name, 0, []byte("x")); !errors.Is(err, ErrTopic) {
			t.Errorf("topic %q: %v, want ErrTopic", name, err)
		}
	}
	files, err := os.ReadDir(root)
	must(t, err)
	if len(files) != 1 {
		t.Errorf("there are %d folders beside the data, want 1", len(files))
	}
}

func TestV3_ReadingDoesNotMakeATopic(t *testing.T) {
	dir := t.TempDir()
	b, _ := openV3(t, dir, small)
	msgs, err := b.Consume("typo", 0, 0, 10)
	must(t, err)
	if len(msgs) != 0 {
		t.Errorf("got %d messages", len(msgs))
	}
	_, err = b.FetchOffset("mail", "typo", 0)
	must(t, err)
	id := join(t, b, "mail")
	must(t, b.CommitOffset(id, Place{"mail", "typo", 0, 0}))
	if err := b.CommitOffset(id, Place{"mail", "typo", 0, 1}); !errors.Is(err, ErrOffset) {
		t.Errorf("place 1 in an empty log: %v, want ErrOffset", err)
	}
	if _, err := os.Stat(filepath.Join(dir, "typo")); err == nil {
		t.Error("a folder was made")
	}
}

func TestV3_APartitionMustExist(t *testing.T) {
	b, _ := openV3(t, t.TempDir(), small)
	for _, p := range []int{-1, 4} {
		if _, err := b.Produce("orders", p, nil); !errors.Is(err, ErrPartition) {
			t.Errorf("partition %d: %v, want ErrPartition", p, err)
		}
	}
}
