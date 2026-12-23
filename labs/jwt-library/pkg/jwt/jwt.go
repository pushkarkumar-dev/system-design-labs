// Package jwt is a small JSON Web Token library in four versions. Each one runs:
//
//   - v0 (v0.go): HS256, one secret. Whoever can check a token can also make one.
//   - v1 (v1.go): RS256, a key pair. But the check does what the token tells it to do.
//   - v2 (v2.go): the server decides which algorithm and which audience it accepts.
//   - v3 (v3.go): keys have names, so they can be changed while people are logged in.
//
// All of them have the same Verify: a token goes in, its claims come out, or an error.
//
// A token is signed, not encrypted: everybody who holds it can read it.
package jwt

import (
	"crypto"
	"crypto/hmac"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"time"
)

// What can be wrong with a token.
var (
	ErrMalformed  = errors.New("jwt: this is not a token")
	ErrAlgorithm  = errors.New("jwt: not the algorithm this server uses")
	ErrUnknownKey = errors.New("jwt: no key with this name on the list")
	ErrSignature  = errors.New("jwt: the signature does not fit")
	ErrAudience   = errors.New("jwt: the token is not for this service")
	ErrNoEnd      = errors.New("jwt: the token has no end (exp)")
	ErrExpired    = errors.New("jwt: the token has expired")
)

// Claims is the content of a token: about whom it is (sub), for which service (aud), until when (exp).
type Claims map[string]any

// Verifier is what the four versions have in common.
type Verifier interface {
	Verify(token string) (Claims, error)
}

// Header says how the token was signed. Whoever sends the token has written it.
type Header struct {
	Alg string `json:"alg"`
	Typ string `json:"typ,omitempty"`
	Kid string `json:"kid,omitempty"` // the name of the key
}

// opened is a token that was taken apart. Nothing in it is checked yet.
type opened struct {
	header Header
	claims Claims
	text   string // "header.claims" as it came: this is what was signed
	sig    []byte
}

// b64 is the alphabet of a token. Strict: without it, the last letter of a signature
// has bits that nobody looks at, and several letters would mean the same.
var b64 = base64.RawURLEncoding.Strict()

// open takes a token apart.
func open(token string) (opened, error) {
	part := strings.Split(token, ".")
	if len(part) != 3 || strings.ContainsAny(token, "\r\n") {
		return opened{}, ErrMalformed
	}
	t := opened{text: part[0] + "." + part[1]}
	header, err1 := b64.DecodeString(part[0])
	claims, err2 := b64.DecodeString(part[1])
	sig, err3 := b64.DecodeString(part[2])
	if errors.Join(err1, err2, err3) != nil {
		return opened{}, ErrMalformed
	}
	t.sig = sig
	if json.Unmarshal(header, &t.header) != nil || json.Unmarshal(claims, &t.claims) != nil {
		return opened{}, ErrMalformed
	}
	return t, nil
}

// write puts header and claims into one line: this is what gets signed.
func write(h Header, c Claims) (string, error) {
	h.Typ = "JWT"
	header, err := json.Marshal(h)
	if err != nil {
		return "", err
	}
	claims, err := json.Marshal(c)
	if err != nil {
		return "", err
	}
	return b64.EncodeToString(header) + "." + b64.EncodeToString(claims), nil
}

func hmacOf(secret []byte, text string) []byte {
	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte(text))
	return mac.Sum(nil)
}

// hmacFits: was the token signed with this secret? hmac.Equal always looks at every byte,
// so the time it takes does not tell a thief how many were right.
func hmacFits(secret []byte, t opened) bool {
	return hmac.Equal(hmacOf(secret, t.text), t.sig)
}

// rsaFits: was the token signed with the private half of this key?
func rsaFits(key *rsa.PublicKey, t opened) bool {
	if key == nil {
		return false
	}
	sum := sha256.Sum256([]byte(t.text))
	return rsa.VerifyPKCS1v15(key, crypto.SHA256, sum[:], t.sig) == nil
}

// isFor: is the token meant for this service? "aud" is one name or a list of names.
func (c Claims) isFor(service string) bool {
	switch aud := c["aud"].(type) {
	case string:
		return aud == service
	case []any:
		return slices.Contains(aud, any(service))
	}
	return false
}

// inTime gives the claims back while the token is valid. At the second of "exp" it is over.
// A token without an end would work for ever, so it does not count.
func inTime(c Claims, now time.Time) (Claims, error) {
	end, ok := c["exp"].(float64)
	if !ok {
		return nil, ErrNoEnd
	}
	if float64(now.Unix()) >= end {
		return nil, ErrExpired
	}
	return c, nil
}
