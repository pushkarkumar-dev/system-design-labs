// The page of this lab has its own small copy of the four versions, written in JavaScript. This
// test gives the tokens of the page to the real ones: the same token at the same moment has to get
// the same answer. It also plays three whole key changes again, click by click.
//
// To renew the list: node tools/labs_check.mjs jwt-library --write
package page_test

import (
	"bufio"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"math/big"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"dev.pushkar/jwt-library/pkg/jwt"
)

const shop = "shop-api"

var words = map[error]string{
	jwt.ErrMalformed: "malformed", jwt.ErrAlgorithm: "algorithm", jwt.ErrUnknownKey: "unknown key",
	jwt.ErrSignature: "signature", jwt.ErrAudience: "audience", jwt.ErrNoEnd: "no end", jwt.ErrExpired: "expired",
}

func word(err error) string {
	for e, w := range words {
		if errors.Is(err, e) {
			return w
		}
	}
	return "in"
}

// page is what stands in page_cases.txt.
type page struct {
	ten     int64
	secret  string
	keys    map[string]*rsa.PrivateKey
	tokens  []string
	flood   string
	changes [][]string
}

func read(t *testing.T) page {
	t.Helper()
	file, err := os.Open("page_cases.txt")
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	p := page{keys: map[string]*rsa.PrivateKey{}}
	for lines := bufio.NewScanner(file); lines.Scan(); {
		what, rest, _ := strings.Cut(lines.Text(), " ")
		switch what {
		case "", "#":
		case "ten":
			p.ten, _ = strconv.ParseInt(rest, 10, 64)
		case "secret":
			p.secret = rest
		case "key":
			f := strings.Fields(rest)
			p.keys[f[0]] = privateKey(t, f[1], f[2])
		case "token":
			p.tokens = append(p.tokens, rest)
		case "flood":
			p.flood = rest
		case "change":
			p.changes = append(p.changes, []string{rest})
		default:
			last := len(p.changes) - 1
			p.changes[last] = append(p.changes[last], lines.Text())
		}
	}
	return p
}

// privateKey makes a key out of its two primes.
func privateKey(t *testing.T, p, q string) *rsa.PrivateKey {
	t.Helper()
	P, ok1 := new(big.Int).SetString(p, 16)
	Q, ok2 := new(big.Int).SetString(q, 16)
	if !ok1 || !ok2 {
		t.Fatal("a prime that is not hex")
	}
	one, e := big.NewInt(1), big.NewInt(65537)
	phi := new(big.Int).Mul(new(big.Int).Sub(P, one), new(big.Int).Sub(Q, one))
	key := &rsa.PrivateKey{
		PublicKey: rsa.PublicKey{N: new(big.Int).Mul(P, Q), E: 65537},
		D:         new(big.Int).ModInverse(e, phi),
		Primes:    []*big.Int{P, Q},
	}
	key.Precompute()
	if err := key.Validate(); err != nil {
		t.Fatal(err)
	}
	return key
}

func TestTheRealVersionsSayTheSame(t *testing.T) {
	p := read(t)
	if len(p.tokens) < 20 {
		t.Fatalf("only %d tokens in the list", len(p.tokens))
	}
	public := &p.keys["a"].PublicKey
	pem, err := jwt.PublicKeyPEM(public)
	if err != nil {
		t.Fatal(err)
	}
	for _, line := range p.tokens {
		part := strings.Split(line, " | ")
		seconds, _ := strconv.ParseInt(part[1], 10, 64)
		now := func() time.Time { return time.Unix(seconds, 0) }
		token := part[3]

		v0, err := jwt.NewHS256([]byte(p.secret))
		if err != nil {
			t.Fatal(err)
		}
		v1 := jwt.NewNaiveVerifier(pem)
		v2 := jwt.NewRS256Verifier(public, shop)
		login := jwt.NewIssuer()
		login.Publish("a", public)
		v3 := jwt.NewKeySetVerifier(func() (jwt.JWKS, error) { return login.List(), nil }, shop)
		v0.Now, v1.Now, v2.Now, v3.Now = now, now, now, now

		var got []string
		for _, v := range []jwt.Verifier{v0, v1, v2, v3} {
			_, err := v.Verify(token)
			got = append(got, word(err))
		}
		if say := strings.Join(got, ", "); say != part[2] {
			t.Errorf("%s: the page says %q, the library %q", part[0], part[2], say)
		}
	}
}

