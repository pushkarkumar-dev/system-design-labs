package oauth

import (
	"crypto"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"math/big"
	"slices"
	"strings"
	"time"
)

// Claims is what a token says. Whoever holds the token can read it, but nobody can change it:
// the signature would not fit any more. The JWT lab shows how that works.
type Claims struct {
	ID       string `json:"jti"`
	Issuer   string `json:"iss"` // who made the token
	Audience string `json:"aud"` // for whom
	Subject  string `json:"sub"` // about which user
	Client   string `json:"client_id,omitempty"`
	Scope    string `json:"scope,omitempty"`
	IssuedAt int64  `json:"iat"`
	Expires  int64  `json:"exp"`
	Nonce    string `json:"nonce,omitempty"`
	Email    string `json:"email,omitempty"`
	Name     string `json:"name,omitempty"`
}

// Allows says whether the token has this permission.
func (c Claims) Allows(scope string) bool {
	return hasWord(c.Scope, scope)
}

func hasWord(text, word string) bool {
	return slices.Contains(strings.Fields(text), word)
}

type header struct {
	Alg string `json:"alg"`
	Kid string `json:"kid"`
	Typ string `json:"typ"`
}

// sign makes a token that ends in an hour. Only the login server has the key for it.
func (s *Server) sign(c Claims) string {
	now := s.Now()
	c.Issuer = s.Issuer
	c.IssuedAt = now.Unix()
	c.Expires = now.Add(tokenLife).Unix()

	head := header{Alg: "RS256", Kid: nameOf(&s.key.PublicKey), Typ: "JWT"}
	text := b64(toJSON(head)) + "." + b64(toJSON(c))
	sum := sha256.Sum256([]byte(text))
	signature, err := rsa.SignPKCS1v15(nil, s.key, crypto.SHA256, sum[:])
	if err != nil {
		panic(err) // only a broken key can do this
	}
	return text + "." + b64(signature)
}

// open checks two things: the login server made this token, and it has not ended.
func open(token string, key *rsa.PublicKey, now time.Time) (Claims, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return Claims{}, ErrToken
	}
	var head header
	if fromJSON(parts[0], &head) != nil || head.Alg != "RS256" {
		return Claims{}, ErrToken
	}
	signature, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil {
		return Claims{}, ErrToken
	}
	sum := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	if rsa.VerifyPKCS1v15(key, crypto.SHA256, sum[:], signature) != nil {
		return Claims{}, ErrToken
	}
	var claims Claims
	if fromJSON(parts[1], &claims) != nil {
		return Claims{}, ErrToken
	}
	if now.Unix() >= claims.Expires {
		return Claims{}, ErrExpired
	}
	return claims, nil
}

// JWK is one public key, written the way that every OAuth library can read (RFC 7517).
type JWK struct {
	Kty string `json:"kty"`
	Use string `json:"use"`
	Alg string `json:"alg"`
	Kid string `json:"kid"`
	N   string `json:"n"`
	E   string `json:"e"`
}

type JWKS struct {
	Keys []JWK `json:"keys"`
}

// Keys is the list that an API fetches. With it, anybody can check a signature without asking
// the login server about each token.
func (s *Server) Keys() JWKS {
	key := s.PublicKey()
	return JWKS{Keys: []JWK{{
		Kty: "RSA",
		Use: "sig",
		Alg: "RS256",
		Kid: nameOf(key),
		N:   b64(key.N.Bytes()),
		E:   b64(big.NewInt(int64(key.E)).Bytes()),
	}}}
}

func (s *Server) PublicKey() *rsa.PublicKey { return &s.key.PublicKey }

// nameOf takes the name of a key from the key itself: a new key always has a new name.
func nameOf(key *rsa.PublicKey) string { return hash(string(key.N.Bytes()))[:12] }

func b64(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

func toJSON(v any) []byte {
	text, err := json.Marshal(v)
	if err != nil {
		panic(err) // our own types always fit
	}
	return text
}

func fromJSON(part string, v any) error {
	text, err := base64.RawURLEncoding.DecodeString(part)
	if err != nil {
		return err
	}
	return json.Unmarshal(text, v)
}
