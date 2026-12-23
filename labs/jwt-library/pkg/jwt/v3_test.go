package jwt_test

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"dev.pushkar/jwt-library/pkg/jwt"
)

// loginServer has key "a" on its list and signs with it.
func loginServer() *jwt.Issuer {
	i := jwt.NewIssuer()
	i.Publish("a", &keyA().PublicKey)
	i.SignWith("a", keyA())
	return i
}

// api is a server that checks tokens. asked counts how often it wanted the list.
func api(i *jwt.Issuer, c *clock) (v *jwt.KeySetVerifier, asked *int) {
	asked = new(int)
	v = jwt.NewKeySetVerifier(func() (jwt.JWKS, error) {
		*asked++
		return i.List(), nil
	}, shop)
	v.Now = c.Now
	return v, asked
}

func TestJWKSRoundTrip(t *testing.T) {
	key := must(jwt.JWKToPublicKey(jwt.PublicKeyToJWK(&keyA().PublicKey, "a")))
	if !key.Equal(&keyA().PublicKey) {
		t.Fatal("the key is not the same after a trip through JSON")
	}
	if e := jwt.PublicKeyToJWK(&keyA().PublicKey, "a").E; e != "AQAB" {
		t.Errorf("65537 is AQAB, not %s", e)
	}
}

func TestOldAndNewTokensWorkSideBySide(t *testing.T) {
	c := &clock{noon}
	login := loginServer()
	v, asked := api(login, c)
	old := must(login.Sign(ana()))
	if _, err := v.Verify(old); err != nil {
		t.Fatal(err)
	}

	c.wait(time.Minute)
	login.Publish("b", &keyB().PublicKey)
	login.SignWith("b", keyB())
	fresh := must(login.Sign(ana()))
	for name, token := range map[string]string{"old": old, "new": fresh} {
		if _, err := v.Verify(token); err != nil {
			t.Errorf("%s token: %v", name, err)
		}
	}
	if *asked != 2 {
		t.Errorf("asked %d times: once at the start, once for the new name", *asked)
	}
}

// A new key needs a moment. A shop that asked a second ago does not ask again, and refuses the new
// tokens until MinWait is over. So publish a key first, and use it later.
func TestANewKeyNeedsAMoment(t *testing.T) {
	c := &clock{noon}
	login := loginServer()
	v, _ := api(login, c)
	if _, err := v.Verify(must(login.Sign(ana()))); err != nil { // the shop gets the list
		t.Fatal(err)
	}
	c.wait(time.Second)
	login.Publish("b", &keyB().PublicKey)
	login.SignWith("b", keyB())
	fresh := must(login.Sign(ana()))
	_, err := v.Verify(fresh)
	wantError(t, err, jwt.ErrUnknownKey)
	c.wait(v.MinWait)
	if _, err := v.Verify(fresh); err != nil {
		t.Errorf("after MinWait: %v", err)
	}
}

// v2 on the same day: everybody who is logged in is out.
func TestV2CannotChangeItsKey(t *testing.T) {
	old := must(jwt.NewRS256Signer(keyA(), "a").Sign(ana()))
	_, err := rs256(&keyB().PublicKey).Verify(old)
	wantError(t, err, jwt.ErrSignature)
}

func TestKeyOfAnotherName(t *testing.T) {
	c := &clock{noon}
	login := loginServer()
	login.Publish("b", &keyB().PublicKey)
	v, _ := api(login, c)
	// Signed with a, but the header says b.
	_, err := v.Verify(must(jwt.NewRS256Signer(keyA(), "b").Sign(ana())))
	wantError(t, err, jwt.ErrSignature)
	// Signed with a key that the thief made himself.
	_, err = v.Verify(must(jwt.NewRS256Signer(keyB(), "mine").Sign(ana())))
	wantError(t, err, jwt.ErrUnknownKey)
}

func TestMadeUpNamesDoNotFloodTheLoginServer(t *testing.T) {
	c := &clock{noon}
	login := loginServer()
	v, asked := api(login, c)
	honest := must(login.Sign(ana()))
	madeUp := func(n int) string { // needs no key at all
		header := fmt.Sprintf(`{"alg":"RS256","kid":"made-up-%d"}`, n)
		return base64.RawURLEncoding.EncodeToString([]byte(header)) + ".e30.AAAA"
	}
	for n := range 1000 {
		_, err := v.Verify(madeUp(n))
		wantError(t, err, jwt.ErrUnknownKey)
	}
	if *asked != 1 {
		t.Errorf("1000 tokens with made-up names: asked %d times, want 1", *asked)
	}
	if _, err := v.Verify(honest); err != nil {
		t.Errorf("the honest token is refused: %v", err)
	}
	c.wait(v.MinWait)
	v.Verify(madeUp(1000))
	if *asked != 2 {
		t.Errorf("after MinWait we may ask again: asked %d times, want 2", *asked)
	}
}

