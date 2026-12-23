package oauth_test

import (
	"errors"
	"net/url"
	"testing"
	"time"

	"dev.pushkar/oauth-provider/pkg/oauth"
)

// version is one position of the switch: a login server, and what the photo API checks.
type version struct {
	name      string
	authorize func(user string, ask oauth.Ask) (string, error)
	exchange  func(oauth.Swap) (oauth.Tokens, error) // nil in v0: there is nothing to swap
	photos    func(token, need string) error
}

func versions(s *oauth.Server) []version {
	api := photoAPI(s)
	open := func(token, _ string) error { _, err := api.Open(token); return err }
	allow := func(token, need string) error { _, err := api.Allow(token, need); return err }

	v0 := oauth.V0{Server: s}
	v1 := oauth.V1{Server: s}
	v2 := oauth.V2{V1: v1}
	return []version{
		{"v0", v0.Authorize, nil, open},
		{"v1", v1.Authorize, v1.Exchange, open},
		{"v2", v2.Authorize, v2.Exchange, open},
		{"v3", v2.Authorize, v2.Exchange, allow},
	}
}

// app logs in to the end: it reads the address that the browser came back with.
func (v version) app(app *oauth.App, address string) (string, error) {
	if v.exchange == nil {
		return oauth.TokenIn(address), nil
	}
	swap, err := app.Back(address)
	if err != nil {
		return "", err
	}
	tokens, err := v.exchange(swap)
	return tokens.Access, err
}

// thief sees everything that passes the browser: what the app asked, and the address that came
// back. The name and the address of the app are no secret either.
func (v version) thief(ask oauth.Ask, address string) (string, error) {
	if v.exchange == nil {
		return oauth.TokenIn(address), nil
	}
	tokens, err := v.exchange(oauth.Swap{
		Code:     must(url.Parse(address)).Query().Get("code"),
		Client:   ask.Client,
		Redirect: ask.Redirect,
		Verifier: ask.Challenge, // the nearest thing to the secret that the thief has
	})
	return tokens.Access, err
}

type result struct{ app, thief string }

// look tries to open Alice's photos and says what came of it.
func (v version) look(token string, err error, need string) string {
	if err == nil {
		err = v.photos(token, need)
	}
	if err != nil {
		return err.Error()
	}
	return "in"
}

func TestWhatEachVersionLetsIn(t *testing.T) {
	used, noVerifier := oauth.ErrCodeUsed.Error(), oauth.ErrVerifier.Error()
	events := []struct {
		name string
		run  func(s *oauth.Server, c *clock, v version) result
		want [4]result
	}{
		{"Alice prints a photo", func(s *oauth.Server, c *clock, v version) result {
			app := printApp()
			address := must(v.authorize("alice", app.Start(photos, "photos:read")))
			token, err := v.app(app, address)
			return result{app: v.look(token, err, "photos:read")}
		}, [4]result{{app: "in"}, {app: "in"}, {app: "in"}, {app: "in"}}},

		{"the thief copies the address and is faster", func(s *oauth.Server, c *clock, v version) result {
			app := printApp()
			ask := app.Start(photos, "photos:read")
			address := must(v.authorize("alice", ask))
			stolen, err1 := v.thief(ask, address)
			token, err2 := v.app(app, address)
			return result{v.look(token, err2, "photos:read"), v.look(stolen, err1, "photos:read")}
		}, [4]result{{"in", "in"}, {used, "in"}, {"in", noVerifier}, {"in", noVerifier}}},

		{"the thief finds the address a minute later", func(s *oauth.Server, c *clock, v version) result {
			app := printApp()
			ask := app.Start(photos, "photos:read")
			address := must(v.authorize("alice", ask))
			token, err2 := v.app(app, address)
			c.wait(time.Minute)
			stolen, err1 := v.thief(ask, address)
			return result{v.look(token, err2, "photos:read"), v.look(stolen, err1, "photos:read")}
		}, [4]result{{"in", "in"}, {"in", used}, {"in", noVerifier}, {"in", noVerifier}}},

		{"the quiz shows its own token to the photo API", func(s *oauth.Server, c *clock, v version) result {
			app := &oauth.App{ID: "quiz-app", Redirect: "https://quiz.example/back"}
			address := must(v.authorize("alice", app.Start(quiz, "quiz:play")))
			token, err := v.app(app, address)
			return result{thief: v.look(token, err, "photos:read")}
		}, [4]result{{thief: "in"}, {thief: "in"}, {thief: "in"}, {thief: oauth.ErrAudience.Error()}}},

		{"the print app deletes a photo, but may only read", func(s *oauth.Server, c *clock, v version) result {
			app := printApp()
			address := must(v.authorize("alice", app.Start(photos, "photos:read")))
			token, err := v.app(app, address)
			return result{app: v.look(token, err, "photos:delete")}
		}, [4]result{{app: "in"}, {app: "in"}, {app: "in"}, {app: oauth.ErrNotAllowed.Error()}}},

		{"a login link of the thief, with their own return address", func(s *oauth.Server, c *clock, v version) result {
			thief := &oauth.App{ID: "print-app", Redirect: "https://print.example.evil.example"}
			address, err := v.authorize("alice", thief.Start(photos, "photos:read"))
			if errors.Is(err, oauth.ErrRedirect) {
				return result{thief: err.Error()}
			}
			token, err := v.app(thief, address)
			return result{thief: v.look(token, err, "photos:read")}
		}, [4]result{
			{thief: oauth.ErrRedirect.Error()}, {thief: oauth.ErrRedirect.Error()},
			{thief: oauth.ErrRedirect.Error()}, {thief: oauth.ErrRedirect.Error()},
		}},
	}
	for _, e := range events {
		for i := range e.want {
			s, c := world()
			v := versions(s)[i]
			got := e.run(s, c, v)
			t.Logf("%-55s %s  app: %-30s thief: %s", e.name, v.name, got.app, got.thief)
			if got != e.want[i] {
				t.Errorf("%s, %s: got %+v, want %+v", e.name, v.name, got, e.want[i])
			}
		}
	}
}
