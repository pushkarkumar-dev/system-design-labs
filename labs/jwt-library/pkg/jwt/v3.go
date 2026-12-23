package jwt

import (
	"crypto/rsa"
	"sync"
	"time"
)

// KeySetVerifier is v3: the login server publishes a list of keys, and every token names its
// key (kid). Old and new tokens work side by side, so a key can change while people are logged in.
//
// The token chooses a key here, but only one from the list of our own login server.
//
// A token cannot be called back: it works until it ends. That is why tokens are kept short.
type KeySetVerifier struct {
	fetch    func() (JWKS, error) // asks the login server for its list
	audience string

	MaxAge  time.Duration // a list that is older gets fetched again
	MinWait time.Duration // the shortest time between two questions
	Now     func() time.Time

	mu      sync.Mutex
	keys    map[string]*rsa.PublicKey
	fetched time.Time // when the list came
	asked   time.Time // when we asked last, with or without an answer
}

func NewKeySetVerifier(fetch func() (JWKS, error), audience string) *KeySetVerifier {
	return &KeySetVerifier{
		fetch:    fetch,
		audience: audience,
		MaxAge:   10 * time.Minute,
		MinWait:  10 * time.Second,
		Now:      time.Now,
	}
}

// Verify finds the key by its name. Then it is v2.
func (v *KeySetVerifier) Verify(token string) (Claims, error) {
	t, err := open(token)
	if err != nil {
		return nil, err
	}
	key := v.find(t.header.Kid)
	if key == nil {
		return nil, ErrUnknownKey
	}
	v2 := RS256Verifier{key, v.audience, v.Now}
	return v2.Verify(token)
}

// find looks on our copy of the list. An unknown name can be a new key: then we ask again.
func (v *KeySetVerifier) find(kid string) *rsa.PublicKey {
	v.mu.Lock()
	defer v.mu.Unlock()
	now := v.Now()
	old := now.Sub(v.fetched) >= v.MaxAge
	if old || v.keys[kid] == nil {
		v.refresh(now)
	}
	return v.keys[kid]
}

// refresh asks the login server for its list.
func (v *KeySetVerifier) refresh(now time.Time) {
	// Names are free: a thief can invent a new one for every token.
	// Without this line we would ask every time.
	if now.Sub(v.asked) < v.MinWait {
		return
	}
	v.asked = now
	list, err := v.fetch()
	if err != nil {
		return // no answer: go on with the keys we have
	}
	v.keys = list.byName()
	v.fetched = now
}
