package jwt_test

import (
	"crypto"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"dev.pushkar/jwt-library/pkg/jwt"
)

// noon is when every test starts. Only the tests move the clock.
var noon = time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)

type clock struct{ now time.Time }

func (c *clock) Now() time.Time        { return c.now }
func (c *clock) wait(d time.Duration)  { c.now = c.now.Add(d) }
func at(t time.Time) func() time.Time  { return func() time.Time { return t } }
func in(d time.Duration) (exp float64) { return float64(noon.Add(d).Unix()) }
func must[T any](v T, err error) T {
	if err != nil {
		panic(err)
	}
	return v
}

var (
	secret = []byte("a secret for tests, 32 bytes or more")
	keyA   = sync.OnceValue(func() *rsa.PrivateKey { return must(jwt.GenerateRSAKeyPair()) })
	keyB   = sync.OnceValue(func() *rsa.PrivateKey { return must(jwt.GenerateRSAKeyPair()) })
)

const shop = "shop-api"

// ana is a customer of the shop, logged in for one hour.
func ana() jwt.Claims {
	return jwt.Claims{"sub": "ana", "role": "user", "aud": shop, "exp": in(time.Hour)}
}

func hs256(secret []byte) *jwt.HS256 {
	s := must(jwt.NewHS256(secret))
	s.Now = at(noon)
	return s
}

func rs256(key *rsa.PublicKey) *jwt.RS256Verifier {
	v := jwt.NewRS256Verifier(key, shop)
	v.Now = at(noon)
	return v
}

func wantError(t *testing.T, err, want error) {
	t.Helper()
	if !errors.Is(err, want) {
		t.Errorf("got %v, want %v", err, want)
	}
}

// ── v0: one secret ──

func TestRoundTripHS256(t *testing.T) {
	s := hs256(secret)
	token := must(s.Sign(ana()))
	if n := len(strings.Split(token, ".")); n != 3 {
		t.Fatalf("a token has 3 parts, this one has %d: %s", n, token)
	}
	got, err := s.Verify(token)
	if err != nil || got["sub"] != "ana" || got["role"] != "user" {
		t.Fatalf("got %v, %v", got, err)
	}
}

func TestHS256WrongSecret(t *testing.T) {
	token := must(hs256(secret).Sign(ana()))
	_, err := hs256([]byte("another secret, also 32 bytes or more")).Verify(token)
	wantError(t, err, jwt.ErrSignature)
}

func TestHS256SecretTooShort(t *testing.T) {
	if _, err := jwt.NewHS256([]byte("short")); err == nil {
		t.Fatal("a short secret was accepted")
	}
}

func TestExpiredToken(t *testing.T) {
	s := hs256(secret)
	token := must(s.Sign(ana()))

	s.Now = at(noon.Add(time.Hour - time.Second))
	if _, err := s.Verify(token); err != nil {
		t.Errorf("one second before the end: %v", err)
	}
	// RFC 7519, 4.1.4: "on or after" this time it is over.
	s.Now = at(noon.Add(time.Hour))
	_, err := s.Verify(token)
	wantError(t, err, jwt.ErrExpired)
}

func TestTokenWithoutAnEnd(t *testing.T) {
	s := hs256(secret)
	for _, end := range []any{nil, "soon"} {
		token := must(s.Sign(jwt.Claims{"sub": "ana", "exp": end}))
		_, err := s.Verify(token)
		wantError(t, err, jwt.ErrNoEnd)
	}
}

func TestModifiedPayload(t *testing.T) {
	s := hs256(secret)
	token := must(jwt.Reword(must(s.Sign(ana())), jwt.Claims{"role": "admin"}))
	_, err := s.Verify(token)
	wantError(t, err, jwt.ErrSignature)
}

func TestMalformedToken(t *testing.T) {
	good := must(hs256(secret).Sign(ana()))
	for _, bad := range []string{"", "x", "only.two", "a.b.c.d", "..", "%.%.%", good + "\n", good + "="} {
		_, err := hs256(secret).Verify(bad)
		wantError(t, err, jwt.ErrMalformed)
	}
}

// One other letter, anywhere in the token, and it is refused. The last letter of a signature is
// the hard one: some of its bits are not used, and a loose decoder does not look at them.
func TestEveryLetterCounts(t *testing.T) {
	const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
	for name, c := range map[string]struct {
		token  string
		verify func(string) (jwt.Claims, error)
	}{
		"HS256": {must(hs256(secret).Sign(ana())), hs256(secret).Verify},
		"RS256": {must(jwt.NewRS256Signer(keyA(), "a").Sign(ana())), rs256(&keyA().PublicKey).Verify},
	} {
		if _, err := c.verify(c.token); err != nil {
			t.Fatalf("%s: the honest token is refused: %v", name, err)
		}
		last := len(c.token) - 1
		for i := range c.token {
			for _, letter := range letters {
				if byte(letter) == c.token[i] || c.token[i] == '.' {
					continue
				}
				changed := c.token[:i] + string(letter) + c.token[i+1:]
				if _, err := c.verify(changed); err == nil {
					t.Errorf("%s: letter %d of %d changed to %c, and it is still accepted", name, i, last, letter)
				}
				if i < last {
					break // one try for each letter, all 63 for the last one
				}
			}
		}
	}
}

