package main

import (
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"dev.pushkar/oauth-provider/pkg/oauth"
)

// browser follows no redirect by itself, so that the test sees every address.
func browser(t *testing.T) (*http.Client, string) {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewUnstartedServer(nil)
	issuer := "http://" + server.Listener.Addr().String()
	server.Config.Handler = routes(demo(issuer, key))
	server.Start()
	t.Cleanup(server.Close)
	jar, _ := cookiejar.New(nil)
	return &http.Client{
		Jar:           jar,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}, issuer
}

// The example pair from RFC 7636, appendix B.
const (
	verifier  = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
	challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
)

func request(change ...string) string {
	q := url.Values{
		"response_type": {"code"}, "client_id": {"print-app"}, "redirect_uri": {"https://print.example"},
		"scope": {"openid email"}, "state": {"abc"},
		"code_challenge": {challenge}, "code_challenge_method": {"S256"},
	}
	for i := 0; i < len(change); i += 2 {
		q.Set(change[i], change[i+1])
	}
	return q.Encode()
}

func do(t *testing.T, c *http.Client, r *http.Request) (*http.Response, string) {
	t.Helper()
	answer, err := c.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	defer answer.Body.Close()
	body, _ := io.ReadAll(answer.Body)
	return answer, string(body)
}

func get(t *testing.T, c *http.Client, address string) (*http.Response, string) {
	t.Helper()
	r, _ := http.NewRequest("GET", address, nil)
	return do(t, c, r)
}

func post(t *testing.T, c *http.Client, address string, form url.Values) (*http.Response, string) {
	t.Helper()
	r, _ := http.NewRequest("POST", address, strings.NewReader(form.Encode()))
	r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	return do(t, c, r)
}

func TestTheWholeLoginOverHTTP(t *testing.T) {
	c, server := browser(t)

	page, body := get(t, c, server+"/authorize?"+request())
	if page.StatusCode != 200 || !strings.Contains(body, "<form") {
		t.Fatalf("nobody is logged in, so there should be a form: %d %s", page.StatusCode, body)
	}
	wrong, _ := post(t, c, server+"/login", url.Values{"username": {"alice"}, "password": {"guess"}, "request": {request()}})
	if wrong.StatusCode != 401 || len(wrong.Cookies()) != 0 {
		t.Fatalf("a wrong password gave %d and the cookies %v", wrong.StatusCode, wrong.Cookies())
	}
	in, _ := post(t, c, server+"/login", url.Values{"username": {"alice"}, "password": {"password"}, "request": {request()}})
	if in.StatusCode != http.StatusSeeOther {
		t.Fatalf("login gave %d", in.StatusCode)
	}
	back, _ := get(t, c, server+in.Header.Get("Location"))
	address, err := url.Parse(back.Header.Get("Location"))
	if err != nil || address.Host != "print.example" || address.Query().Get("state") != "abc" {
		t.Fatalf("the browser should go back to the app, not to %q", back.Header.Get("Location"))
	}

	swap := url.Values{
		"grant_type": {"authorization_code"}, "code": {address.Query().Get("code")},
		"client_id": {"print-app"}, "redirect_uri": {"https://print.example"},
	}
	answer, body := post(t, c, server+"/token", swap)
	if answer.StatusCode != 400 || !strings.Contains(body, "invalid_grant") {
		t.Fatalf("a swap without the verifier gave %d %s", answer.StatusCode, body)
	}
	swap.Set("code_verifier", verifier)
	answer, body = post(t, c, server+"/token", swap)
	var tokens oauth.Tokens
	if json.Unmarshal([]byte(body), &tokens) != nil || answer.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("no tokens: %d %s", answer.StatusCode, body)
	}

	r, _ := http.NewRequest("GET", server+"/userinfo", nil)
	r.Header.Set("Authorization", "Bearer "+tokens.Access)
	_, body = do(t, c, r)
	if strings.TrimSpace(body) != `{"sub":"alice","email":"alice@example.com"}` {
		t.Errorf("userinfo says %s", body)
	}
}

// With the user's name in the cookie, everybody could write their own login.
func TestNobodyCanWriteHisOwnSession(t *testing.T) {
	c, server := browser(t)
	for _, cookie := range []string{"session=bob", "session=user-2", "session_user_id=user-2", "session="} {
		r, _ := http.NewRequest("GET", server+"/authorize?"+request(), nil)
		r.Header.Set("Cookie", cookie)
		if answer, _ := do(t, c, r); answer.StatusCode != 200 {
			t.Errorf("%s: got %d, want the login form", cookie, answer.StatusCode)
		}
	}
}

func TestARefusedRequestSendsTheBrowserNowhere(t *testing.T) {
	c, server := browser(t)
	post(t, c, server+"/login", url.Values{"username": {"alice"}, "password": {"password"}, "request": {""}})
	for name, change := range map[string][]string{
		"address of a thief": {"redirect_uri", "https://print.example.evil.example"},
		"unknown app":        {"client_id", "nobody"},
		"no challenge":       {"code_challenge", ""},
		"more than allowed":  {"scope", "photos:delete", "resource", "https://photos.example"},
		"token in address":   {"response_type", "token"},
	} {
		answer, _ := get(t, c, server+"/authorize?"+request(change...))
		if answer.StatusCode != 400 || answer.Header.Get("Location") != "" {
			t.Errorf("%s: got %d and the address %q", name, answer.StatusCode, answer.Header.Get("Location"))
		}
	}
}

func TestUserinfoRefusals(t *testing.T) {
	c, server := browser(t)
	answer, body := get(t, c, server+"/userinfo")
	if answer.StatusCode != 401 || answer.Header.Get("WWW-Authenticate") == "" {
		t.Errorf("without a token: %d %s", answer.StatusCode, body)
	}
}
