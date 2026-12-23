package oauth_test

import (
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"math/big"
	"net/url"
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

	// The example pair from RFC 7636, appendix B.
	verifier  = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
	challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
)

var noon = time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)

// Making an RSA key takes long, so all tests share one.
var loginKey = sync.OnceValue(func() *rsa.PrivateKey {
	return must(rsa.GenerateKey(rand.Reader, 2048))
})

type clock struct{ t time.Time }

func (c *clock) Now() time.Time       { return c.t }
func (c *clock) wait(d time.Duration) { c.t = c.t.Add(d) }

// world is a login server with two APIs, three apps and two users, and a clock to move.
func world() (*oauth.Server, *clock) {
	c := &clock{noon}
	s := oauth.NewServer(login, loginKey())
	s.Now = c.Now
	s.AddAPI(photos, "photos:read", "photos:delete")
	s.AddAPI(quiz, "quiz:play")
	s.AddClient(oauth.Client{
		ID:        "print-app",
		Redirects: []string{"https://print.example"},
		Scopes:    []string{"openid", "email", "profile", "photos:read"},
	})
	s.AddClient(oauth.Client{
		ID:        "album-app",
		Secret:    "album-secret",
		Redirects: []string{"https://album.example/back"},
		Scopes:    []string{"openid", "email", "photos:read", "photos:delete"},
	})
	s.AddClient(oauth.Client{
		ID:        "quiz-app",
		Redirects: []string{"https://quiz.example/back"},
		Scopes:    []string{"openid", "quiz:play"},
	})
	s.AddUser(oauth.User{ID: "alice", Name: "Alice", Email: "alice@example.com"})
	s.AddUser(oauth.User{ID: "mallory", Name: "Mallory", Email: "mallory@example.com"})
	return s, c
}

func printApp() *oauth.App {
	return &oauth.App{ID: "print-app", Redirect: "https://print.example"}
}

func albumApp() *oauth.App {
	return &oauth.App{ID: "album-app", Secret: "album-secret", Redirect: "https://album.example/back"}
}

func photoAPI(s *oauth.Server) oauth.API {
	return oauth.API{Name: photos, Key: s.PublicKey(), Now: s.Now}
}

// logIn runs a whole login with the login server of v2 and v3.
func logIn(t *testing.T, s *oauth.Server, app *oauth.App, resource, scope string) oauth.Tokens {
	t.Helper()
	v2 := oauth.V2{V1: oauth.V1{Server: s}}
	address := must(v2.Authorize("alice", app.Start(resource, scope)))
	return must(v2.Exchange(must(app.Back(address))))
}

// --- v1: the code ---

func TestAuthorizationCodeIssuedAndConsumedOnce(t *testing.T) {
	s, _ := world()
	v1, app := oauth.V1{Server: s}, albumApp()
	swap := must(app.Back(must(v1.Authorize("alice", app.Start(photos, "photos:read")))))

	tokens := must(v1.Exchange(swap))
	if tokens.Access == "" || tokens.Type != "Bearer" {
		t.Fatalf("no Bearer token: %+v", tokens)
	}
	_, err := v1.Exchange(swap)
	wantError(t, err, oauth.ErrCodeUsed)
}

func TestExpiredCodeRejected(t *testing.T) {
	s, c := world()
	v1, app := oauth.V1{Server: s}, albumApp()
	swap := must(app.Back(must(v1.Authorize("alice", app.Start(photos, "photos:read")))))
	late := must(app.Back(must(v1.Authorize("alice", app.Start(photos, "photos:read")))))

	c.wait(10*time.Minute - time.Second)
	must(v1.Exchange(swap))
	c.wait(time.Second)
	_, err := v1.Exchange(late)
	wantError(t, err, oauth.ErrCode)
}