// ── v1: a key pair, and a check that believes the token ──

func TestRoundTripRS256(t *testing.T) {
	token := must(jwt.NewRS256Signer(keyA(), "a").Sign(ana()))
	naive := jwt.NewNaiveVerifier(must(jwt.PublicKeyPEM(&keyA().PublicKey)))
	naive.Now = at(noon)
	for name, verify := range map[string]func(string) (jwt.Claims, error){
		"v1": naive.Verify,
		"v2": rs256(&keyA().PublicKey).Verify,
	} {
		got, err := verify(token)
		if err != nil || got["sub"] != "ana" {
			t.Errorf("%s: got %v, %v", name, got, err)
		}
	}
}

func TestRS256WrongKey(t *testing.T) {
	token := must(jwt.NewRS256Signer(keyA(), "a").Sign(ana()))
	_, err := rs256(&keyB().PublicKey).Verify(token)
	wantError(t, err, jwt.ErrSignature)
}

// The attack of 2015. The key is the only thing the thief needs, and it is public.
func TestAlgorithmConfusionAttack(t *testing.T) {
	public := must(jwt.PublicKeyPEM(&keyA().PublicKey))
	honest := must(jwt.NewRS256Signer(keyA(), "a").Sign(ana()))
	forged := must(jwt.ForgeHS256(honest, jwt.Claims{"role": "admin"}, public))

	naive := jwt.NewNaiveVerifier(public)
	naive.Now = at(noon)
	got, err := naive.Verify(forged)
	if err != nil || got["role"] != "admin" {
		t.Errorf("v1 has to fall for it, that is what it is for: %v, %v", got, err)
	}
	_, err = rs256(&keyA().PublicKey).Verify(forged)
	wantError(t, err, jwt.ErrAlgorithm)
}

func TestUnsignedToken(t *testing.T) {
	honest := must(jwt.NewRS256Signer(keyA(), "a").Sign(ana()))
	forged := must(jwt.ForgeNone(honest, jwt.Claims{"role": "admin"}))

	naive := jwt.NewNaiveVerifier(must(jwt.PublicKeyPEM(&keyA().PublicKey)))
	naive.Now = at(noon)
	got, err := naive.Verify(forged)
	if err != nil || got["role"] != "admin" {
		t.Errorf("v1 has to fall for it: %v, %v", got, err)
	}
	_, err = rs256(&keyA().PublicKey).Verify(forged)
	wantError(t, err, jwt.ErrAlgorithm)
}

// ── v2: the server decides ──

func TestAlgorithmConfusionLegitimateToken(t *testing.T) {
	token := must(jwt.NewRS256Signer(keyA(), "a").Sign(ana()))
	if _, err := rs256(&keyA().PublicKey).Verify(token); err != nil {
		t.Fatalf("an honest token is refused: %v", err)
	}
}

// RFC 8725, 3.1: the header has to name the algorithm that is really used, even when the
// signature fits.
func TestHeaderMustNameTheAlgorithm(t *testing.T) {
	b64 := base64.RawURLEncoding
	claims := strings.Split(must(jwt.NewRS256Signer(keyA(), "a").Sign(ana())), ".")[1]
	text := b64.EncodeToString([]byte(`{"alg":"RS512"}`)) + "." + claims
	sum := sha256.Sum256([]byte(text))
	sig := must(rsa.SignPKCS1v15(nil, keyA(), crypto.SHA256, sum[:]))
	_, err := rs256(&keyA().PublicKey).Verify(text + "." + b64.EncodeToString(sig))
	wantError(t, err, jwt.ErrAlgorithm)
}

func TestTokenForAnotherService(t *testing.T) {
	signer := jwt.NewRS256Signer(keyA(), "a")
	for _, c := range []struct {
		aud  any
		want error
	}{
		{shop, nil},
		{[]string{"print-api", shop}, nil},
		{"print-api", jwt.ErrAudience},
		{[]string{"print-api"}, jwt.ErrAudience},
		{shop + "-test", jwt.ErrAudience},
		{7, jwt.ErrAudience},
		{nil, jwt.ErrAudience},
	} {
		claims := ana()
		claims["aud"] = c.aud
		_, err := rs256(&keyA().PublicKey).Verify(must(signer.Sign(claims)))
		if !errors.Is(err, c.want) {
			t.Errorf("aud %v: got %v, want %v", c.aud, err, c.want)
		}
	}
}
