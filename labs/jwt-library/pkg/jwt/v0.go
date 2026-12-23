package jwt

import (
	"errors"
	"time"
)

// HS256 is v0: one secret signs, and the same secret checks.
//
// Nobody can change a token without the secret. But every service that checks tokens has to
// hold it. Break into the smallest of them, and you can make an admin token for all the others.
type HS256 struct {
	secret []byte
	Now    func() time.Time // the clock; tests move it
}

func NewHS256(secret []byte) (*HS256, error) {
	if len(secret) < 32 {
		return nil, errors.New("jwt: the secret needs at least 32 bytes")
	}
	return &HS256{secret: secret, Now: time.Now}, nil
}

// Sign makes a token: header.claims.signature
func (s *HS256) Sign(claims Claims) (string, error) {
	text, err := write(Header{Alg: "HS256"}, claims)
	if err != nil {
		return "", err
	}
	sig := hmacOf(s.secret, text)
	return text + "." + b64.EncodeToString(sig), nil
}

// Verify signs the text once more and compares.
func (s *HS256) Verify(token string) (Claims, error) {
	t, err := open(token)
	if err != nil {
		return nil, err
	}
	if !hmacFits(s.secret, t) {
		return nil, ErrSignature
	}
	return inTime(t.claims, s.Now())
}
