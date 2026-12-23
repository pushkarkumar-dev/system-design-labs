// Does the page of this lab say what the code does? page_cases.txt is written by the simulation of
// the page. Here the real code gets the same users, the same guesses and the same logins.
//
// Argon2id runs with small settings here, so that the counting takes a second and not a minute. It
// is the same code, and rows_test.go opens the rows of the page with the real settings.
package page_test

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strconv"
	"strings"
	"testing"
	"time"

	"golang.org/x/crypto/bcrypt"

	"dev.pushkar/password-hashing/pkg/passwords"
)

var small = passwords.Argon2id{Memory: 64, Passes: 1, Lanes: 1}

// counted is a Hasher that counts the hashes it computes, for Hash and for Check.
type counted struct {
	passwords.Hasher
	hashes *int
}

func (c counted) Hash(password string) (string, error) {
	*c.hashes++
	return c.Hasher.Hash(password)
}

func (c counted) Check(password, row string) bool {
	// A row whose pepper is gone is refused without a hash.
	if p, ok := c.Hasher.(passwords.Peppered); !ok || p.Knows(row) {
		*c.hashes++
	}
	return c.Hasher.Check(password, row)
}

// hasher is version v of the page. both: pepper 2 is there too and new rows get it.
func hasher(t *testing.T, v int, both bool) passwords.Hasher {
	t.Helper()
	switch v {
	case 0:
		return passwords.Fast{}
	case 1:
		return passwords.Bcrypt{Cost: bcrypt.MinCost}
	case 2:
		return small
	}
	set := map[int][]byte{1: peppers[1]}
	if both {
		set[2] = peppers[2]
	}
	p, err := passwords.NewPeppered(small, set)
	if err != nil {
		t.Fatal(err)
	}
	return p
}

// table holds a row for every user of the page, made by version v with pepper 1.
func table(t *testing.T, v int) map[string]string {
	t.Helper()
	rows := map[string]string{}
	for name, password := range users {
		row, err := hasher(t, v, false).Hash(password)
		if err != nil {
			t.Fatal(err)
		}
		rows[name] = row
	}
	return rows
}

