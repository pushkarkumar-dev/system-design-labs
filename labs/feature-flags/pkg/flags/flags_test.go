package flags

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestMain(m *testing.M) {
	log.SetOutput(io.Discard) // the clients say when they lose a line
	os.Exit(m.Run())
}

// clock starts on a Monday morning, and every change is a minute later.
func clock() func() time.Time {
	now := time.Date(2026, 1, 5, 9, 0, 0, 0, time.UTC)
	return func() time.Time { now = now.Add(time.Minute); return now }
}

func open(t *testing.T, path string) *Store {
	t.Helper()
	s, err := Open(path, clock())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	return s
}

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func percent(p int) func(*Flag) {
	return func(f *Flag) { f.Rules = []Rule{{Percent: p, On: true}} }
}

// soon waits until something is true. It is there after a moment, or never.
func soon(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for deadline := time.Now().Add(20 * time.Second); !ok(); time.Sleep(time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("not true after 20 seconds: ", what)
		}
	}
}

// ── who gets the feature ────────────────────────────────────────────────────

func TestV0IsTheSameForEverybody(t *testing.T) {
	on := Flag{Name: "a", On: true, Rules: []Rule{{Users: []string{"bob"}, On: false}}}
	if !Everybody(on, User{ID: "ana"}) || !Everybody(on, User{ID: "bob"}) || Everybody(Flag{Name: "a"}, User{ID: "ana"}) {
		t.Error("version 0 knows only on and off")
	}
}

func TestV1TheFirstRuleThatFitsDecides(t *testing.T) {
	flag := Flag{Name: "new-checkout", On: false, Rules: []Rule{
		{Users: []string{"mallory"}, On: false},
		{Domain: "Example.com", On: true},
		{Percent: 50, On: true},
	}}
	for _, c := range []struct {
		user User
		want bool
		why  string
	}{
		{User{ID: "mallory", Email: "mallory@example.com"}, false, "the first rule comes before the second"},
		{User{ID: "ana", Email: "ana@example.com"}, true, "the domain fits"},
		{User{ID: "alice"}, true, "seat 49"},
		{User{ID: "bob"}, true, "seat 27"},
		{User{ID: "user-0"}, Seat("user-0", "new-checkout") < 50, "the seat decides"},
		{User{Email: "ana@EXAMPLE.com"}, true, "mail domains know no capitals"},
		{User{Email: "ana@not-example.com"}, false, "another domain with the same end"},
		{User{Email: "example.com"}, false, "no mail address"},
	} {
		if got := For(flag, c.user); got != c.want {
			t.Errorf("%+v: %v, want %v: %s", c.user, got, c.want, c.why)
		}
	}
	flag.On = true
	if !For(flag, User{ID: "nobody", Email: "x@y"}) && Seat("nobody", flag.Name) >= 50 {
		t.Error("no rule fits, so the default decides")
	}
}

// Before the fix, all visitors without an ID had the same seat. At some percent
// they all got the feature at once.
func TestV1AnUnknownVisitorHasNoSeat(t *testing.T) {
	flag := Flag{Name: "new-checkout", Rules: []Rule{{Percent: 100, On: true}}}
	if For(flag, User{}) {
		t.Error("the visitor has a seat")
	}
	flag.On = true
	if !For(flag, User{}) {
		t.Error("the default is for everybody")
	}
}

// Every service must work out the same number, in every language. The test of
// the Java client reads the same file.
func TestV1TheSeatsOfOtherLanguages(t *testing.T) {
	type seats struct {
		Flag  string         `json:"flag"`
		Users []int          `json:"users"` // user-0, user-1, ...
		Names map[string]int `json:"names"`
	}
	const path = "../../examples/seats.json"
	want := seats{Flag: "new-checkout", Names: map[string]int{}}
	for i := 0; i < 1000; i++ {
		want.Users = append(want.Users, Seat(fmt.Sprint("user-", i), want.Flag))
	}
	for _, name := range []string{"alice", "bob", "zoë", "李雷", ""} {
		want.Names[name] = Seat(name, want.Flag)
	}
	if want.Names["alice"] != 49 || want.Names["bob"] != 27 || Seat("alice", "dark-mode") != 66 || Seat("bob", "dark-mode") != 5 {
		t.Fatal("the numbers have changed, and so has every rollout that is under way")
	}
	if os.Getenv("WRITE_SEATS") != "" {
		data, _ := json.Marshal(want)
		must(t, os.WriteFile(path, append(data, '\n'), 0o644))
	}
	data, err := os.ReadFile(path)
	must(t, err)
	var got seats
	must(t, json.Unmarshal(data, &got))
	if !reflect.DeepEqual(got, want) {
		t.Error("examples/seats.json is old: WRITE_SEATS=1 go test ./pkg/flags -run Seats")
	}
}

