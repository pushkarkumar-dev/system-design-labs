package jwt

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"time"
)

// GenerateRSAKeyPair makes a key of 2048 bits, the smallest size that RS256 allows (RFC 7518, 3.3).
func GenerateRSAKeyPair() (*rsa.PrivateKey, error) {
	return rsa.GenerateKey(rand.Reader, 2048)
}

// PublicKeyPEM writes a public key as text: -----BEGIN PUBLIC KEY-----
func PublicKeyPEM(key *rsa.PublicKey) ([]byte, error) {
	der, err := x509.MarshalPKIXPublicKey(key)
	if err != nil {
		return nil, err
	}
	return pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der}), nil
}

// ReadPEM reads such a text. It gives nil if there is no RSA key in it.
func ReadPEM(text []byte) *rsa.PublicKey {
	block, _ := pem.Decode(text)
	if block == nil {
		return nil
	}
	key, _ := x509.ParsePKIXPublicKey(block.Bytes)
	public, _ := key.(*rsa.PublicKey)
	return public
}

// JWK is a public key as JSON (RFC 7517). For RSA that is the modulus n and the exponent e.
type JWK struct {
	Kty string `json:"kty"`
	Use string `json:"use,omitempty"`
	Kid string `json:"kid"`
	Alg string `json:"alg,omitempty"`
	N   string `json:"n"`
	E   string `json:"e"`
}

// JWKS is the list that a login server publishes, mostly at /.well-known/jwks.json
type JWKS struct {
	Keys []JWK `json:"keys"`
}

// Numbers in a JWK are written like the parts of a token.
var number = base64.RawURLEncoding

func PublicKeyToJWK(key *rsa.PublicKey, kid string) JWK {
	return JWK{
		Kty: "RSA",
		Use: "sig",
		Kid: kid,
		Alg: "RS256",
		N:   number.EncodeToString(key.N.Bytes()),
		E:   number.EncodeToString(big.NewInt(int64(key.E)).Bytes()), // 65537 is "AQAB"
	}
}

func JWKToPublicKey(k JWK) (*rsa.PublicKey, error) {
	if k.Kty != "RSA" {
		return nil, fmt.Errorf("jwt: key %q is of type %q, not RSA", k.Kid, k.Kty)
	}
	n, err1 := number.DecodeString(k.N)
	e, err2 := number.DecodeString(k.E)
	if err := errors.Join(err1, err2); err != nil {
		return nil, fmt.Errorf("jwt: key %q: %w", k.Kid, err)
	}
	if len(n) == 0 || len(e) == 0 || len(e) > 4 {
		return nil, fmt.Errorf("jwt: key %q is not complete", k.Kid)
	}
	exponent := int(new(big.Int).SetBytes(e).Int64())
	return &rsa.PublicKey{N: new(big.Int).SetBytes(n), E: exponent}, nil
}

// byName leaves out keys of another kind: a list may hold some for other uses.
func (s JWKS) byName() map[string]*rsa.PublicKey {
	keys := map[string]*rsa.PublicKey{}
	for _, k := range s.Keys {
		if key, err := JWKToPublicKey(k); err == nil {
			keys[k.Kid] = key
		}
	}
	return keys
}

// FetchKeys asks a login server for its list over HTTP.
func FetchKeys(url string) func() (JWKS, error) {
	client := http.Client{Timeout: 3 * time.Second}
	return func() (JWKS, error) {
		var list JWKS
		answer, err := client.Get(url)
		if err != nil {
			return list, err
		}
		defer answer.Body.Close()
		if answer.StatusCode != http.StatusOK {
			return list, fmt.Errorf("jwt: %s answered %s", url, answer.Status)
		}
		err = json.NewDecoder(io.LimitReader(answer.Body, 1<<20)).Decode(&list)
		return list, err
	}
}
