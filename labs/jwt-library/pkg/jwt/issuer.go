package jwt

import (
	"cmp"
	"crypto/rsa"
	"errors"
	"slices"
	"sync"
)

// Issuer is the login server of v3: it signs with one key and publishes a list of public keys.
//
// To change the key without throwing anybody out, there are four steps, in this order:
//
//  1. Publish the new key, some time before you use it. A shop that asked a moment ago does not
//     ask again for MinWait, and until then it refuses the new tokens.
//  2. SignWith the new key.
//  3. Wait until the last token of the old key has ended.
//  4. Withdraw the old key.
//
// If the old key was stolen, leave out step 3. The thief signs with it as long as it is on the
// list, so it goes at once, and everybody has to log in again.
//
// The code does not stop you from taking the steps in another order. On a real server the list
// is a file and the key is a setting, and nothing connects the two.
type Issuer struct {
	mu     sync.Mutex
	list   map[string]*rsa.PublicKey
	signer *RS256Signer
}

func NewIssuer() *Issuer {
	return &Issuer{list: map[string]*rsa.PublicKey{}}
}

// Publish puts a public key on the list.
func (i *Issuer) Publish(kid string, key *rsa.PublicKey) {
	i.mu.Lock()
	defer i.mu.Unlock()
	i.list[kid] = key
}

// Withdraw takes a key off the list.
func (i *Issuer) Withdraw(kid string) {
	i.mu.Lock()
	defer i.mu.Unlock()
	delete(i.list, kid)
}

// SignWith: from now on, new tokens are signed with this key and carry its name.
func (i *Issuer) SignWith(kid string, key *rsa.PrivateKey) {
	i.mu.Lock()
	defer i.mu.Unlock()
	i.signer = NewRS256Signer(key, kid)
}

// Sign makes a token with the key that is in use.
func (i *Issuer) Sign(claims Claims) (string, error) {
	i.mu.Lock()
	signer := i.signer
	i.mu.Unlock()
	if signer == nil {
		return "", errors.New("jwt: no key to sign with")
	}
	return signer.Sign(claims)
}

// List is what the login server publishes.
func (i *Issuer) List() JWKS {
	i.mu.Lock()
	defer i.mu.Unlock()
	list := JWKS{Keys: []JWK{}}
	for kid, key := range i.list {
		list.Keys = append(list.Keys, PublicKeyToJWK(key, kid))
	}
	slices.SortFunc(list.Keys, func(a, b JWK) int { return cmp.Compare(a.Kid, b.Kid) })
	return list
}