func TestAKeyChangeOnThePage(t *testing.T) {
	p := read(t)
	if len(p.changes) != 3 {
		t.Fatalf("%d key changes in the list, want 3", len(p.changes))
	}
	for _, lines := range p.changes {
		t.Run(lines[0], func(t *testing.T) { replay(t, p, lines[1:]) })
	}
}

func replay(t *testing.T, p page, lines []string) {
	now, asked, clicks := time.Unix(p.ten, 0), 0, 0
	login := jwt.NewIssuer()
	login.Publish("a", &p.keys["a"].PublicKey)
	api := jwt.NewKeySetVerifier(func() (jwt.JWKS, error) {
		asked++
		return login.List(), nil
	}, shop)
	api.Now = func() time.Time { return now }

	letters := map[string]string{}
	for _, line := range lines {
		f := strings.Fields(line)
		switch f[0] {
		case "publish":
			login.Publish(f[1], &p.keys[f[1]].PublicKey)
		case "withdraw":
			login.Withdraw(f[1])
		case "signWith":
			login.SignWith(f[1], p.keys[f[1]])
		case "letter": // letter 7 b ana 900 5f3a...: our own signature has to be the same, byte for byte
			end, _ := strconv.ParseInt(f[4], 10, 64)
			token, err := jwt.NewRS256Signer(p.keys[f[2]], f[2]).Sign(jwt.Claims{"sub": f[3], "role": "user", "aud": shop, "exp": p.ten + end})
			if err != nil {
				t.Fatal(err)
			}
			if sum := fmt.Sprintf("%x", sha256.Sum256([]byte(token)))[:12]; sum != f[5] {
				t.Fatalf("letter %s: the page has another token than the library", f[1])
			}
			letters[f[1]] = token
		case "click": // click 7 61.250 in
			seconds, _ := strconv.ParseFloat(f[2], 64)
			now = time.Unix(p.ten, 0).Add(time.Duration(seconds*1000+.5) * time.Millisecond)
			_, err := api.Verify(letters[f[1]])
			if want := strings.Join(f[3:], " "); word(err) != want {
				t.Errorf("%s: the page says %q, the library %q", line, want, word(err))
			}
			clicks++
		case "questions":
			if f[1] != strconv.Itoa(asked) {
				t.Errorf("the page asked for the list %s times, the library %d times", f[1], asked)
			}
		default:
			t.Fatalf("what is %q?", line)
		}
	}
	t.Logf("%d letters, %d clicks, %d questions", len(letters), clicks, asked)
}

// 1,000 made-up names in five seconds: how often does the shop ask, with and without its wait?
func TestAFloodOfNamesOnThePage(t *testing.T) {
	p := read(t)
	var got []string
	for _, wait := range []time.Duration{10 * time.Second, 0} {
		now, asked := time.Unix(p.ten, 0), 0
		api := jwt.NewKeySetVerifier(func() (jwt.JWKS, error) {
			asked++
			return jwt.JWKS{}, nil
		}, shop)
		api.Now, api.MinWait = func() time.Time { return now }, wait
		for i := range 1000 {
			now = now.Add(5 * time.Millisecond)
			header := fmt.Sprintf(`{"alg":"RS256","kid":"x%d"}`, i+1)
			_, err := api.Verify(base64.RawURLEncoding.EncodeToString([]byte(header)) + ".e30.AAAA")
			if word(err) != "unknown key" {
				t.Fatal(err)
			}
		}
		got = append(got, strconv.Itoa(asked))
	}
	if say := strings.Join(got, " "); say != p.flood {
		t.Errorf("questions with and without the wait: the page says %s, the library %s", p.flood, say)
	}
}