// The key was stolen, and the login server takes it off the list at once. Every server still has
// its copy of the list, so the thief gets in until the copy is too old.
func TestStolenKeyWorksUntilTheListIsOld(t *testing.T) {
	c := &clock{noon}
	login := loginServer()
	v, _ := api(login, c)
	thief := must(jwt.NewRS256Signer(keyA(), "a").Sign(jwt.Claims{"sub": "thief", "role": "admin", "aud": shop, "exp": in(24 * time.Hour)}))
	v.Verify(thief) // the server has its copy now

	login.Publish("b", &keyB().PublicKey)
	login.SignWith("b", keyB())
	login.Withdraw("a")

	c.wait(v.MaxAge - time.Second)
	if _, err := v.Verify(thief); err != nil {
		t.Errorf("one second before the copy is too old: %v", err)
	}
	c.wait(time.Second)
	_, err := v.Verify(thief)
	wantError(t, err, jwt.ErrUnknownKey)
}

func TestLoginServerIsDown(t *testing.T) {
	c := &clock{noon}
	login := loginServer()
	down := false
	v := jwt.NewKeySetVerifier(func() (jwt.JWKS, error) {
		if down {
			return jwt.JWKS{}, errors.New("no answer")
		}
		return login.List(), nil
	}, shop)
	v.Now = c.Now
	token := must(login.Sign(ana()))
	if _, err := v.Verify(token); err != nil {
		t.Fatal(err)
	}
	down = true
	c.wait(30 * time.Minute) // the list is old, and nobody answers
	if _, err := v.Verify(token); err != nil {
		t.Errorf("a known key has to go on working: %v", err)
	}
}

// All 24 orders of the four steps. Somebody logs in every five minutes and stays for an hour,
// and everybody uses the token every five minutes. Only one order throws nobody out.
func TestOnlyOneOrderThrowsNobodyOut(t *testing.T) {
	const tick = 5 * time.Minute
	type person struct {
		token string
		until time.Time
		out   bool
	}
	signed := map[string]string{} // the same claims and key give the same token: sign once
	run := func(order []string) (out, all int) {
		c := &clock{noon}
		login := loginServer()
		v, _ := api(login, c)
		key := "a"
		var people []*person
		live := func(d time.Duration) {
			for end := c.now.Add(d); c.now.Before(end); c.wait(tick) {
				until := c.now.Add(time.Hour)
				id := key + until.String()
				if signed[id] == "" {
					signed[id] = must(login.Sign(jwt.Claims{"aud": shop, "exp": float64(until.Unix())}))
				}
				people = append(people, &person{token: signed[id], until: until})
				for _, p := range people {
					if c.now.Before(p.until) && !p.out {
						_, err := v.Verify(p.token)
						p.out = err != nil
					}
				}
			}
		}
		live(time.Hour)
		for _, step := range order {
			switch step {
			case "publish new":
				login.Publish("b", &keyB().PublicKey)
			case "sign with new":
				key = "b"
				login.SignWith("b", keyB())
			case "withdraw old":
				login.Withdraw("a")
			case "wait an hour":
				live(time.Hour)
			}
			live(tick)
		}
		live(time.Hour)
		for _, p := range people {
			if p.out {
				out++
			}
		}
		return out, len(people)
	}

	var good [][]string
	for _, order := range permutations([]string{"publish new", "sign with new", "wait an hour", "withdraw old"}) {
		out, all := run(order)
		t.Logf("%2d of %d thrown out: %s", out, all, strings.Join(order, " > "))
		if out == 0 {
			good = append(good, order)
		}
	}
	if len(good) != 1 || strings.Join(good[0], " > ") != "publish new > sign with new > wait an hour > withdraw old" {
		t.Errorf("orders that throw nobody out: %v", good)
	}
}

func permutations(steps []string) (all [][]string) {
	if len(steps) == 0 {
		return [][]string{nil}
	}
	for i, first := range steps {
		rest := append(append([]string{}, steps[:i]...), steps[i+1:]...)
		for _, p := range permutations(rest) {
			all = append(all, append([]string{first}, p...))
		}
	}
	return all
}

func TestFetchKeysOverHTTP(t *testing.T) {
	login := loginServer()
	status := http.StatusOK
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(status)
		list := login.List()
		list.Keys = append(list.Keys, jwt.JWK{Kty: "EC", Kid: "for something else"})
		json.NewEncoder(w).Encode(list)
	}))
	defer server.Close()

	v := jwt.NewKeySetVerifier(jwt.FetchKeys(server.URL), shop)
	v.Now = at(noon)
	if _, err := v.Verify(must(login.Sign(ana()))); err != nil {
		t.Errorf("a list with a key of another kind: %v", err)
	}
	status = http.StatusInternalServerError
	if _, err := jwt.FetchKeys(server.URL)(); err == nil {
		t.Error("an error page is not a list of keys")
	}
}

func TestManyAtOnceWhileTheKeyChanges(t *testing.T) {
	c := &clock{noon}
	login := loginServer()
	v, _ := api(login, c)
	old := must(login.Sign(ana()))
	login.Publish("b", &keyB().PublicKey)
	var all sync.WaitGroup
	for n := range 8 {
		all.Add(1)
		go func() {
			defer all.Done()
			if n == 0 {
				login.SignWith("b", keyB())
			}
			for range 50 {
				if _, err := v.Verify(old); err != nil {
					t.Error(err)
				}
				if _, err := v.Verify(must(login.Sign(ana()))); err != nil {
					t.Error(err)
				}
			}
		}()
	}
	all.Wait()
}
