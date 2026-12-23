package cron

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"
)

func TestTheLeaseRunsOutByItself(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		s, _ := OpenNotes("")
		step := func(wait time.Duration, node string, want bool) {
			t.Helper()
			time.Sleep(wait)
			if got := s.Hold(node); got != want {
				t.Errorf("Hold(%s) is %v, want %v", node, got, want)
			}
		}
		step(0, "a", true)
		step(0, "b", false)
		step(14*time.Second, "a", true) // asks again in time, and keeps it
		step(14*time.Second, "b", false)
		step(time.Second, "b", true) // 15 seconds without a word from a
		step(0, "a", false)
		if s.Holder() != "b" {
			t.Errorf("the holder is %q", s.Holder())
		}
		time.Sleep(time.Minute)
		if s.Holder() != "" {
			t.Errorf("nobody has asked for a minute, and the holder is %q", s.Holder())
		}
	})
}

// The old test let one node ask a thousand times, and all of them won.
func TestAThousandNodesAndOneWins(t *testing.T) {
	s, _ := OpenNotes("")
	var wins atomic.Int32
	var all sync.WaitGroup
	for i := range 1000 {
		all.Go(func() {
			if s.Hold(fmt.Sprint("node-", i)) {
				wins.Add(1)
			}
		})
	}
	all.Wait()
	if wins.Load() != 1 {
		t.Errorf("%d nodes have the lease", wins.Load())
	}
}

func TestALeaseCanBeGivenBack(t *testing.T) {
	s, _ := OpenNotes("")
	if !s.Lease("report", "a", time.Hour) || s.Lease("report", "b", time.Hour) {
		t.Fatal("a did not get it, or b did too")
	}
	if !s.Lease("other", "b", time.Hour) {
		t.Error("a lease with another name is another lease")
	}
	s.Lease("report", "a", 0)
	if !s.Lease("report", "b", time.Hour) {
		t.Error("a gave it back, and b does not get it")
	}
}

func TestDoneNeverGoesBack(t *testing.T) {
	s, _ := OpenNotes("")
	before := time.Now()
	if last := s.Last("report"); last.Before(before) {
		t.Errorf("a new job has to catch up since %v", last)
	}
	nine := before.Add(time.Hour)
	s.Done("report", nine)
	s.Done("report", nine.Add(-10*time.Minute)) // an old leader wakes up
	if !s.Last("report").Equal(nine) {
		t.Errorf("last is %v, want %v", s.Last("report"), nine)
	}
}

func TestTheNotesAreStillThereAfterARestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "notes.json")
	s, err := OpenNotes(path)
	if err != nil {
		t.Fatal(err)
	}
	nine := time.Date(2026, 5, 4, 9, 0, 0, 0, time.UTC)
	s.Last("report")
	s.Done("report", nine.AddDate(1, 0, 0))
	s.Hold("a")

	s, err = OpenNotes(path)
	if err != nil {
		t.Fatal(err)
	}
	if !s.Last("report").Equal(nine.AddDate(1, 0, 0)) {
		t.Errorf("last is %v", s.Last("report"))
	}
	if s.Hold("b") {
		t.Error("a still has the lease, but b gets it too")
	}
}

func TestAMailboxTakesAKeyOnlyOnce(t *testing.T) {
	var box Inbox
	for _, key := range []string{"report 9:00", "report 9:00", "report 10:00", "", ""} {
		if !box.Send(Mail{Key: key}) {
			t.Errorf("mail with key %q is not there", key)
		}
	}
	if n := len(box.Mails()); n != 4 { // two with a key, and both without
		t.Errorf("%d mails, want 4", n)
	}
}

// The same over a real connection, with a real clock.
func TestOverHTTP(t *testing.T) {
	notes, _ := OpenNotes("")
	var inbox Inbox
	server := httptest.NewServer(Handler(notes, &inbox))
	defer server.Close()
	far := &Remote{URL: server.URL}

	if answer, err := http.Get(server.URL + "/mails"); err != nil {
		t.Fatal(err)
	} else if body, _ := io.ReadAll(answer.Body); string(body) != "[]\n" {
		t.Errorf("an empty mailbox says %q, and not that its list is empty", body)
	}
	if !far.Hold("a") || far.Hold("b") || !far.Hold("a") {
		t.Error("the lease works differently over HTTP")
	}
	before := time.Now().Add(-time.Second)
	if far.Last("report").Before(before) {
		t.Error("a new job has to catch up")
	}
	nine := before.Truncate(time.Second).Add(time.Hour)
	far.Done("report", nine)
	if !far.Last("report").Equal(nine) {
		t.Errorf("last is %v, want %v", far.Last("report"), nine)
	}
	for range 2 {
		if !far.Send(Mail{Job: "report", Tick: nine, From: "a", Key: "k"}) {
			t.Error("the mail is not there")
		}
	}
	if got := inbox.Mails(); len(got) != 1 || !got[0].Tick.Equal(nine) || got[0].From != "a" || got[0].Key != "k" {
		t.Errorf("the mailbox has %+v", got)
	}

	server.Close()
	if far.Hold("a") || far.Send(Mail{}) {
		t.Error("nobody answers, and still it says yes")
	}
	if far.Last("report").After(time.Now()) || far.Last("report").Before(before) {
		t.Error("without an answer nothing is due: last has to be now")
	}
}
