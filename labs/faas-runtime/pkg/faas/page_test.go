package faas

import (
	"context"
	"os"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"
)

// The page of this lab has its own small runtime in JavaScript. It writes down
// random visits in testdata/page_cases.txt. Here the real Runtime plays the same
// visits and has to decide the same: which room each call gets, how it ends,
// whether its ticket was seen before, and how many rooms are free.
//
// The rooms are not processes here, so that the test can say when a call ends.
// What happens inside them is the real code: Init, the photo and Restored.

type callKey struct{}

type gate struct {
	entered chan struct{} // the call is in a room
	leave   chan struct{} // the page says that it is over
	done    chan struct{}
	opened  bool // a new room was opened for it
	answer  string
	err     error
}

type stepRooms struct{ opening *gate }

func (b *stepRooms) Photo(f Function) ([]byte, error) {
	var photo strings.Builder
	err := takePhoto(f, &photo)
	return []byte(photo.String()), err
}

func (b *stepRooms) Open(f Function, version int, photo []byte) (Room, error) {
	b.opening.opened = true
	switch version {
	case 2:
		state, err := fromPhoto(strings.NewReader(string(photo)))
		return &stepRoom{f, state}, err
	case 3:
		state, err := fromPhotoFresh(f, strings.NewReader(string(photo)))
		return &stepRoom{f, state}, err
	}
	return &stepRoom{f, f.Init()}, nil
}

type stepRoom struct {
	f     Function
	state *State
}

func (*stepRoom) Close() {}

func (r *stepRoom) Do(ctx context.Context, input string) (output string, err error) {
	g := ctx.Value(callKey{}).(*gate)
	close(g.entered)
	<-g.leave
	if input == "hang" { // the real handler would sleep for an hour
		return "", ErrTimeout
	}
	defer func() {
		if recover() != nil {
			err = ErrCrashed
		}
	}()
	return r.f.Handle(r.state, input), nil
}

func TestTheRuntimeOfThePage(t *testing.T) {
	text, err := os.ReadFile("../../testdata/page_cases.txt")
	if err != nil {
		t.Fatal(err)
	}
	ticket := regexp.MustCompile(`ticket (\d+)`)
	cases := 0
	for _, block := range strings.Split(string(text), "\n\n") {
		lines := strings.Split(strings.TrimSpace(block), "\n")
		if !strings.HasPrefix(lines[0], "case v") {
			continue
		}
		cases++
		version := int(lines[0][6] - '0')
		f := Primes(100)
		f.Timeout = time.Hour
		rooms := &stepRooms{}
		r, err := NewRuntime(version, f, rooms, time.Hour)
		if err != nil {
			t.Fatal(err)
		}
		calls := map[string]*gate{}
		seen := map[string]bool{}
		for n, line := range lines[1:] {
			part := strings.Fields(line)
			where := lines[0] + ", line " + strconv.Itoa(n+2) + ": " + line
			switch part[0] {
			case "call":
				g := &gate{entered: make(chan struct{}), leave: make(chan struct{}), done: make(chan struct{})}
				calls[part[1]] = g
				input := part[2]
				if input == "ok" {
					input = "7"
				}
				rooms.opening = g
				go func() {
					defer close(g.done)
					g.answer, g.err = r.Invoke(context.WithValue(context.Background(), callKey{}, g), input)
				}()
				<-g.entered
			case "end":
				g := calls[part[1]]
				close(g.leave)
				<-g.done
				from := "free"
				if g.opened && version < 2 {
					from = "init"
				} else if g.opened {
					from = "photo"
				}
				how, again := "ok", "-"
				switch g.err {
				case ErrCrashed:
					how = "crash"
				case ErrTimeout:
					how = "timeout"
				case nil:
					number := ticket.FindStringSubmatch(g.answer)[1]
					again = "new"
					if seen[number] {
						again = "seen"
					}
					seen[number] = true
				}
				got := strings.Join([]string{"end", part[1], from, how, again, "free", strconv.Itoa(r.Free())}, " ")
				if got != line {
					t.Fatalf("%s\nthe real runtime: %s", where, got)
				}
			case "idle":
				k, _ := strconv.Atoi(part[1])
				r.mu.Lock()
				for i := range min(k, len(r.free)) {
					r.free[i].since = time.Now().Add(-2 * r.Keep)
				}
				r.mu.Unlock()
				r.closeOld()
				if got := strconv.Itoa(r.Free()); got != part[3] {
					t.Fatalf("%s\nthe real runtime has %s free rooms", where, got)
				}
			}
		}
		r.Close()
	}
	if cases != 12 {
		t.Fatalf("%d cases, want 12", cases)
	}
}
