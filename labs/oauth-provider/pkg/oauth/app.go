package oauth

import (
	"crypto/rsa"
	"net/url"
	"time"
)

// App is the print app. For every login it makes up new secrets and keeps them to itself.
type App struct {
	ID       string
	Secret   string
	Redirect string

	state    string // to know its own login again
	verifier string // to prove that it started the login
	nonce    string // to know that the ID token belongs to this login
}

// Start makes the request that the app opens in the browser.
func (a *App) Start(resource, scope string) Ask {
	a.state = random()
	a.verifier = random()
	a.nonce = random()
	return Ask{
		Client:    a.ID,
		Redirect:  a.Redirect,
		Resource:  resource,
		Scope:     scope,
		State:     a.state,
		Nonce:     a.nonce,
		Challenge: hash(a.verifier),
		Method:    "S256",
	}
}

// Back takes the address that the browser came back with. The state has to be the one from
// Start: otherwise a thief could slip their own code into Alice's browser, and she would work in
// the thief's account without knowing it.
func (a *App) Back(address string) (Swap, error) {
	u, err := url.Parse(address)
	if err != nil {
		return Swap{}, err
	}
	answer := u.Query()
	if a.state == "" || !same(answer.Get("state"), a.state) {
		return Swap{}, ErrState
	}
	a.state = "" // one answer for each login
	return Swap{
		Code:     answer.Get("code"),
		Client:   a.ID,
		Secret:   a.Secret,
		Redirect: a.Redirect,
		Verifier: a.verifier,
	}, nil
}

// WhoIsIt reads the ID token: made for this app, and for the login that it started.
func (a *App) WhoIsIt(idToken string, key *rsa.PublicKey, now time.Time) (Claims, error) {
	claims, err := open(idToken, key, now)
	if err != nil {
		return Claims{}, err
	}
	if claims.Audience != a.ID {
		return Claims{}, ErrAudience
	}
	if a.nonce == "" || claims.Nonce != a.nonce {
		return Claims{}, ErrNonce
	}
	return claims, nil
}
