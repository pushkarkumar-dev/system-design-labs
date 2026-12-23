// The page of this lab has its own small copy of the login server, written in JavaScript. This
// test asks the real one the same things: which requests it takes, which tries to swap a code
// work, what the photo API lets in, and what each attack on the page ends with.
//
// To renew the list: node tools/labs_check.mjs oauth-provider --write
package page_test

import (
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"dev.pushkar/oauth-provider/pkg/oauth"
)

const (
	login  = "https://login.example"
	photos = "https://photos.example"
	quiz   = "https://quiz.example"
	home   = "https://print.example"
)

var noon = time.Date(2027, 1, 1, 12, 0, 0, 0, time.UTC)

type page struct {
	Asks []struct {
		Version  int
		Client   string
		Redirect string
		Resource string
		Scope    string
		Hash     bool
		Want     string
	}
	Swaps []struct {
		Version int
		Name    string
		Tries   []struct {
			Verifier string
			After    int
			Want     string
		}
	}
	Doors []struct {
		Version  int
		Client   string
		Resource string
		Scope    string
		Need     string
		After    int
		Want     string
	}
	Events []struct {
		Version int
		Harm    string
		Choice  int
		In      bool
		Minutes int
	}
}

func read(t *testing.T) page {
	t.Helper()
	text, err := os.ReadFile("page_cases.json")
	if err != nil {
		t.Fatal(err)
	}
	var p page
	if err := json.Unmarshal(text, &p); err != nil {
		t.Fatal(err)
	}
	if len(p.Asks) == 0 || len(p.Swaps) == 0 || len(p.Doors) == 0 || len(p.Events) == 0 {
		t.Fatal("a list of cases is empty")
	}
	return p
}

// Making an RSA key takes long, so all cases share one.
var key = sync.OnceValue(func() *rsa.PrivateKey {
	k, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		panic(err)
	}
	return k
})

type clock struct{ t time.Time }

func (c *clock) Now() time.Time { return c.t }

// world is the login server of the page: two APIs, two apps and a clock that the test moves.
func world() (*oauth.Server, *clock) {
	c := &clock{noon}
	s := oauth.NewServer(login, key())
	s.Now = c.Now
	s.AddAPI(photos, "photos:read", "photos:delete")
	s.AddAPI(quiz, "quiz:play")
	s.AddClient(oauth.Client{
		ID:        "print-app",
		Redirects: []string{home},
		Scopes:    []string{"openid", "email", "profile", "photos:read"},
	})
	s.AddClient(oauth.Client{
		ID:        "quiz-app",
		Redirects: []string{"https://quiz.example/back"},
		Scopes:    []string{"openid", "quiz:play"},
	})
	s.AddUser(oauth.User{ID: "alice", Name: "Alice", Email: "alice@example.com"})
	return s, c
}

// server is one version of the login server: what the browser carries back, and how a code is
// swapped. v0 has nothing to swap.
type server struct {
	authorize func(string, oauth.Ask) (string, error)
	exchange  func(oauth.Swap) (oauth.Tokens, error)
}

func version(s *oauth.Server, v int) server {
	v1 := oauth.V1{Server: s}
	v2 := oauth.V2{V1: v1}
	return []server{
		{authorize: oauth.V0{Server: s}.Authorize},
		{v1.Authorize, v1.Exchange},
		{v2.Authorize, v2.Exchange},
		{v2.Authorize, v2.Exchange},
	}[v]
}

func appFor(client string) *oauth.App {
	redirect := home
	if client == "quiz-app" {
		redirect = "https://quiz.example/back"
	}
	return &oauth.App{ID: client, Redirect: redirect}
}

// word is how the page names a refusal.
func word(err error) string {
	for _, known := range []struct {
		err  error
		word string
	}{
		{oauth.ErrClient, "client"}, {oauth.ErrRedirect, "redirect"}, {oauth.ErrResource, "resource"},
		{oauth.ErrScope, "scope"}, {oauth.ErrChallenge, "challenge"}, {oauth.ErrCode, "code"},
		{oauth.ErrCodeUsed, "used"}, {oauth.ErrVerifier, "verifier"}, {oauth.ErrExpired, "expired"},
		{oauth.ErrAudience, "audience"}, {oauth.ErrNotAllowed, "not allowed"},
	} {
		if errors.Is(err, known.err) {
			return known.word
		}
	}
	return fmt.Sprint(err)
}

