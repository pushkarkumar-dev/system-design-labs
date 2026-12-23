// The login server of v3, on this computer only.
//
//	GET  /authorize  the browser brings the app's request; Alice logs in if she has not yet
//	POST /login      Alice's name and password
//	POST /token      the app swaps its code, without the browser
//	GET  /userinfo   who is it? needs a token with the scope openid
//	GET  /.well-known/openid-configuration  where all of this is
//	GET  /.well-known/jwks.json             the public key, to check signatures with
//
// Its port is 9000, or the environment variable PORT. Tokens are for https://photos.example, the
// photo API in java/, or for the login server itself.
package main

import (
	"cmp"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"html/template"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"

	"dev.pushkar/oauth-provider/pkg/oauth"
)

func main() {
	port := cmp.Or(os.Getenv("PORT"), "9000")
	key, err := rsa.GenerateKey(rand.Reader, 2048) // a new key for every start: old tokens end
	if err != nil {
		log.Fatal(err)
	}
	issuer := "http://localhost:" + port
	log.Print("login server on ", issuer)
	log.Fatal(http.ListenAndServe("127.0.0.1:"+port, routes(demo(issuer, key))))
}

// demo knows the apps, APIs and users of the example. All of them are invented.
func demo(issuer string, key *rsa.PrivateKey) oauth.V2 {
	s := oauth.NewServer(issuer, key)
	s.AddAPI("https://photos.example", "photos:read", "photos:delete")
	s.AddAPI("https://quiz.example", "quiz:play")
	s.AddClient(oauth.Client{
		ID:        "print-app",
		Redirects: []string{"https://print.example"},
		Scopes:    []string{"openid", "email", "profile", "photos:read"},
	})
	s.AddClient(oauth.Client{
		ID:        "album-app",
		Secret:    "album-secret",
		Redirects: []string{"https://album.example/back"},
		Scopes:    []string{"openid", "email", "photos:read", "photos:delete"},
	})
	s.AddClient(oauth.Client{
		ID:        "quiz-app",
		Redirects: []string{"https://quiz.example/back"},
		Scopes:    []string{"openid", "quiz:play"},
	})
	s.AddUser(oauth.User{ID: "alice", Name: "Alice", Email: "alice@example.com"})
	s.AddUser(oauth.User{ID: "bob", Name: "Bob", Email: "bob@example.com"})
	return oauth.V2{V1: oauth.V1{Server: s}}
}

// Everybody's password in this example. How to keep real ones is the password-hashing lab.
const demoPassword = "password"

type loginServer struct {
	oauth.V2
	sessions sessions
}