func TestACodeWorksOnlyForItsOwnApp(t *testing.T) {
	s, _ := world()
	v1, app := oauth.V1{Server: s}, albumApp()
	good := must(app.Back(must(v1.Authorize("alice", app.Start(photos, "photos:read")))))
	for name, c := range map[string]struct {
		change func(*oauth.Swap)
		want   error
	}{
		"made-up code":         {func(s *oauth.Swap) { s.Code = "made-up" }, oauth.ErrCode},
		"another app":          {func(s *oauth.Swap) { s.Client, s.Secret = "print-app", "" }, oauth.ErrCode},
		"another address":      {func(s *oauth.Swap) { s.Redirect = "https://print.example" }, oauth.ErrCode},
		"wrong secret":         {func(s *oauth.Swap) { s.Secret = "guessed" }, oauth.ErrSecret},
		"no secret":            {func(s *oauth.Swap) { s.Secret = "" }, oauth.ErrSecret},
		"right secret, longer": {func(s *oauth.Swap) { s.Secret += "!" }, oauth.ErrSecret},
	} {
		bad := good
		c.change(&bad)
		_, err := v1.Exchange(bad)
		if !errors.Is(err, c.want) {
			t.Errorf("%s: got %v, want %v", name, err, c.want)
		}
	}
	must(v1.Exchange(good)) // none of the wrong tries used the code up
}

func TestConcurrentExchange(t *testing.T) {
	s, _ := world()
	v1, app := oauth.V1{Server: s}, albumApp()
	swap := must(app.Back(must(v1.Authorize("alice", app.Start(photos, "photos:read")))))

	var all sync.WaitGroup
	results := make(chan error, 20)
	for range 20 {
		all.Add(1)
		go func() {
			defer all.Done()
			_, err := v1.Exchange(swap)
			results <- err
		}()
	}
	all.Wait()
	close(results)
	tokens := 0
	for err := range results {
		if err == nil {
			tokens++
		} else {
			wantError(t, err, oauth.ErrCodeUsed)
		}
	}
	if tokens != 1 {
		t.Fatalf("one code gave %d tokens, want 1", tokens)
	}
}

// The login server cancels the token when the code comes a second time (RFC 6749, 4.1.2).
// It can only do so for itself: the photo API looks at the signature and never asks.
func TestSecondUseCancelsTheTokenOnlyAtTheLoginServer(t *testing.T) {
	s, c := world()
	v1, app := oauth.V1{Server: s}, printApp()

	swap := must(app.Back(must(v1.Authorize("alice", app.Start("", "openid")))))
	about := must(v1.Exchange(swap))
	must(s.Userinfo(about.Access))
	_, err := v1.Exchange(swap)
	wantError(t, err, oauth.ErrCodeUsed)
	_, err = s.Userinfo(about.Access)
	wantError(t, err, oauth.ErrCancelled)

	swap = must(app.Back(must(v1.Authorize("alice", app.Start(photos, "photos:read")))))
	picture := must(v1.Exchange(swap))
	_, err = v1.Exchange(swap)
	wantError(t, err, oauth.ErrCodeUsed)
	c.wait(time.Hour - time.Second)
	if _, err := photoAPI(s).Allow(picture.Access, "photos:read"); err != nil {
		t.Fatalf("the photo API can't know that the token was cancelled, but it said: %v", err)
	}
}

// --- v2: PKCE ---

func TestPKCEHappyPath(t *testing.T) {
	s, _ := world()
	v2 := oauth.V2{V1: oauth.V1{Server: s}}
	code := codeIn(t, must(v2.Authorize("alice", askWith(challenge, "S256"))))
	tokens := must(v2.Exchange(oauth.Swap{
		Code: code, Client: "print-app", Redirect: "https://print.example", Verifier: verifier,
	}))
	if tokens.Access == "" || tokens.ID == "" {
		t.Fatalf("a login with openid gives two tokens, got %+v", tokens)
	}
}

func TestPKCEVerifierMismatchRejected(t *testing.T) {
	s, _ := world()
	v2 := oauth.V2{V1: oauth.V1{Server: s}}
	code := codeIn(t, must(v2.Authorize("alice", askWith(challenge, "S256"))))
	swap := oauth.Swap{Code: code, Client: "print-app", Redirect: "https://print.example"}

	// The thief knows the challenge, because it passed the browser. They can leave the verifier
	// out, guess, or try the challenge itself.
	for _, tried := range []string{"", "a guess", challenge, verifier + "x"} {
		swap.Verifier = tried
		_, err := v2.Exchange(swap)
		wantError(t, err, oauth.ErrVerifier)
	}
	swap.Verifier = verifier
	must(v2.Exchange(swap)) // and Alice's app still gets its token
}

