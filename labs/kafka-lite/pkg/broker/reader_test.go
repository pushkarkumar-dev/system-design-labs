package broker

import (
	"errors"
	"testing"
	"time"
)

func newReader(t *testing.T, b *Broker) *Reader {
	t.Helper()
	r, err := b.NewReader("mail", "orders")
	must(t, err)
	return r
}

func TestReader_DoesEveryMessageOnce(t *testing.T) {
	b, _ := openV3(t, t.TempDir(), small)
	produce(t, b, "orders", 10)
	r := newReader(t, b)
	var done []int64
	for range 5 {
		must(t, r.Poll(4, func(m Message) error {
			done = append(done, m.Offset)
			return nil
		}))
	}
	if len(done) != 10 {
		t.Fatalf("did %d messages, want 10: %v", len(done), done)
	}
	for i, n := range done {
		if n != int64(i) {
			t.Fatalf("message %d came in place %d", n, i)
		}
	}
}

// The reader has done 0, 1 and 2 of its four messages when it crashes. The
// next one does them again, and then all the others.
func TestReader_ACrashMeansTwiceAndNeverNot(t *testing.T) {
	b, clock := openV3(t, t.TempDir(), small)
	produce(t, b, "orders", 10)
	done := make([]int, 10)
	crash := errors.New("crash")
	err := newReader(t, b).Poll(4, func(m Message) error {
		if m.Offset == 3 {
			return crash
		}
		done[m.Offset]++
		return nil
	})
	if err != crash {
		t.Fatal(err)
	}

	clock.turn(4 * time.Second)
	next := newReader(t, b)
	for range 5 {
		must(t, next.Poll(4, func(m Message) error {
			done[m.Offset]++
			return nil
		}))
	}
	for n, times := range done {
		want := 1
		if n < 3 {
			want = 2
		}
		if times != want {
			t.Errorf("message %d was done %d times, want %d", n, times, want)
		}
	}
}

// Two readers share the partitions. When one is silent, the other one takes
// all of them. The first notices as soon as it is back.
func TestReader_OthersTakeOver(t *testing.T) {
	b, clock := openV3(t, t.TempDir(), small)
	first, second := newReader(t, b), newReader(t, b)
	for p := range 4 {
		_, err := b.Produce("orders", p, []byte{byte('0' + p)})
		must(t, err)
	}
	var got string
	work := func(m Message) error {
		got += string(m.Payload)
		return nil
	}
	must(t, first.Poll(4, work))
	if got != "02" {
		t.Fatalf("the first reader did %q, want its partitions 0 and 2", got)
	}

	clock.turn(2 * time.Second)
	must(t, b.Heartbeat("mail", second.id))
	clock.turn(2 * time.Second)
	for p := range 4 {
		_, err := b.Produce("orders", p, []byte{byte('a' + p)})
		must(t, err)
	}
	got = ""
	must(t, second.Poll(4, work))
	if got != "a1bc3d" {
		t.Errorf("the second reader did %q, want a1bc3d", got)
	}
	if err := first.Poll(4, work); !errors.Is(err, ErrNotMember) {
		t.Errorf("the first reader: %v, want ErrNotMember", err)
	}
}