func open(t *testing.T, rows map[string]string, h passwords.Hasher) *passwords.Table {
	t.Helper()
	text, err := json.Marshal(rows)
	if err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(t.TempDir(), "users.json")
	if err := os.WriteFile(file, text, 0o600); err != nil {
		t.Fatal(err)
	}
	out, err := passwords.OpenTable(file, h)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func pairs(found map[string]string) string {
	var out []string
	for name, word := range found {
		out = append(out, name+"="+word)
	}
	sort.Strings(out)
	if len(out) == 0 {
		return "-"
	}
	return strings.Join(out, ",")
}

// atOnce asks a Line for many checks and says how many of them run at the same time.
func atOnce(t *testing.T, places, people int) int {
	t.Helper()
	entered, leave, done := make(chan struct{}, people), make(chan struct{}), make(chan struct{}, people)
	line := passwords.NewLine(held{entered: entered, leave: leave}, places)
	for range people {
		go func() {
			line.Check("password", "row")
			done <- struct{}{}
		}()
	}
	running := 0
	for {
		select {
		case <-entered:
			running++
			continue
		case <-time.After(50 * time.Millisecond):
		}
		break
	}
	close(leave)
	for range people {
		<-done
	}
	return running
}

// held is a Hasher whose Check stays inside until it may leave.
type held struct {
	passwords.Hasher
	entered, leave chan struct{}
}

func (h held) Check(string, string) bool {
	h.entered <- struct{}{}
	<-h.leave
	return true
}

func TestThePageSaysWhatTheCodeDoes(t *testing.T) {
	text, err := os.ReadFile("page_cases.txt")
	if err != nil {
		t.Fatal(err)
	}
	number := func(s string) int {
		n, err := strconv.Atoi(s)
		if err != nil {
			t.Fatal(err)
		}
		return n
	}
	var (
		logins  *passwords.Table
		version = -1
		count   int
		seen    = map[string]int{}
		members = 0
	)
	for _, line := range strings.Split(string(text), "\n") {
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		f := strings.Split(line, "|")
		seen[f[0]]++
		switch f[0] {
		case "popular":
			if want := strings.Join(passwords.Popular, ","); f[1] != want {
				t.Errorf("the list of the page is %s, the list of the code is %s", f[1], want)
			}
		case "user":
			members++
			if users[f[1]] != f[2] {
				t.Errorf("%s: the page has the password %q", f[1], f[2])
			}
		case "memory":
			// bcrypt: the state of Blowfish is about 4 KiB. Argon2id: what the settings say.
			if got := int(passwords.Recommended.Memory) * 1024; number(f[2]) != got {
				t.Errorf("Argon2id: the page says %s bytes, the code takes %d", f[2], got)
			}
			if number(f[1]) != 4096 {
				t.Errorf("bcrypt: the page says %s bytes", f[1])
			}
		case "crack":
			v := number(f[1])
			rows := table(t, v)
			var found map[string]string
			var n int
			if v == 0 {
				found, n = passwords.CrackTogether(rows, passwords.Popular)
			} else {
				h := hasher(t, v, false)
				if v == 3 && f[2] == "table" { // the thief has no pepper, only the slow hash
					h = small
					for name, row := range rows {
						rows[name] = row[strings.Index(row, "}")+1:]
					}
				}
				found, n = passwords.Crack(rows, passwords.Popular, h)
			}
			if n != number(f[3]) || pairs(found) != f[4] {
				t.Errorf("v%d, %s: %d hashes, found %s. The page says %s hashes, found %s", v, f[2], n, pairs(found), f[3], f[4])
			}
		case "login":
			if v := number(f[1]); v != version {
				version = v
				logins = open(t, table(t, v), counted{hasher(t, v, true), &count})
			}
			count = 0
			ok := logins.LogIn(f[2], f[3])
			if want := f[4] == "in"; ok != want || count != number(f[5]) {
				t.Errorf("v%s, %s with %q: in %v after %d hashes. The page says %s after %s", f[1], f[2], f[3], ok, count, f[4], f[5])
			}
		case "retire":
			rows := table(t, 3)
			before := open(t, rows, hasher(t, 3, true))
			for _, name := range strings.Split(f[1], ",") {
				if name != "-" && !before.LogIn(name, users[name]) {
					t.Fatalf("%s could not log in before", name)
				}
			}
			only2, err := passwords.NewPeppered(small, map[int][]byte{2: peppers[2]})
			if err != nil {
				t.Fatal(err)
			}
			after := open(t, before.Rows(), only2)
			var locked []string
			for name, password := range users {
				if !after.LogIn(name, password) {
					locked = append(locked, name)
				}
			}
			slices.Sort(locked)
			if got := strings.Join(locked, ","); got != strings.TrimPrefix(f[2], "-") {
				t.Errorf("after the logins of %s: locked out %q, the page says %q", f[1], got, f[2])
			}
		case "crowd":
			places, people := number(f[1]), number(f[2])
			running := atOnce(t, places, people)
			memory := running * int(passwords.Recommended.Memory) * 1024
			if running != number(f[3]) || fmt.Sprint(memory) != f[4] {
				t.Errorf("%d places: %d at once, %d bytes. The page says %s and %s", places, running, memory, f[3], f[4])
			}
		default:
			t.Fatalf("what is this line? %s", line)
		}
	}
	want := map[string]int{"popular": 1, "memory": 1, "crack": 5, "login": 16, "retire": 4, "crowd": 4}
	for kind, n := range want {
		if seen[kind] != n {
			t.Errorf("%d lines of %s, want %d", seen[kind], kind, n)
		}
	}
	if members != len(users) {
		t.Errorf("%d users on the page, want %d", members, len(users))
	}
}