func TestPublicClientRequiresPKCE(t *testing.T) {
	s, _ := world()
	v2 := oauth.V2{V1: oauth.V1{Server: s}}
	for _, ask := range []oauth.Ask{
		askWith("", ""),
		askWith("", "S256"),
		askWith(challenge, ""), // RFC 7636: no method means "plain"
		askWith(verifier, "plain"),
	} {
		_, err := v2.Authorize("alice", ask)
		wantError(t, err, oauth.ErrChallenge)
	}
	// An app with a secret needs PKCE too.
	ask := albumApp().Start(photos, "photos:read")
	ask.Challenge, ask.Method = "", ""
	_, err := v2.Authorize("alice", ask)
	wantError(t, err, oauth.ErrChallenge)
}

// --- v3: the API looks closer ---

func TestAPIReadsForWhomATokenIsMade(t *testing.T) {
	s, _ := world()
	api := photoAPI(s)
	mine := logIn(t, s, printApp(), photos, "openid photos:read")
	other := logIn(t, s, &oauth.App{ID: "quiz-app", Redirect: "https://quiz.example/back"}, quiz, "quiz:play")
	about := logIn(t, s, printApp(), "", "openid")

	if _, err := api.Allow(mine.Access, "photos:read"); err != nil {
		t.Fatalf("a good token was refused: %v", err)
	}
	for name, token := range map[string]string{
		"a token for the quiz":         other.Access,
		"a token for the login server": about.Access,
		"an ID token":                  mine.ID,
	} {
		if _, err := api.Open(token); err != nil {
			t.Errorf("%s: v2 lets it in, but got %v", name, err)
		}
		if _, err := api.Allow(token, "photos:read"); !errors.Is(err, oauth.ErrAudience) {
			t.Errorf("%s: got %v, want %v", name, err, oauth.ErrAudience)
		}
	}
}

func TestAPIReadsWhatATokenAllows(t *testing.T) {
	s, _ := world()
	api := photoAPI(s)
	look := logIn(t, s, albumApp(), photos, "photos:read")
	_, err := api.Allow(look.Access, "photos:delete")
	wantError(t, err, oauth.ErrNotAllowed)
	both := logIn(t, s, albumApp(), photos, "photos:read photos:delete")
	must(api.Allow(both.Access, "photos:delete"))
}

func TestTokenExpiredAfterTTL(t *testing.T) {
	s, c := world()
	api := photoAPI(s)
	tokens := logIn(t, s, printApp(), photos, "photos:read")
	if tokens.Expires != 3600 {
		t.Errorf("expires_in is %d, want 3600", tokens.Expires)
	}
	c.wait(time.Hour - time.Second)
	must(api.Allow(tokens.Access, "photos:read"))
	c.wait(time.Second)
	_, err := api.Allow(tokens.Access, "photos:read")
	wantError(t, err, oauth.ErrExpired)
}

func TestChangedOrForeignTokenRejected(t *testing.T) {
	s, _ := world()
	api := photoAPI(s)
	token := logIn(t, s, printApp(), photos, "photos:read").Access
	parts := strings.Split(token, ".")
	more := b64(strings.Replace(unb64(parts[1]), "photos:read", "photos:read photos:delete", 1))
	none := b64(`{"alg":"none"}`)

	other := oauth.NewServer(login, must(rsa.GenerateKey(rand.Reader, 2048)))
	other.Now = s.Now
	other.AddAPI(photos, "photos:read")
	other.AddClient(oauth.Client{
		ID: "print-app", Redirects: []string{"https://print.example"}, Scopes: []string{"photos:read"},
	})
	for name, bad := range map[string]string{
		"more rights":          parts[0] + "." + more + "." + parts[2],
		"without a signature":  none + "." + parts[1] + ".",
		"another login server": logIn(t, other, printApp(), photos, "photos:read").Access,
		"no token at all":      "not.a.token",
		"empty":                "",
	} {
		if _, err := api.Allow(bad, "photos:read"); !errors.Is(err, oauth.ErrToken) {
			t.Errorf("%s: got %v, want %v", name, err, oauth.ErrToken)
		}
	}
}

// --- what every version checks before it answers the browser ---

func TestWrongRedirectURIRejected(t *testing.T) {
	s, _ := world()
	for _, address := range []string{
		"https://evil.example/steal",
		"https://print.example.evil.example", // begins like the right one
		"https://print.example/",
		"http://print.example",
		"",
	} {
		ask := askWith(challenge, "S256")
		ask.Redirect = address
		for name, authorize := range everyAuthorize(s) {
			if _, err := authorize("alice", ask); !errors.Is(err, oauth.ErrRedirect) {
				t.Errorf("%s, %q: got %v, want %v", name, address, err, oauth.ErrRedirect)
			}
		}
	}
}

