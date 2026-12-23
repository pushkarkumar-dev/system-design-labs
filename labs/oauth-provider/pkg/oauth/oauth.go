// Package oauth is a small login server, with an app and an API around it.
//
// Alice wants a print app to print her photos. She doesn't give it her password. The login
// server gives it a token: a key that opens one door, for one hour.
//
// Four parties take part: Alice's browser, the print app, the login server and the photo API.
// Everything that passes the browser can be copied. The versions differ in what passes there,
// and in how closely the others look:
//
//	v0  the token itself passes the browser
//	v1  only a code passes, and the app swaps it for the token on its own line
//	v2  the code works only for the app that started the login (PKCE)
//	v3  the photo API also reads for whom a token was made, and what it allows
//
// oidc.go adds a second question: who is logged in?
package oauth

import (
	"cmp"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"
)

const (
	codeLife  = 10 * time.Minute // RFC 6749 recommends ten minutes at most
	tokenLife = time.Hour
)

var (
	ErrClient    = errors.New("unknown app")
	ErrRedirect  = errors.New("the app has not registered this return address")
	ErrResource  = errors.New("unknown API")
	ErrScope     = errors.New("the app may not ask for this")
	ErrChallenge = errors.New("a login needs a code_challenge with the method S256")

	ErrCode     = errors.New("the code is unknown, too old or made for another app")
	ErrCodeUsed = errors.New("the code was used before")
	ErrSecret   = errors.New("wrong client_secret")
	ErrVerifier = errors.New("the code_verifier does not fit the code_challenge")

	ErrToken      = errors.New("this token is not from our login server")
	ErrExpired    = errors.New("the token has ended")
	ErrAudience   = errors.New("the token was made for somebody else")
	ErrNotAllowed = errors.New("the token does not allow this")
	ErrCancelled  = errors.New("the token was cancelled")

	ErrState = errors.New("this is not the answer to a login of this app")
	ErrNonce = errors.New("the ID token belongs to another login")
)

// Client is an app that the login server knows.
type Client struct {
	ID        string
	Secret    string   // empty for an app on a phone or in a browser: it can't keep one
	Redirects []string // the only addresses that the browser may take an answer to
	Scopes    []string // what the app may ask for
}

type User struct {
	ID    string
	Name  string
	Email string
}

// Ask is what the app writes into the address of the login page. It passes the browser.
type Ask struct {
	Client    string
	Redirect  string // where the browser takes the answer
	Resource  string // the API that the token is for, empty for the login server itself
	Scope     string // what the token shall allow: words with spaces between them
	State     string // comes back unchanged, so the app knows its own login again
	Nonce     string // the same for the ID token
	Challenge string // v2: the hash of a secret that only the app knows
	Method    string // v2: how the hash was made
}

// Swap is what the app sends to get its token. It goes straight to the login server.
type Swap struct {
	Code     string
	Client   string
	Secret   string
	Redirect string
	Verifier string // v2: the secret behind the challenge
}

type Tokens struct {
	Access  string `json:"access_token"`
	Type    string `json:"token_type"`
	Expires int    `json:"expires_in"` // seconds
	Scope   string `json:"scope,omitempty"`
	ID      string `json:"id_token,omitempty"`
}

// Server is the login server. Add the apps, APIs and users before the first login.
type Server struct {
	Issuer string // its own address, written into every token
	Now    func() time.Time

	key     *rsa.PrivateKey
	clients map[string]Client
	apis    map[string][]string // the scopes that each API knows
	users   map[string]User

	mu        sync.Mutex
	codes     map[string]*grant
	tidied    time.Time       // when the old codes were last thrown away
	cancelled map[string]bool // tokens that the login server itself no longer takes
}

func NewServer(issuer string, key *rsa.PrivateKey) *Server {
	return &Server{
		Issuer:    issuer,
		Now:       time.Now,
		key:       key,
		clients:   map[string]Client{},
		apis:      map[string][]string{},
		users:     map[string]User{},
		codes:     map[string]*grant{},
		cancelled: map[string]bool{},
	}
}

func (s *Server) AddClient(c Client)                   { s.clients[c.ID] = c }
func (s *Server) AddUser(u User)                       { s.users[u.ID] = u }
func (s *Server) AddAPI(name string, scopes ...string) { s.apis[name] = scopes }

// check refuses a request before anything is sent back. After ErrClient and ErrRedirect the
// browser must not be sent anywhere: the address may belong to a thief.
func (s *Server) check(ask Ask) error {
	client, known := s.clients[ask.Client]
	if !known {
		return ErrClient
	}
	if !client.returnsTo(ask.Redirect) {
		return ErrRedirect
	}
	scopes, known := s.apis[ask.Resource]
	if !known && ask.Resource != "" {
		return ErrResource
	}
	scopes = slices.Concat(aboutTheUser, scopes)
	for _, scope := range strings.Fields(ask.Scope) {
		exists := slices.Contains(scopes, scope)
		if !exists || !slices.Contains(client.Scopes, scope) {
			return ErrScope
		}
	}
	return nil
}

// returnsTo compares the whole address, never only its beginning.
func (c Client) returnsTo(address string) bool {
	for _, known := range c.Redirects {
		if address == known {
			return true
		}
	}
	return false
}

// accessToken is a key to one API, for one user, one app and one hour.
func (s *Server) accessToken(id, user string, ask Ask) string {
	return s.sign(Claims{
		ID:       id,
		Subject:  user,
		Client:   ask.Client,
		Audience: cmp.Or(ask.Resource, s.Issuer),
		Scope:    ask.Scope,
	})
}

// back is the address that the browser goes to with the answer.
func (a Ask) back(mark, name, value string) string {
	if mark == "?" && strings.Contains(a.Redirect, "?") {
		mark = "&"
	}
	values := url.Values{name: {value}}
	if a.State != "" {
		values.Set("state", a.State)
	}
	return a.Redirect + mark + values.Encode()
}

// random makes up a secret that nobody can guess: 32 random bytes, 43 characters.
func random() string {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		panic(err) // without good random numbers every secret here can be guessed
	}
	return b64(b)
}

// hash works in one direction only: nobody gets from the hash back to the secret.
func hash(secret string) string {
	sum := sha256.Sum256([]byte(secret))
	return b64(sum[:])
}

// same compares two secrets. It takes equally long for every wrong one, so that the time tells
// nothing about how much of it was right.
func same(a, b string) bool {
	return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}
