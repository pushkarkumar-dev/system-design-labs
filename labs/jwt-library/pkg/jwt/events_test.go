package jwt_test

import (
	"fmt"
	"testing"
	"time"

	"dev.pushkar/jwt-library/pkg/jwt"
)

// What each version lets in. The same thief and the same tricks, four times.
// go test ./pkg/jwt/ -run LetsIn -v prints the table.
func TestWhatEachVersionLetsIn(t *testing.T) {
	public := must(jwt.PublicKeyPEM(&keyA().PublicKey))
	c := &clock{noon}
	login := loginServer()

	v0 := hs256(secret)
	v1 := jwt.NewNaiveVerifier(public)
	v2 := jwt.NewRS256Verifier(&keyA().PublicKey, shop)
	v3, _ := api(login, c)
	v0.Now, v1.Now, v2.Now = c.Now, c.Now, c.Now

	versions := []struct {
		name   string
		sign   func(jwt.Claims) (string, error)
		verify func(string) (jwt.Claims, error)
		key    []byte // what a service that only checks tokens has to hold
	}{
		{"v0", v0.Sign, v0.Verify, secret},
		{"v1", login.Sign, v1.Verify, public},
		{"v2", login.Sign, v2.Verify, public},
		{"v3", login.Sign, v3.Verify, public},
	}
	admin := jwt.Claims{"role": "admin"}
	events := []struct {
		name string
		make func(honest string, key []byte) string
		in   [4]bool
	}{
		{"an honest token", func(honest string, _ []byte) string { return honest }, [4]bool{true, true, true, true}},
		{"user changed to admin", func(honest string, _ []byte) string { return must(jwt.Reword(honest, admin)) }, [4]bool{}},
		{"signed with the key of a checker", func(honest string, key []byte) string { return must(jwt.ForgeHS256(honest, admin, key)) }, [4]bool{true, true, false, false}},
		{"no signature, alg none", func(honest string, _ []byte) string { return must(jwt.ForgeNone(honest, admin)) }, [4]bool{false, true, false, false}},
	}

	row := func(event string, want [4]bool, got func(i int) error) {
		t.Helper()
		line := fmt.Sprintf("%-34s", event)
		for i, v := range versions {
			err := got(i)
			if (err == nil) != want[i] {
				t.Errorf("%s, %s: %v", event, v.name, err)
			}
			line += map[bool]string{true: "  in ", false: "  -  "}[err == nil]
		}
		t.Log(line)
	}
	t.Logf("%-34s   v0   v1   v2   v3", "")
	for _, e := range events {
		row(e.name, e.in, func(i int) error {
			_, err := versions[i].verify(e.make(must(versions[i].sign(ana())), versions[i].key))
			return err
		})
	}
	row("a token for the print service", [4]bool{true, true, false, false}, func(i int) error {
		claims := ana()
		claims["aud"] = "print-api"
		_, err := versions[i].verify(must(versions[i].sign(claims)))
		return err
	})

	// The key changes while ana is logged in. v0, v1 and v2 are started again with the new key.
	var old [4]string
	for i, v := range versions {
		old[i] = must(v.sign(ana()))
	}
	c.wait(time.Minute)
	login.Publish("b", &keyB().PublicKey)
	login.SignWith("b", keyB())
	newSecret := hs256([]byte("the next secret, 32 bytes or more..."))
	newV1 := jwt.NewNaiveVerifier(must(jwt.PublicKeyPEM(&keyB().PublicKey)))
	newV1.Now = c.Now
	after := []func(string) (jwt.Claims, error){newSecret.Verify, newV1.Verify, rs256(&keyB().PublicKey).Verify, v3.Verify}
	row("still logged in after a new key", [4]bool{false, false, false, true}, func(i int) error {
		_, err := after[i](old[i])
		return err
	})
}