func TestAnAppGetsOnlyTheScopesItIsRegisteredFor(t *testing.T) {
	s, _ := world()
	for _, c := range []struct {
		client, redirect, resource, scope string
		want                              error
	}{
		{"unknown-app", "https://print.example", photos, "photos:read", oauth.ErrClient},
		{"print-app", "https://print.example", photos, "photos:delete", oauth.ErrScope},
		{"print-app", "https://print.example", photos, "photos:read nonsense", oauth.ErrScope},
		{"print-app", "https://print.example", quiz, "photos:read", oauth.ErrScope},
		{"print-app", "https://print.example", "", "photos:read", oauth.ErrScope},
		{"print-app", "https://print.example", "https://nobody.example", "openid", oauth.ErrResource},
	} {
		ask := oauth.Ask{Client: c.client, Redirect: c.redirect, Resource: c.resource, Scope: c.scope,
			Challenge: challenge, Method: "S256"}
		for name, authorize := range everyAuthorize(s) {
			if _, err := authorize("alice", ask); !errors.Is(err, c.want) {
				t.Errorf("%s, %+v: got %v", name, c, err)
			}
		}
	}
}

func TestStateParameterPreserved(t *testing.T) {
	s, _ := world()
	ask := askWith(challenge, "S256")
	ask.State = "a state & more=1#"
	u := must(url.Parse(must(oauth.V1{Server: s}.Authorize("alice", ask))))
	if got := u.Query().Get("state"); got != ask.State {
		t.Errorf("v1: state came back as %q, want %q", got, ask.State)
	}
	u = must(url.Parse(must(oauth.V0{Server: s}.Authorize("alice", ask))))
	if got := must(url.ParseQuery(u.EscapedFragment())).Get("state"); got != ask.State {
		t.Errorf("v0: state came back as %q, want %q", got, ask.State)
	}
}

// --- the app ---

// Mallory logs in as Mallory, stops before the last step, and gets Alice to open the address.
func TestAppRefusesAnAnswerItDidNotAskFor(t *testing.T) {
	s, _ := world()
	v1 := oauth.V1{Server: s}
	planted := must(v1.Authorize("mallory", printApp().Start(photos, "photos:read")))

	app := printApp()
	_, err := app.Back(planted) // Alice's app has not even started a login
	wantError(t, err, oauth.ErrState)
	_, err = app.Back("https://print.example?code=x")
	wantError(t, err, oauth.ErrState)

	honest := must(v1.Authorize("alice", app.Start(photos, "photos:read")))
	_, err = app.Back(planted)
	wantError(t, err, oauth.ErrState)
	must(app.Back(honest))
	_, err = app.Back(honest) // one answer for each login
	wantError(t, err, oauth.ErrState)
}

func TestIDTokenSaysWhoLoggedIn(t *testing.T) {
	s, _ := world()
	app := printApp()
	tokens := logIn(t, s, app, "", "openid email")
	who := must(app.WhoIsIt(tokens.ID, s.PublicKey(), noon))
	if who.Subject != "alice" || who.Email != "alice@example.com" || who.Name != "" {
		t.Errorf("only sub and email were asked for, got %+v", who)
	}

	_, err := app.WhoIsIt(tokens.Access, s.PublicKey(), noon) // a key is not a proof of who you are
	wantError(t, err, oauth.ErrAudience)
	_, err = albumApp().WhoIsIt(tokens.ID, s.PublicKey(), noon)
	wantError(t, err, oauth.ErrAudience)
	app.Start("", "openid") // a new login: the ID token of the old one is not its answer
	_, err = app.WhoIsIt(tokens.ID, s.PublicKey(), noon)
	wantError(t, err, oauth.ErrNonce)
}

// --- the login server's own API and its public pages ---

func TestUserinfoRequiresValidBearer(t *testing.T) {
	s, _ := world()
	_, err := s.Userinfo("not.a.token")
	wantError(t, err, oauth.ErrToken)

	photo := logIn(t, s, printApp(), photos, "openid photos:read")
	_, err = s.Userinfo(photo.Access)
	wantError(t, err, oauth.ErrAudience)
	_, err = s.Userinfo(photo.ID)
	wantError(t, err, oauth.ErrAudience)
}