func TestV1MorePercentTakesNothingAway(t *testing.T) {
	ten, twenty := 0, 0
	for i := 0; i < 1000; i++ {
		user := User{ID: fmt.Sprint("user-", i)}
		at := func(p int) bool { return For(Flag{Name: "new-checkout", Rules: []Rule{{Percent: p, On: true}}}, user) }
		if at(10) {
			ten++
			if !at(20) {
				t.Fatalf("%s loses the feature", user.ID)
			}
		}
		if at(20) {
			twenty++
		}
	}
	if ten == 0 || twenty <= ten {
		t.Errorf("%d and %d of 1000", ten, twenty)
	}
}

// Half of the people get A, and half get B. When the flags do not know of each
// other, a quarter gets both. When the seat did not depend on the flag, it would
// be the same half.
func TestV1EveryFlagHasItsOwnSeats(t *testing.T) {
	a, b := Flag{Name: "a", Rules: []Rule{{Percent: 50, On: true}}}, Flag{Name: "b", Rules: []Rule{{Percent: 50, On: true}}}
	inA, inB, both := 0, 0, 0
	const people = 100_000
	for i := 0; i < people; i++ {
		user := User{ID: fmt.Sprint("user-", i)}
		if For(a, user) {
			inA++
		}
		if For(b, user) {
			inB++
		}
		if For(a, user) && For(b, user) {
			both++
		}
	}
	near := func(n int, share float64) bool {
		return float64(n) > (share-0.01)*people && float64(n) < (share+0.01)*people
	}
	if !near(inA, 0.5) || !near(inB, 0.5) || !near(both, 0.25) {
		t.Errorf("A %d, B %d, both %d of %d", inA, inB, both, people)
	}
}

// ── the store ───────────────────────────────────────────────────────────────

// Before the fix, the log had every question, and no change.
func TestTheLogSaysWhoChangedWhat(t *testing.T) {
	path := filepath.Join(t.TempDir(), "flags.log")
	s := open(t, path)
	must(t, s.Put(Flag{Name: "new-checkout", Note: "one page"}, "ana"))
	must(t, s.Edit("new-checkout", "ben", percent(10)))
	must(t, s.Edit("new-checkout", "ben", func(f *Flag) { f.Rules[0].Percent = 50 }))
	must(t, s.Put(Flag{Name: "dark-mode", On: true}, "ana"))
	must(t, s.Delete("dark-mode", "ana"))

	check := func(s *Store) {
		t.Helper()
		log := s.Log("new-checkout")
		if len(log) != 3 || len(s.Log("")) != 5 {
			t.Fatalf("%d changes of the flag, %d of all", len(log), len(s.Log("")))
		}
		last := log[2]
		if last.Who != "ben" || last.Time.Format("15:04") != "09:03" || last.Old.Rules[0].Percent != 10 || last.New.Rules[0].Percent != 50 {
			t.Errorf("the last change: %+v, from %+v to %+v", last, last.Old, last.New)
		}
		if log[0].Old != nil || s.Log("dark-mode")[1].New != nil {
			t.Error("a new flag has no past, and a deleted one no future")
		}
		want := []Flag{{Name: "new-checkout", Note: "one page", Rules: []Rule{{Percent: 50, On: true}}}}
		if !reflect.DeepEqual(s.All(), want) {
			t.Errorf("the flags are %+v", s.All())
		}
	}
	check(s)
	must(t, s.Close())
	check(open(t, path)) // the same after a restart
}

