package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// call sends a request and gives back the status and the JSON answer.
func call(t *testing.T, h http.Handler, method, path, body string) (int, map[string]any) {
	t.Helper()
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
	got := map[string]any{}
	if err := json.NewDecoder(w.Body).Decode(&got); err != nil && err != io.EOF {
		t.Fatalf("%s %s: %v", method, path, err)
	}
	return w.Code, got
}

func TestSignVerifyAndChangeTheKey(t *testing.T) {
	h := newServer().routes()
	token := func(aud string) string {
		_, got := call(t, h, "POST", "/sign", `{"claims":{"sub":"ana","aud":"`+aud+`"}}`)
		return got["token"].(string)
	}
	verify := func(token string) int {
		status, _ := call(t, h, "POST", "/verify", `{"token":"`+token+`"}`)
		return status
	}

	if status, _ := call(t, h, "POST", "/sign", `{"claims":{}}`); status != http.StatusInternalServerError {
		t.Errorf("signing without a key: status %d", status)
	}
	call(t, h, "POST", "/keys/one", "")
	call(t, h, "POST", "/keys/one/use", "")
	old := token("shop-api")
	if got := verify(old); got != http.StatusOK {
		t.Errorf("a fresh token: status %d", got)
	}
	if got := verify(token("print-api")); got != http.StatusUnauthorized {
		t.Errorf("a token for another service: status %d", got)
	}

	call(t, h, "POST", "/keys/two", "")
	if status, _ := call(t, h, "POST", "/keys/two", ""); status != http.StatusConflict {
		t.Errorf("the same name twice: status %d", status)
	}
	if status, _ := call(t, h, "POST", "/keys/three/use", ""); status != http.StatusNotFound {
		t.Errorf("a key that does not exist: status %d", status)
	}
	call(t, h, "POST", "/keys/two/use", "")
	if got := verify(old); got != http.StatusOK {
		t.Errorf("the old token after the change: status %d", got)
	}
	call(t, h, "DELETE", "/keys/one", "")
	if _, list := call(t, h, "GET", "/.well-known/jwks.json", ""); len(list["keys"].([]any)) != 1 {
		t.Errorf("one key should be left: %v", list)
	}
	if status, _ := call(t, h, "POST", "/verify", "not JSON"); status != http.StatusBadRequest {
		t.Errorf("not JSON: status %d", status)
	}
}