func TestUserinfoGivesOnlyWhatTheScopeAllows(t *testing.T) {
	s, _ := world()
	for scope, want := range map[string]oauth.UserInfo{
		"openid":               {Subject: "alice"},
		"openid email":         {Subject: "alice", Email: "alice@example.com"},
		"openid email profile": {Subject: "alice", Email: "alice@example.com", Name: "Alice"},
	} {
		if got := must(s.Userinfo(logIn(t, s, printApp(), "", scope).Access)); got != want {
			t.Errorf("%q: got %+v, want %+v", scope, got, want)
		}
	}
	_, err := s.Userinfo(logIn(t, s, printApp(), "", "email").Access)
	wantError(t, err, oauth.ErrNotAllowed)
}

// Somebody else has only the public list, and can check every token with it.
func TestJWKSReturnsCorrectRSAPublicKey(t *testing.T) {
	s, _ := world()
	var list oauth.JWKS
	must(0, json.Unmarshal(must(json.Marshal(s.Keys())), &list))
	jwk := list.Keys[0]
	if jwk.Kty != "RSA" || jwk.Alg != "RS256" || jwk.Use != "sig" {
		t.Errorf("wrong kind of key: %+v", jwk)
	}
	key := &rsa.PublicKey{
		N: new(big.Int).SetBytes([]byte(unb64(jwk.N))),
		E: int(new(big.Int).SetBytes([]byte(unb64(jwk.E))).Int64()),
	}

	app := printApp()
	tokens := logIn(t, s, app, photos, "openid photos:read")
	must(oauth.API{Name: photos, Key: key, Now: s.Now}.Allow(tokens.Access, "photos:read"))
	must(app.WhoIsIt(tokens.ID, key, noon))
	for _, token := range []string{tokens.Access, tokens.ID} {
		head, _, _ := strings.Cut(token, ".")
		if text := unb64(head); !strings.Contains(text, `"RS256"`) || !strings.Contains(text, jwk.Kid) {
			t.Errorf("header %s does not name the key %s", text, jwk.Kid)
		}
	}
}

func TestOIDCDiscoveryDocument(t *testing.T) {
	s, _ := world()
	d := s.Discovery()
	for name, address := range map[string][2]string{
		"issuer":                 {d.Issuer, login},
		"authorization_endpoint": {d.Authorize, login + "/authorize"},
		"token_endpoint":         {d.Token, login + "/token"},
		"userinfo_endpoint":      {d.Userinfo, login + "/userinfo"},
		"jwks_uri":               {d.Keys, login + "/.well-known/jwks.json"},
	} {
		if address[0] != address[1] {
			t.Errorf("%s is %q, want %q", name, address[0], address[1])
		}
	}
	if len(d.PKCE) != 1 || d.PKCE[0] != "S256" {
		t.Errorf("the only method is S256, but the page says %v", d.PKCE)
	}
}

// --- helpers ---

func everyAuthorize(s *oauth.Server) map[string]func(string, oauth.Ask) (string, error) {
	v1 := oauth.V1{Server: s}
	return map[string]func(string, oauth.Ask) (string, error){
		"v0": oauth.V0{Server: s}.Authorize,
		"v1": v1.Authorize,
		"v2": oauth.V2{V1: v1}.Authorize,
	}
}

func askWith(challenge, method string) oauth.Ask {
	return oauth.Ask{
		Client: "print-app", Redirect: "https://print.example",
		Resource: photos, Scope: "openid photos:read",
		State: "s", Challenge: challenge, Method: method,
	}
}

func codeIn(t *testing.T, address string) string {
	t.Helper()
	code := must(url.Parse(address)).Query().Get("code")
	if code == "" {
		t.Fatalf("no code in %q", address)
	}
	return code
}

func must[T any](v T, err error) T {
	if err != nil {
		panic(err)
	}
	return v
}

func wantError(t *testing.T, got, want error) {
	t.Helper()
	if !errors.Is(got, want) {
		t.Fatalf("got error %v, want %v", got, want)
	}
}

func b64(text string) string { return base64.RawURLEncoding.EncodeToString([]byte(text)) }

func unb64(text string) string { return string(must(base64.RawURLEncoding.DecodeString(text))) }
