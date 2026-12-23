package stream

import (
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

// run makes steps until there is nothing to read.
func run(t *testing.T, p *Processor) {
	t.Helper()
	for more := true; more; {
		var err error
		if more, err = p.Step(); err != nil {
			t.Fatal(err)
		}
	}
}

func fileStore(t *testing.T) FileStore {
	return NewFileStore(filepath.Join(t.TempDir(), "checkpoint.json"))
}

func TestV3_TheSizeOfABatchDoesNotMatter(t *testing.T) {
	for _, batch := range []int{1, 2, 4, 100} {
		table := &Table{}
		run(t, NewProcessor(fiveSeconds, Tape(example()), fileStore(t), table, batch))
		ended, late := table.Rows()
		expect(t, ended, "12:00 3x70, 12:01 3x140, 12:02 1x70")
		if len(late) != 1 || late[0].Value != 80 {
			t.Errorf("late: %+v", late)
		}
	}
}

// crashing stands between the processor and the outside world. At one of its
// calls the process dies: before the call has done anything, or right after.
type crashing struct {
	store   Store
	sink    Sink
	left    int // calls until the crash
	written int
}

type crash struct{}

func (c *crashing) point() {
	c.left--
	if c.left == 0 {
		panic(crash{})
	}
}

func (c *crashing) Load() (Checkpoint, error) { return c.store.Load() }

func (c *crashing) Save(next Checkpoint) error {
	c.point()
	defer c.point()
	return c.store.Save(next)
}

func (c *crashing) Write(o Output) error {
	c.point()
	defer c.point()
	c.written++
	return c.sink.Write(o)
}

func TestV3_ACrashAtAnyMomentChangesNothing(t *testing.T) {
	events := Tape(example())
	crashes, twice := 0, 0
	for at := 1; ; at++ {
		store, table := fileStore(t), &Table{}
		c := &crashing{store: store, sink: table, left: at}
		died := func() (died bool) {
			defer func() { died = recover() == any(crash{}) }()
			run(t, NewProcessor(fiveSeconds, events, c, c, 2))
			return false
		}()
		if !died {
			break // the program ended before call number at
		}
		crashes++
		run(t, NewProcessor(fiveSeconds, events, c, c, 2)) // and starts again

		ended, late := table.Rows()
		expect(t, ended, "12:00 3x70, 12:01 3x140, 12:02 1x70")
		if len(late) != 1 {
			t.Fatalf("crash %d: %d late events, want 1", at, len(late))
		}
		if c.written > 6 { // 5 batches, and the empty one before the first
			twice++
		}
	}
	if crashes < 20 || twice == 0 {
		t.Errorf("%d crashes, and in %d of them the table got a batch twice", crashes, twice)
	}
}

func TestV3_AnErrorIsJustAnotherTry(t *testing.T) {
	table := &Table{}
	refuse := 3
	sink := sinkFunc(func(o Output) error {
		if refuse--; refuse == 0 {
			return errors.New("the database is busy")
		}
		return table.Write(o)
	})
	store := fileStore(t)
	p := NewProcessor(fiveSeconds, Tape(example()), store, sink, 3)
	failed := 0
	for more := true; more; {
		var err error
		if more, err = p.Step(); err != nil {
			failed++
			more = true
		}
	}
	ended, _ := table.Rows()
	expect(t, ended, "12:00 3x70, 12:01 3x140, 12:02 1x70")
	if c, _ := store.Load(); failed != 1 || c.Next != 9 {
		t.Errorf("%d errors, and the next event is %d, want 1 and 9", failed, c.Next)
	}
}

type sinkFunc func(Output) error

func (f sinkFunc) Write(o Output) error { return f(o) }

func TestV3_MoreEventsCanComeLater(t *testing.T) {
	store, table := fileStore(t), &Table{}
	run(t, NewProcessor(fiveSeconds, Tape(example()[:5]), store, table, 2))
	run(t, NewProcessor(fiveSeconds, Tape(example()), store, table, 2))
	ended, _ := table.Rows()
	expect(t, ended, "12:00 3x70, 12:01 3x140, 12:02 1x70")
}

func TestFileStore_KeepsTheOldOneUntilTheNewOneIsWhole(t *testing.T) {
	path := filepath.Join(t.TempDir(), "checkpoint.json")
	store := NewFileStore(path)
	if c, err := store.Load(); err != nil || !reflect.DeepEqual(c, Checkpoint{}) {
		t.Fatalf("nothing there yet: %+v, %v", c, err)
	}
	saved := Checkpoint{Next: 7, Newest: clock("12:01:10"), Open: []Result{{Start: clock("12:01:00"),
		End: clock("12:02:00"), Key: "shop", Count: 2, Sum: 80}}, Output: Output{Batch: 3, Late: example()[:1]}}
	if err := store.Save(saved); err != nil {
		t.Fatal(err)
	}
	// The plug is pulled while the next one is being written.
	if err := os.WriteFile(path+".new", []byte(`{"next": 9, "new`), 0o644); err != nil {
		t.Fatal(err)
	}
	if c, err := store.Load(); err != nil || !reflect.DeepEqual(c, saved) {
		t.Fatalf("got %+v, %v\nwant %+v", c, err, saved)
	}
	saved.Next = 9
	if err := store.Save(saved); err != nil {
		t.Fatal(err)
	}
	if c, err := store.Load(); err != nil || c.Next != 9 {
		t.Fatalf("got %+v, %v", c, err)
	}
}