func TestTheSameAnswerToARequest(t *testing.T) {
	for _, c := range read(t).Asks {
		s, _ := world()
		ask := appFor("print-app").Start(c.Resource, c.Scope)
		ask.Client, ask.Redirect = c.Client, c.Redirect
		if !c.Hash {
			ask.Challenge = ""
		}
		got := "yes"
		if _, err := version(s, c.Version).authorize("alice", ask); err != nil {
			got = word(err)
		}
		if got != c.Want {
			t.Errorf("v%d %+v: the page says %q, the login server %q", c.Version, c, c.Want, got)
		}
	}
}

func TestTheSameAnswerToASwap(t *testing.T) {
	for _, c := range read(t).Swaps {
		s, clk := world()
		v, app := version(s, c.Version), appFor("print-app")
		ask := app.Start(photos, "photos:read")
		address, err := v.authorize("alice", ask)
		if err != nil {
			t.Fatal(err)
		}
		right, err := app.Back(address)
		if err != nil {
			t.Fatal(err)
		}
		shown := map[string]string{"right": right.Verifier, "none": "", "hash": ask.Challenge, "made up": strings.Repeat("x", 43)}
		for i, try := range c.Tries {
			clk.t = noon.Add(time.Duration(try.After) * time.Second)
			swap := right
			swap.Verifier = shown[try.Verifier]
			got := "token"
			if _, err := v.exchange(swap); err != nil {
				got = word(err)
			}
			if got != try.Want {
				t.Errorf("v%d, %s, try %d: the page says %q, the login server %q", c.Version, c.Name, i+1, try.Want, got)
			}
		}
	}
}

// tokenFor runs a login to its end and gives the token.
func tokenFor(t *testing.T, s *oauth.Server, v int, app *oauth.App, resource, scope string) string {
	t.Helper()
	server := version(s, v)
	address, err := server.authorize("alice", app.Start(resource, scope))
	if err != nil {
		t.Fatal(err)
	}
	if v == 0 {
		return oauth.TokenIn(address)
	}
	swap, err := app.Back(address)
	if err != nil {
		t.Fatal(err)
	}
	tokens, err := server.exchange(swap)
	if err != nil {
		t.Fatal(err)
	}
	return tokens.Access
}

// knock is the door of the photo API: up to v2 it opens, in v3 it reads the token as well.
func knock(s *oauth.Server, v int, token, need string) (oauth.Claims, error) {
	api := oauth.API{Name: photos, Key: s.PublicKey(), Now: s.Now}
	if v < 3 {
		return api.Open(token)
	}
	return api.Allow(token, need)
}

func TestTheSameAnswerAtTheDoor(t *testing.T) {
	for _, c := range read(t).Doors {
		s, clk := world()
		token := tokenFor(t, s, c.Version, appFor(c.Client), c.Resource, c.Scope)
		clk.t = noon.Add(time.Duration(c.After) * time.Second)
		got := "in"
		if _, err := knock(s, c.Version, token, c.Need); err != nil {
			got = word(err)
		}
		if got != c.Want {
			t.Errorf("%+v: the page says %q, the photo API %q", c, c.Want, got)
		}
	}
}

