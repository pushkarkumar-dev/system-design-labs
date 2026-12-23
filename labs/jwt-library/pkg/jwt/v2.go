package jwt

import (
	"crypto/rsa"
	"time"
)

// RS256Verifier is v2: the server was told which algorithm, which key and which audience it
// accepts. The token does not choose, it has to fit.
//
// There is one key. On the day it changes, everybody who is logged in is thrown out.
type RS256Verifier struct {
	key      *rsa.PublicKey
	audience string
	Now      func() time.Time
}

func NewRS256Verifier(key *rsa.PublicKey, audience string) *RS256Verifier {
	return &RS256Verifier{key: key, audience: audience, Now: time.Now}
}

// Verify checks the token against what the server expects.
func (v *RS256Verifier) Verify(token string) (Claims, error) {
	t, err := open(token)
	if err != nil {
		return nil, err
	}
	if t.header.Alg != "RS256" {
		return nil, ErrAlgorithm
	}
	if !rsaFits(v.key, t) {
		return nil, ErrSignature
	}
	if !t.claims.isFor(v.audience) {
		return nil, ErrAudience
	}
	return inTime(t.claims, v.Now())
}
