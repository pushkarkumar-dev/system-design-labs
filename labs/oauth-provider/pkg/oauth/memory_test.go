package oauth

import (
	"crypto/rand"
	"crypto/rsa"
	"testing"
	"time"
)

// Most people who start a login finish it, but not all. Their codes must not pile up.
func TestOldCodesAreForgotten(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	s := NewServer("https://login.example", key)
	s.Now = func() time.Time { return now }
	s.AddClient(Client{ID: "print-app", Redirects: []string{"https://print.example"}})
	v1 := V1{s}
	for range 60 * 60 { // for an hour, one login every second
		if _, err := v1.Authorize("alice", Ask{Client: "print-app", Redirect: "https://print.example"}); err != nil {
			t.Fatal(err)
		}
		now = now.Add(time.Second)
	}
	if most := 11 * 60; len(s.codes) > most {
		t.Errorf("%d codes in memory, want at most %d: ten minutes, and one until the next tidy-up", len(s.codes), most)
	}
}