// attack is one row of "Break it": does the thief get what he wants, and for how long?
func attack(t *testing.T, v int, harm string, choice int) (bool, int) {
	t.Helper()
	s, clk := world()
	server, app := version(s, v), appFor("print-app")

	// in says whether a token opens the door, and how many minutes it has left.
	in := func(token, need string) (bool, int) {
		claims, err := knock(s, v, token, need)
		if err != nil {
			return false, 0
		}
		left := time.Unix(claims.Expires, 0).Sub(clk.t)
		return true, int(math.Ceil(left.Minutes()))
	}

	switch harm {
	case "quiz":
		return in(tokenFor(t, s, v, appFor("quiz-app"), quiz, "quiz:play"), "photos:read")
	case "delete":
		return in(tokenFor(t, s, v, app, photos, "photos:read"), "photos:delete")
	}

	ask := app.Start(photos, "photos:read")
	if harm == "link" {
		// The thief starts the login with a secret of his own, so PKCE is no help.
		ask.Redirect = []string{"https://print.example.evil.example", "https://evil.example", "https://print.example/photos"}[choice]
		app.Redirect = ask.Redirect
	}
	address, err := server.authorize("alice", ask)
	if err != nil {
		return false, 0
	}
	if harm == "later" {
		// The login happened eight minutes ago, and the app has had its token.
		if v > 0 {
			swap, _ := app.Back(address)
			if _, err := server.exchange(swap); err != nil {
				t.Fatal(err)
			}
		}
		clk.t = clk.t.Add(8 * time.Minute)
	}
	if v == 0 {
		return in(oauth.TokenIn(address), "photos:read")
	}

	seen, err := url.Parse(address)
	if err != nil {
		t.Fatal(err)
	}
	stolen := oauth.Swap{Code: seen.Query().Get("code"), Client: "print-app", Redirect: ask.Redirect}
	var own oauth.Swap // what the real app sends a moment later
	if harm == "race" {
		if own, err = app.Back(address); err != nil {
			t.Fatal(err)
		}
		if v > 1 {
			stolen.Verifier = []string{"", ask.Challenge, strings.Repeat("x", 43)}[choice]
		}
	}
	if harm == "link" {
		own, err = app.Back(address)
		if err != nil {
			t.Fatal(err)
		}
		stolen = own
	}

	tokens, err := server.exchange(stolen)
	if harm == "race" {
		// The page says: in v1 the app comes too late, with PKCE it still gets its token.
		_, late := server.exchange(own)
		switch {
		case v == 1 && !errors.Is(late, oauth.ErrCodeUsed):
			t.Errorf("v1: the app should hear that the code was used, it heard %v", late)
		case v > 1 && late != nil:
			t.Errorf("v%d: the app should still get its token, it heard %v", v, late)
		}
	}
	if err != nil {
		return false, 0
	}
	return in(tokens.Access, "photos:read")
}

func TestEveryAttackOnThePageEndsTheSameWay(t *testing.T) {
	for _, c := range read(t).Events {
		open, minutes := attack(t, c.Version, c.Harm, c.Choice)
		if open != c.In {
			t.Errorf("v%d %s %d: the page says in=%t, the Go code %t", c.Version, c.Harm, c.Choice, c.In, open)
		}
		// Only the attacks on the album show how long the thief stays.
		if c.Harm != "delete" && c.Harm != "quiz" && minutes != c.Minutes {
			t.Errorf("v%d %s %d: the page says %d minutes, the Go code %d", c.Version, c.Harm, c.Choice, c.Minutes, minutes)
		}
	}
}

// Step 6 of v3 on the page: the login server cancels a token, and the photo API goes on taking
// it until it ends, because it never asks.
func TestACancelledTokenStillOpensTheAlbumUntilItEnds(t *testing.T) {
	s, clk := world()
	v2, app := oauth.V2{V1: oauth.V1{Server: s}}, appFor("print-app")
	address, err := v2.Authorize("alice", app.Start(photos, "photos:read"))
	if err != nil {
		t.Fatal(err)
	}
	swap, err := app.Back(address)
	if err != nil {
		t.Fatal(err)
	}
	tokens, err := v2.Exchange(swap)
	if err != nil {
		t.Fatal(err)
	}
	clk.t = noon.Add(20 * time.Minute)
	if _, err := v2.Exchange(swap); err == nil {
		t.Fatal("the code worked twice")
	}
	for _, minute := range []int{0, 10, 20, 30, 40, 50, 60} {
		clk.t = noon.Add(time.Duration(minute) * time.Minute)
		_, err := knock(s, 3, tokens.Access, "photos:read")
		if want := minute < 60; (err == nil) != want {
			t.Errorf("after %d minutes: open should be %t, got %v", minute, want, err)
		}
	}
}
