// A login server and an API that checks its tokens (v3), in one small program.
//
//	POST   /sign                   {"claims": {"sub": "ana", "aud": "shop-api"}, "ttl": 3600}
//	POST   /verify                 {"token": "..."}
//	GET    /.well-known/jwks.json  the list of public keys
//	POST   /keys/{kid}             makes a key and puts it on the list
//	POST   /keys/{kid}/use         signs with it from now on
//	DELETE /keys/{kid}             takes it off the list
//	GET    /health
//
// It signs whatever you ask for: a real login server checks a password first. That is why it
// listens on this computer only. PORT changes the port, 8080 if there is none.
package main

import (
	"cmp"
	"crypto/rsa"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"sync"
	"time"

	"dev.pushkar/jwt-library/pkg/jwt"
)

const audience = "shop-api" // the tokens that /verify accepts

type server struct {
	login *jwt.Issuer
	api   *jwt.KeySetVerifier

	mu   sync.Mutex
	keys map[string]*rsa.PrivateKey
}

func newServer() *server {
	login := jwt.NewIssuer()
	askLogin := func() (jwt.JWKS, error) { return login.List(), nil }
	return &server{
		login: login,
		api:   jwt.NewKeySetVerifier(askLogin, audience),
		keys:  map[string]*rsa.PrivateKey{},
	}
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /sign", s.sign)
	mux.HandleFunc("POST /verify", s.verify)
	mux.HandleFunc("GET /.well-known/jwks.json", s.list)
	mux.HandleFunc("POST /keys/{kid}", s.addKey)
	mux.HandleFunc("POST /keys/{kid}/use", s.useKey)
	mux.HandleFunc("DELETE /keys/{kid}", s.removeKey)
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		answer(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	return mux
}

func (s *server) sign(w http.ResponseWriter, r *http.Request) {
	var ask struct {
		Claims jwt.Claims `json:"claims"`
		TTL    int64      `json:"ttl"` // seconds
	}
	if !read(w, r, &ask) {
		return
	}
	claims := jwt.Claims{}
	for name, value := range ask.Claims {
		claims[name] = value
	}
	now := time.Now().Unix()
	claims["iat"] = now
	claims["exp"] = now + cmp.Or(ask.TTL, 3600)
	token, err := s.login.Sign(claims)
	if err != nil {
		answer(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	answer(w, http.StatusOK, map[string]string{"token": token})
}

func (s *server) verify(w http.ResponseWriter, r *http.Request) {
	var ask struct {
		Token string `json:"token"`
	}
	if !read(w, r, &ask) {
		return
	}
	claims, err := s.api.Verify(ask.Token)
	if err != nil {
		answer(w, http.StatusUnauthorized, map[string]any{"valid": false, "error": err.Error()})
		return
	}
	answer(w, http.StatusOK, map[string]any{"valid": true, "claims": claims})
}

func (s *server) list(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "public, max-age=600")
	answer(w, http.StatusOK, s.login.List())
}

func (s *server) addKey(w http.ResponseWriter, r *http.Request) {
	kid := r.PathValue("kid")
	key, err := jwt.GenerateRSAKeyPair()
	if err != nil {
		answer(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.keys[kid] != nil {
		answer(w, http.StatusConflict, map[string]string{"error": "there is a key with this name"})
		return
	}
	s.keys[kid] = key
	s.login.Publish(kid, &key.PublicKey)
	answer(w, http.StatusOK, s.login.List())
}

func (s *server) useKey(w http.ResponseWriter, r *http.Request) {
	kid := r.PathValue("kid")
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.keys[kid] == nil {
		answer(w, http.StatusNotFound, map[string]string{"error": "no key with this name"})
		return
	}
	s.login.SignWith(kid, s.keys[kid])
	answer(w, http.StatusOK, map[string]string{"signing with": kid})
}

func (s *server) removeKey(w http.ResponseWriter, r *http.Request) {
	s.login.Withdraw(r.PathValue("kid"))
	answer(w, http.StatusOK, s.login.List())
}

func read(w http.ResponseWriter, r *http.Request, into any) bool {
	err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(into)
	if err != nil {
		answer(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON"})
	}
	return err == nil
}

func answer(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(body)
}

func main() {
	s := newServer()
	key, err := jwt.GenerateRSAKeyPair()
	if err != nil {
		log.Fatal(err)
	}
	// Every start makes a new key, and a new key needs a new name. With the old name, a service
	// that still has the old list would check with the wrong key.
	kid := "key-" + time.Now().Format("150405")
	s.keys[kid] = key
	s.login.Publish(kid, &key.PublicKey)
	s.login.SignWith(kid, key)

	addr := "127.0.0.1:" + cmp.Or(os.Getenv("PORT"), "8080")
	log.Printf("login server and API on http://%s, signing with %s", addr, kid)
	log.Fatal(http.ListenAndServe(addr, s.routes()))
}
