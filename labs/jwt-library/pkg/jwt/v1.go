package jwt

import (
	"crypto"
	"crypto/rsa"
	"crypto/sha256"
	"time"
)

// RS256Signer signs with a private key. Only the login server has it.
type RS256Signer struct {
	key *rsa.PrivateKey
	kid string // the name of the key, for v3
}

func NewRS256Signer(key *rsa.PrivateKey, kid string) *RS256Signer {
	return &RS256Signer{key: key, kid: kid}
}

// Sign makes a token: header.claims.signature. RSA signs the hash of the text, not the text.
func (s *RS256Signer) Sign(claims Claims) (string, error) {
	text, err := write(Header{Alg: "RS256", Kid: s.kid}, claims)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256([]byte(text))
	sig, err := rsa.SignPKCS1v15(nil, s.key, crypto.SHA256, sum[:])
	if err != nil {
		return "", err
	}
	return text + "." + b64.EncodeToString(sig), nil
}

// NaiveVerifier is v1: verify(token, key), one key for every algorithm. Several libraries
// worked like this until 2015:
// https://auth0.com/blog/critical-vulnerabilities-in-json-web-token-libraries/
//
// The services hold the public key only, so they cannot make tokens any more. But the token
// says how it wants to be checked, and the thief writes the token: "none", or HS256 with the
// public key as the secret. This version is here to be broken. Don't copy it.
type NaiveVerifier struct {
	key []byte // a secret, or the text (PEM) of a public key
	Now func() time.Time
}

func NewNaiveVerifier(key []byte) *NaiveVerifier {
	return &NaiveVerifier{key: key, Now: time.Now}
}

// Verify does what the header asks for.
func (v *NaiveVerifier) Verify(token string) (Claims, error) {
	t, err := open(token)
	if err != nil {
		return nil, err
	}
	fits := false
	switch t.header.Alg {
	case "RS256":
		fits = rsaFits(ReadPEM(v.key), t)
	case "HS256":
		fits = hmacFits(v.key, t)
	case "none":
		fits = len(t.sig) == 0
	}
	if !fits {
		return nil, ErrSignature
	}
	return inTime(t.claims, v.Now())
}
