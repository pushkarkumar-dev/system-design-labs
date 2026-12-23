package oauth

import (
	"crypto/rsa"
	"net/url"
	"strings"
	"time"
)

// V0 sends the token itself through the browser. For years this was the way for apps in a
// browser or on a phone ("implicit flow").
//
// Its problem: what passes the browser can be copied, from the address bar, from the history,
// or by another app on the phone. Whoever has the token is let in until it ends.
type V0 struct{ *Server }

// Authorize runs when Alice has logged in. It returns the address that her browser opens next.
func (v V0) Authorize(user string, ask Ask) (string, error) {
	if err := v.check(ask); err != nil {
		return "", err
	}
	token := v.accessToken(random(), user, ask)
	return ask.back("#", "access_token", token), nil
}

// TokenIn reads the token out of such an address. The app does it, and the thief does the same.
func TokenIn(address string) string {
	_, answer, _ := strings.Cut(address, "#")
	values, _ := url.ParseQuery(answer)
	return values.Get("access_token")
}

// API is a service that wants to see a token, like the photo API. It never asks the login
// server about a token: the signature is enough.
type API struct {
	Name string // its own address
	Key  *rsa.PublicKey
	Now  func() time.Time
}

// Open is all that the API checks up to v2: our login server made it, and it has not ended.
func (a API) Open(token string) (Claims, error) {
	return open(token, a.Key, a.Now())
}