func TestHalfALineIsNoChange(t *testing.T) {
	path := filepath.Join(t.TempDir(), "flags.log")
	s := open(t, path)
	must(t, s.Put(Flag{Name: "a", On: true}, "ana"))
	must(t, s.Close())
	f, _ := os.OpenFile(path, os.O_APPEND|os.O_WRONLY, 0)
	fmt.Fprint(f, `{"time":"2026-01-05T09:02:00Z","who":"ana","name":"a","new":{"na`)
	f.Close()

	s = open(t, path)
	if flag, _ := s.Get("a"); !flag.On || len(s.Log("")) != 1 {
		t.Errorf("%+v", flag)
	}
	must(t, s.Put(Flag{Name: "b"}, "ana"))
	must(t, s.Close())
	if s = open(t, path); len(s.All()) != 2 {
		t.Errorf("the change after the crash is gone: %+v", s.All())
	}
}

// Before the fix, every change wrote the whole file, and two of them could write
// at the same time: after 8 changes the file was broken in half of the rounds.
func TestChangesAtTheSameTimeLoseNothing(t *testing.T) {
	path := filepath.Join(t.TempDir(), "flags.log")
	s := open(t, path)
	must(t, s.Put(Flag{Name: "a"}, "ana"))
	var all sync.WaitGroup
	for i := 0; i < 20; i++ {
		all.Add(1)
		go func() {
			defer all.Done()
			if err := s.Edit("a", "ana", func(f *Flag) { f.Rules = append(f.Rules, Rule{Users: []string{fmt.Sprint(i)}}) }); err != nil {
				t.Error(err)
			}
		}()
	}
	all.Wait()
	want := s.All()
	must(t, s.Close())
	if got := open(t, path).All(); len(got[0].Rules) != 20 || !reflect.DeepEqual(got, want) {
		t.Errorf("%+v", got)
	}
}

