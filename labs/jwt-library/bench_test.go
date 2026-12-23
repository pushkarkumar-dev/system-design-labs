// How long does it take to sign a token, and to check one?
//
//	go test -run '^$' -bench . -benchmem ./...
//
// Ed25519 is not part of the lab. It is here to compare: only the signature, without JSON.
package bench_test

import (
	"crypto/ed25519"
	"crypto/rand"
	"testing"
	"time"

	"dev.pushkar/jwt-library/pkg/jwt"
)

type tokens interface {
	Sign(jwt.Claims) (string, error)
}

func claims() jwt.Claims {
	return jwt.Claims{"sub": "ana", "aud": "shop-api", "exp": float64(time.Now().Add(24 * time.Hour).Unix())}
}

func setup(b *testing.B) (*jwt.HS256, *jwt.RS256Signer, *jwt.RS256Verifier, *jwt.KeySetVerifier) {
	v0, err := jwt.NewHS256([]byte("a secret for this test, 32 bytes or more"))
	if err != nil {
		b.Fatal(err)
	}
	key, err := jwt.GenerateRSAKeyPair()
	if err != nil {
		b.Fatal(err)
	}
	login := jwt.NewIssuer()
	login.Publish("a", &key.PublicKey)
	v3 := jwt.NewKeySetVerifier(func() (jwt.JWKS, error) { return login.List(), nil }, "shop-api")
	return v0, jwt.NewRS256Signer(key, "a"), jwt.NewRS256Verifier(&key.PublicKey, "shop-api"), v3
}

func BenchmarkSign(b *testing.B) {
	v0, rs256, _, _ := setup(b)
	for name, t := range map[string]tokens{"v0-HS256": v0, "v1-RS256": rs256} {
		b.Run(name, func(b *testing.B) {
			c := claims()
			for range b.N {
				if _, err := t.Sign(c); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}

func BenchmarkVerify(b *testing.B) {
	v0, rs256, v2, v3 := setup(b)
	for name, c := range map[string]struct {
		from tokens
		to   jwt.Verifier
	}{"v0-HS256": {v0, v0}, "v2-RS256": {rs256, v2}, "v3-RS256-key-list": {rs256, v3}} {
		b.Run(name, func(b *testing.B) {
			token, err := c.from.Sign(claims())
			if err != nil {
				b.Fatal(err)
			}
			b.ResetTimer()
			for range b.N {
				if _, err := c.to.Verify(token); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}

func BenchmarkEd25519(b *testing.B) {
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		b.Fatal(err)
	}
	text := make([]byte, 150)
	sig := ed25519.Sign(private, text)
	b.Run("sign", func(b *testing.B) {
		for range b.N {
			ed25519.Sign(private, text)
		}
	})
	b.Run("verify", func(b *testing.B) {
		for range b.N {
			if !ed25519.Verify(public, text, sig) {
				b.Fatal("the signature does not fit")
			}
		}
	})
}
