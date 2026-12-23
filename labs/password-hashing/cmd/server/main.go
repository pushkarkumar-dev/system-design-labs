// A small login server that keeps its users in a file, like v3.
//
//	POST /signup  {"name": "ana", "password": "..."}
//	POST /login   {"name": "ana", "password": "..."}
//	GET  /health
//
// It needs a pepper and does not start without one:
//
//	PEPPER_1=$(openssl rand -hex 32) go run ./cmd/server
//
// To change the pepper, start it with PEPPER_1 and PEPPER_2. New rows get the highest number, and
// old rows move there with the next login. TABLE is the file (users.json), PORT the port (8080).
// It listens on this computer only.
package main

import (
	"cmp"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"

	"dev.pushkar/password-hashing/pkg/passwords"
)

// Eight hashes at the same time need half a GB of memory.
const places = 8

func main() {
	peppers, err := peppersFrom(os.Environ())
	if err != nil {
		log.Fatal(err)
	}
	hasher, err := passwords.NewPeppered(passwords.Recommended, peppers)
	if err != nil {
		log.Fatalf("%v: set PEPPER_1, for example to the output of: openssl rand -hex 32", err)
	}
	file := cmp.Or(os.Getenv("TABLE"), "users.json")
	line := passwords.NewLine(hasher, places)
	table, err := passwords.OpenTable(file, line)
	if err != nil {
		log.Fatalf("%s: %v", file, err)
	}
	lockedOut := 0
	for _, row := range table.Rows() {
		if !hasher.Knows(row) {
			lockedOut++
		}
	}
	log.Printf("%s: %d users, %d with an old row", file, len(table.Rows()), table.Old())
	if lockedOut > 0 {
		log.Printf("%d of them can't log in: their pepper is missing", lockedOut)
	}

	addr := "127.0.0.1:" + cmp.Or(os.Getenv("PORT"), "8080")
	log.Printf("login server on http://%s", addr)
	log.Fatal(http.ListenAndServe(addr, routes(table)))
}

// peppersFrom reads PEPPER_1=..., PEPPER_2=... and so on. They are written in hex.
func peppersFrom(settings []string) (map[int][]byte, error) {
	peppers := map[int][]byte{}
	for _, setting := range settings {
		name, value, _ := strings.Cut(setting, "=")
		number, isPepper := strings.CutPrefix(name, "PEPPER_")
		if !isPepper || value == "" {
			continue
		}
		n, err := strconv.Atoi(number)
		if err != nil {
			return nil, fmt.Errorf("%s: the name has to end in a number", name)
		}
		pepper, err := hex.DecodeString(value)
		if err != nil {
			return nil, fmt.Errorf("%s is not hex", name) // never print the value
		}
		peppers[n] = pepper
	}
	return peppers, nil
}

type visitor struct {
	Name     string `json:"name"`
	Password string `json:"password"`
}

func routes(table *passwords.Table) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /signup", func(w http.ResponseWriter, r *http.Request) {
		v, ok := read(w, r)
		if !ok {
			return
		}
		switch err := table.SignUp(v.Name, v.Password); {
		case errors.Is(err, passwords.ErrTaken):
			answer(w, http.StatusConflict, err.Error())
		case err != nil:
			log.Print(err)
			answer(w, http.StatusInternalServerError, "could not sign up")
		default:
			answer(w, http.StatusCreated, "welcome, "+v.Name)
		}
	})
	mux.HandleFunc("POST /login", func(w http.ResponseWriter, r *http.Request) {
		v, ok := read(w, r)
		if !ok {
			return
		}
		if !table.LogIn(v.Name, v.Password) {
			answer(w, http.StatusUnauthorized, "wrong name or password") // don't say which
			return
		}
		answer(w, http.StatusOK, "hello, "+v.Name)
	})
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		answer(w, http.StatusOK, "ok")
	})
	return mux
}

func read(w http.ResponseWriter, r *http.Request) (v visitor, ok bool) {
	err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&v)
	if err != nil || v.Name == "" || v.Password == "" {
		answer(w, http.StatusBadRequest, `send {"name": "...", "password": "..."}`)
		return v, false
	}
	return v, true
}

func answer(w http.ResponseWriter, status int, text string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{"message": text})
}
