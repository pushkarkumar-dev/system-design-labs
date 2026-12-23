// How long do the login server and the photo API work for one login?
//
//	go test -run '^$' -bench . -benchmem ./...
package bench_test

import (
	"crypto/rand"
	"crypto/rsa"
	"testing"

	"dev.pushkar/oauth-provider/pkg/oauth"
)

const photos = "https://photos.example"

func setup(b *testing.B) (oauth.V2, *oauth.App, oauth.API) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		b.Fatal(err)
	}
	s := oauth.NewServer("https://login.example", key)
	s.AddAPI(photos, "photos:read")
	s.AddUser(oauth.User{ID: "alice"})
	s.AddClient(oauth.Client{
		ID: "print-app", Redirects: []string{"https://print.example"}, Scopes: []string{"photos:read"},
	})
	return oauth.V2{V1: oauth.V1{Server: s}},
		&oauth.App{ID: "print-app", Redirect: "https://print.example"},
		oauth.API{Name: photos, Key: s.PublicKey(), Now: s.Now}
}

func logIn(b *testing.B, server oauth.V2, app *oauth.App) string {
	address, err := server.Authorize("alice", app.Start(photos, "photos:read"))
	if err != nil {
		b.Fatal(err)
	}
	swap, err := app.Back(address)
	if err != nil {
		b.Fatal(err)
	}
	tokens, err := server.Exchange(swap)
	if err != nil {
		b.Fatal(err)
	}
	return tokens.Access
}

// BenchmarkLogin is one whole login: ask, code, swap, one RSA signature.
func BenchmarkLogin(b *testing.B) {
	server, app, _ := setup(b)
	b.ResetTimer()
	for range b.N {
		logIn(b, server, app)
	}
}

// BenchmarkAllow is what the photo API does for every request: one RSA check.
func BenchmarkAllow(b *testing.B) {
	server, app, api := setup(b)
	token := logIn(b, server, app)
	b.ResetTimer()
	for range b.N {
		if _, err := api.Allow(token, "photos:read"); err != nil {
			b.Fatal(err)
		}
	}
}