func routes(server oauth.V2) http.Handler {
	l := &loginServer{V2: server, sessions: sessions{users: map[string]string{}}}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /authorize", l.authorize)
	mux.HandleFunc("POST /login", l.login)
	mux.HandleFunc("POST /token", l.token)
	mux.HandleFunc("GET /userinfo", l.userinfo)
	mux.HandleFunc("GET /.well-known/openid-configuration", func(w http.ResponseWriter, _ *http.Request) {
		answer(w, http.StatusOK, l.Discovery())
	})
	mux.HandleFunc("GET /.well-known/jwks.json", func(w http.ResponseWriter, _ *http.Request) {
		answer(w, http.StatusOK, l.Keys())
	})
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		answer(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	return mux
}

func (l *loginServer) authorize(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	if q.Get("response_type") != "code" {
		http.Error(w, "response_type has to be code", http.StatusBadRequest)
		return
	}
	user := l.sessions.user(r)
	if user == "" {
		showForm(w, http.StatusOK, r.URL.RawQuery, "")
		return
	}
	address, err := l.Authorize(user, oauth.Ask{
		Client:    q.Get("client_id"),
		Redirect:  q.Get("redirect_uri"),
		Resource:  q.Get("resource"),
		Scope:     q.Get("scope"),
		State:     q.Get("state"),
		Nonce:     q.Get("nonce"),
		Challenge: q.Get("code_challenge"),
		Method:    q.Get("code_challenge_method"),
	})
	if err != nil {
		// Not a redirect: we have just refused this request, and perhaps its address.
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	http.Redirect(w, r, address, http.StatusFound)
}

func (l *loginServer) login(w http.ResponseWriter, r *http.Request) {
	user, request := r.PostFormValue("username"), r.PostFormValue("request")
	known := user == "alice" || user == "bob"
	if !known || r.PostFormValue("password") != demoPassword {
		showForm(w, http.StatusUnauthorized, request, "Wrong name or password.")
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name:     "session",
		Value:    l.sessions.start(user),
		Path:     "/",
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   3600,
		// A real login server uses https and sets Secure as well.
	})
	http.Redirect(w, r, "/authorize?"+request, http.StatusSeeOther)
}

func (l *loginServer) token(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.PostFormValue("grant_type") != "authorization_code" {
		refuse(w, http.StatusBadRequest, "unsupported_grant_type", errors.New("use authorization_code"))
		return
	}
	tokens, err := l.Exchange(oauth.Swap{
		Code:     r.PostFormValue("code"),
		Client:   r.PostFormValue("client_id"),
		Secret:   r.PostFormValue("client_secret"),
		Redirect: r.PostFormValue("redirect_uri"),
		Verifier: r.PostFormValue("code_verifier"),
	})
	switch {
	case errors.Is(err, oauth.ErrSecret):
		refuse(w, http.StatusUnauthorized, "invalid_client", err)
	case err != nil:
		refuse(w, http.StatusBadRequest, "invalid_grant", err)
	default:
		answer(w, http.StatusOK, tokens)
	}
}

func (l *loginServer) userinfo(w http.ResponseWriter, r *http.Request) {
	token, _ := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	info, err := l.Userinfo(token)
	switch {
	case errors.Is(err, oauth.ErrNotAllowed):
		w.Header().Set("WWW-Authenticate", `Bearer error="insufficient_scope", scope="openid"`)
		refuse(w, http.StatusForbidden, "insufficient_scope", err)
	case err != nil:
		w.Header().Set("WWW-Authenticate", `Bearer error="invalid_token"`)
		refuse(w, http.StatusUnauthorized, "invalid_token", err)
	default:
		answer(w, http.StatusOK, info)
	}
}

// sessions remembers who is logged in. The cookie is only a random number. With the user's name
// in it, everybody could write "bob" into their own cookie and be Bob.
type sessions struct {
	mu    sync.Mutex
	users map[string]string
}

func (s *sessions) start(user string) string {
	number := make([]byte, 32)
	if _, err := rand.Read(number); err != nil {
		panic(err)
	}
	id := base64.RawURLEncoding.EncodeToString(number)
	s.mu.Lock()
	defer s.mu.Unlock()
	s.users[id] = user
	return id
}

func (s *sessions) user(r *http.Request) string {
	cookie, err := r.Cookie("session")
	if err != nil {
		return ""
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.users[cookie.Value]
}

func answer(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(body)
}

func refuse(w http.ResponseWriter, status int, code string, err error) {
	answer(w, status, map[string]string{"error": code, "error_description": err.Error()})
}

var form = template.Must(template.New("form").Parse(`<!DOCTYPE html>
<html lang="en">
<meta charset="utf-8">
<title>Log in</title>
<h1>Log in</h1>
<p>{{.Message}}</p>
<form method="post" action="/login">
  <input type="hidden" name="request" value="{{.Request}}">
  <p><label>Name <input name="username" autocomplete="username"></label></p>
  <p><label>Password <input name="password" type="password" autocomplete="current-password"></label></p>
  <p><button>Log in</button></p>
</form>
<p>For the demo: alice or bob, with the password "password".</p>
</html>
`))

func showForm(w http.ResponseWriter, status int, request, message string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	form.Execute(w, map[string]string{"Request": request, "Message": message})
}
