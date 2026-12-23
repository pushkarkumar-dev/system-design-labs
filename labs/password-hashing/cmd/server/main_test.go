package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"dev.pushkar/password-hashing/pkg/passwords"
)

func TestPeppersFromTheSettings(t *testing.T) {
	good := strings.Repeat("ab", 32)
	peppers, err := peppersFrom([]string{"HOME=/home/ana", "PEPPER_1=" + good, "PEPPER_12=" + good, "PEPPER_3="})
	if err != nil || len(peppers) != 2 || len(peppers[1]) != 32 || len(peppers[12]) != 32 {
		t.Errorf("got %v, %v", peppers, err)
	}
	for _, bad := range []string{"PEPPER_ONE=" + good, "PEPPER_1=my secret pepper"} {
		_, err := peppersFrom([]string{bad})
		if err == nil {
			t.Errorf("%s: no error", bad)
		} else if strings.Contains(err.Error(), "my secret pepper") {
			t.Error("the message shows the pepper")
		}
	}
}

func TestSignUpAndLogInOverHTTP(t *testing.T) {
	table, err := passwords.OpenTable("", passwords.Argon2id{Memory: 64, Passes: 1, Lanes: 1})
	if err != nil {
		t.Fatal(err)
	}
	server := routes(table)
	for _, step := range []struct {
		path, body string
		want       int
	}{
		{"/signup", `{"name":"ana","password":"sunshine"}`, http.StatusCreated},
		{"/signup", `{"name":"ana","password":"another"}`, http.StatusConflict},
		{"/login", `{"name":"ana","password":"sunshine"}`, http.StatusOK},
		{"/login", `{"name":"ana","password":"another"}`, http.StatusUnauthorized},
		{"/login", `{"name":"ben","password":"sunshine"}`, http.StatusUnauthorized},
		{"/login", `{"name":"ana"}`, http.StatusBadRequest},
		{"/login", `not JSON`, http.StatusBadRequest},
		{"/signup", `{"name":"ben","password":"` + strings.Repeat("x", 5000) + `"}`, http.StatusBadRequest},
	} {
		w := httptest.NewRecorder()
		server.ServeHTTP(w, httptest.NewRequest("POST", step.path, strings.NewReader(step.body)))
		if w.Code != step.want {
			t.Errorf("%s %.60s: got %d, want %d", step.path, step.body, w.Code, step.want)
		}
	}
}