func TestABadChangeChangesNothing(t *testing.T) {
	s := open(t, "")
	must(t, s.Put(Flag{Name: "a", On: true}, "ana"))
	for name, err := range map[string]error{
		"nobody":         s.Put(Flag{Name: "a"}, ""),
		"no name":        s.Put(Flag{}, "ana"),
		"110 percent":    s.Edit("a", "ana", percent(110)),
		"two conditions": s.Put(Flag{Name: "a", Rules: []Rule{{Percent: 5, Domain: "example.com"}}}, "ana"),
		"unknown":        s.Edit("b", "ana", percent(1)),
		"not there":      s.Delete("b", "ana"),
	} {
		if err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
	if len(s.Log("")) != 1 || !s.All()[0].On {
		t.Errorf("%+v", s.All())
	}
}

// ── v2, on the server ───────────────────────────────────────────────────────

// While one program changes a flag again and again, others open lines. Whoever
// adds the changes on the line to the first list must end at the same flag.
func TestV2NoChangeFallsBetweenTheListAndTheLine(t *testing.T) {
	s := open(t, "")
	must(t, s.Put(Flag{Name: "a"}, "ana"))
	const changes = 2000
	go func() {
		for i := 1; i <= changes; i++ {
			_ = s.Edit("a", "ana", func(f *Flag) { f.Note = fmt.Sprint(i) })
		}
	}()
	for last := ""; last != fmt.Sprint(changes); {
		now, line := s.Watch()
		last = now[0].Note
		for step := 0; step < 5 && last != fmt.Sprint(changes); step++ {
			change, open := <-line
			if !open {
				break
			}
			if change.Old.Note != last {
				t.Fatalf("after %q comes the change from %q", last, change.Old.Note)
			}
			last = change.New.Note
		}
		s.Leave(line)
	}
}

// Before the fix, the store left out the change for a client that was slow. If
// it was the last one, the client kept a broken feature for ever.
func TestV2ASlowAppLosesItsLineAndNotAChange(t *testing.T) {
	s := open(t, "")
	must(t, s.Put(Flag{Name: "a"}, "ana"))
	_, slow := s.Watch()
	for i := 0; i < waiting+1; i++ {
		must(t, s.Edit("a", "ana", func(f *Flag) { f.On = !f.On }))
	}
	for i := 0; i < waiting; i++ {
		<-slow
	}
	if _, open := <-slow; open {
		t.Fatal("one change is missing, and the line is still open")
	}
	if len(s.lines) != 0 {
		t.Error("the store still knows the line")
	}
}

// ── over the network ────────────────────────────────────────────────────────

func serve(t *testing.T, s *Store) *httptest.Server {
	t.Helper()
	server := httptest.NewServer(Routes(s))
	t.Cleanup(func() { s.Close(); server.Close() })
	return server
}

func call(t *testing.T, method, url, who, body string) (status int, text string) {
	t.Helper()
	r, err := http.NewRequest(method, url, strings.NewReader(body))
	must(t, err)
	if who != "" {
		r.SetBasicAuth(who, "")
	}
	res, err := http.DefaultClient.Do(r)
	must(t, err)
	defer res.Body.Close()
	data, _ := io.ReadAll(res.Body)
	return res.StatusCode, string(data)
}

// Before the fix, there was only PUT. Switching a flag on deleted its rules.
func TestPatchLeavesTheRulesAlone(t *testing.T) {
	s := open(t, "")
	url := serve(t, s).URL + "/flags/new-checkout"
	call(t, "PUT", url, "ana", `{"note": "one page", "rules": [{"domain": "example.com", "on": true}]}`)
	status, body := call(t, "PATCH", url, "ben", `{"on": true}`)
	want := `{"name":"new-checkout","on":true,"rules":[{"domain":"example.com","on":true}],"note":"one page"}` + "\n"
	if status != 200 || body != want {
		t.Errorf("%d %s", status, body)
	}
	if log := s.Log(""); len(log) != 2 || log[1].Who != "ben" {
		t.Errorf("%+v", log)
	}
}

func TestTheServerSaysWhatIsWrong(t *testing.T) {
	s := open(t, "")
	must(t, s.Put(Flag{Name: "a", On: true}, "ana"))
	url := serve(t, s).URL + "/flags/"
	for _, c := range []struct {
		method, name, who, body string
		want                    int
	}{
		{"PATCH", "a", "", `{"on": false}`, 401},
		{"PATCH", "a", "ana", `{"enabled": false}`, 400}, // a typo must not look like a success
		{"PATCH", "a", "ana", `{"rules": [{"percent": 500}]}`, 400},
		{"PATCH", "b", "ana", `{"on": true}`, 404},
		{"PUT", "a", "ana", `{"name": "b"}`, 400},
		{"PUT", "a", "ana", `{`, 400},
		{"DELETE", "b", "ana", ``, 404},
		{"GET", "b/evaluate", "", ``, 404},
	} {
		if status, body := call(t, c.method, url+c.name, c.who, c.body); status != c.want {
			t.Errorf("%s %s %s: %d %s, want %d", c.method, c.name, c.body, status, body, c.want)
		}
	}
	if len(s.Log("")) != 1 {
		t.Errorf("%+v", s.Log(""))
	}
}

func TestEvaluateShowsTheSeat(t *testing.T) {
	s := open(t, "")
	must(t, s.Put(Flag{Name: "new-checkout", Rules: []Rule{{Percent: 50, On: true}}}, "ana"))
	_, body := call(t, "GET", serve(t, s).URL+"/flags/new-checkout/evaluate?user=alice", "", "")
	if body != `{"flag":"new-checkout","on":true,"seat":49,"user":"alice"}`+"\n" {
		t.Error(body)
	}
}

func client(server string, decide func(Flag, User) bool) *Client {
	c := NewClient(server, decide)
	c.pause = time.Millisecond
	return c
}

func listen(t *testing.T, c *Client) {
	t.Helper()
	ctx, stop := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { c.Listen(ctx); close(done) }()
	t.Cleanup(func() { stop(); <-done })
}

func TestV1AChangeArrivesWithTheNextQuestion(t *testing.T) {
	s := open(t, "")
	must(t, s.Put(Flag{Name: "a", On: true}, "ana"))
	server := serve(t, s)
	c := client(server.URL, For)
	if c.On("a", User{}) {
		t.Error("a flag that the client does not know is on")
	}
	must(t, c.Refresh(context.Background()))
	must(t, s.Delete("a", "ana"))
	if !c.On("a", User{}) {
		t.Error("nobody has told the client yet")
	}
	must(t, c.Refresh(context.Background()))
	if c.On("a", User{}) {
		t.Error("the flag is deleted, and the client still has it")
	}

	must(t, s.Put(Flag{Name: "a", On: true}, "ana"))
	must(t, c.Refresh(context.Background()))
	server.Close()
	if err := c.Refresh(context.Background()); err == nil || !c.On("a", User{}) {
		t.Errorf("the server is down (%v), and the client must go on with what it knows", err)
	}
}

func TestV2AChangeArrivesAtOnce(t *testing.T) {
	s := open(t, "")
	must(t, s.Put(Flag{Name: "a"}, "ana"))
	c := client(serve(t, s).URL, For)
	listen(t, c)
	soon(t, "the client has the first list", func() bool { _, known := c.Flag("a"); return known })
	must(t, s.Edit("a", "ana", func(f *Flag) { f.On = true }))
	soon(t, "a is on", func() bool { return c.On("a", User{}) })
	must(t, s.Delete("a", "ana"))
	soon(t, "a is gone", func() bool { _, known := c.Flag("a"); return !known })
}

// Before the fix, a flag that was deleted while a client was away stayed in the
// client: the list after a new call had only the flags that exist.
func TestV2AfterABreakTheClientHasEverything(t *testing.T) {
	s := open(t, "")
	must(t, s.Put(Flag{Name: "old", On: true}, "ana"))
	first := httptest.NewUnstartedServer(Routes(s))
	first.Start()
	address := first.Listener.Addr().String()
	c := client(first.URL, For)
	listen(t, c)
	soon(t, "the client has old", func() bool { return c.On("old", User{}) })

	first.CloseClientConnections()
	first.Listener.Close()
	must(t, s.Delete("old", "ana"))
	must(t, s.Put(Flag{Name: "new", On: true}, "ana"))
	if !c.On("old", User{}) {
		t.Error("the server is away, and the client has forgotten its flags")
	}

	listener, err := net.Listen("tcp", address)
	must(t, err)
	second := httptest.NewUnstartedServer(Routes(s))
	second.Listener.Close()
	second.Listener = listener
	second.Start()
	defer func() { s.Close(); second.Close() }()
	soon(t, "the client has new, and not old", func() bool { return c.On("new", User{}) && !c.On("old", User{}) })
}

func TestV2ALineThatIsQuietForTooLongIsDead(t *testing.T) {
	calls := make(chan struct{}, 10)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls <- struct{}{}
		fmt.Fprint(w, "event: all\ndata: []\n\n")
		_ = http.NewResponseController(w).Flush()
		<-r.Context().Done() // and then nothing, like a cable that somebody pulled out
	}))
	defer server.Close()
	c := client(server.URL, For)
	c.patience = 20 * time.Millisecond
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	go c.Listen(ctx)
	<-calls
	select {
	case <-calls:
	case <-time.After(20 * time.Second):
		t.Error("the client waits for ever")
	}
}

// One phone does not read. The others get every change, and the phone loses its
// line.
func TestV2ABlockedPhoneHoldsUpNobody(t *testing.T) {
	s := open(t, "")
	s.tooLong = 50 * time.Millisecond
	must(t, s.Put(Flag{Name: "a"}, "ana"))
	server := serve(t, s)
	phone, err := net.Dial("tcp", server.Listener.Addr().String())
	must(t, err)
	defer phone.Close()
	fmt.Fprintf(phone, "GET /flags/stream HTTP/1.1\r\nHost: x\r\n\r\n")
	c := client(server.URL, For)
	listen(t, c)
	lines := func() int { s.mu.Lock(); defer s.mu.Unlock(); return len(s.lines) }
	soon(t, "both are on the line", func() bool { return lines() == 2 })

	big := string(bytes.Repeat([]byte("x"), 100_000))
	for i := 1; i <= 200; i++ {
		must(t, s.Edit("a", "ana", func(f *Flag) { f.Note = fmt.Sprint(i, big) }))
	}
	want, _ := s.Get("a")
	soon(t, "the healthy client has the last change", func() bool { flag, _ := c.Flag("a"); return flag.Note == want.Note })
	soon(t, "the phone has lost its line", func() bool { return lines() == 1 })
}
