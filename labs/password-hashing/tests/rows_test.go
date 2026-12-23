// The rows that the page of this lab shows are real rows of this package. They are made once with
//
//	PAGE_ROWS=1 go test -run TestMakeTheRowsOfThePage ./tests/
//
// and TestTheRowsOfThePageOpen checks on every run that each of them still opens with its password.
package page_test

import (
	"encoding/json"
	"os"
	"runtime"
	"strings"
	"testing"
	"time"

	"dev.pushkar/password-hashing/pkg/passwords"
)

const rowsFile = "../../../src/live/labs/password-hashing/rows.js"

// Ten invented users. Six of them chose a popular password, two of these the same one.
var users = map[string]string{
	"ana": "sunshine", "ben": "sunshine", "cleo": "123456", "dan": "qwerty", "eva": "letmein",
	"finn": "football", "gus": "paper lamp river seven", "hana": "nine green spoons",
	"ivo": "w8#Lk2!vQz", "jil": "my cat eats clocks",
}

// The two peppers of the page are written here on purpose: they protect nothing.
var peppers = map[int][]byte{
	1: []byte("pepper-one-of-the-page-not-a-secret"),
	2: []byte("pepper-two-of-the-page-not-a-secret"),
}

type rows struct {
	Made string                       `json:"made"`
	Rows map[string]map[string]string `json:"rows"` // v0, v1, v2, v3 and v3 with the new pepper
}

func hashers(t *testing.T) map[string]passwords.Hasher {
	t.Helper()
	first, err := passwords.NewPeppered(passwords.Recommended, map[int][]byte{1: peppers[1]})
	if err != nil {
		t.Fatal(err)
	}
	both, err := passwords.NewPeppered(passwords.Recommended, peppers)
	if err != nil {
		t.Fatal(err)
	}
	return map[string]passwords.Hasher{
		"v0": passwords.Fast{}, "v1": passwords.Bcrypt{Cost: 10}, "v2": passwords.Recommended,
		"v3": first, "new": both,
	}
}

func TestMakeTheRowsOfThePage(t *testing.T) {
	if os.Getenv("PAGE_ROWS") == "" {
		t.Skip("set PAGE_ROWS=1 to make the rows again")
	}
	out := rows{
		Made: "PAGE_ROWS=1 go test -run TestMakeTheRowsOfThePage ./tests/, " + runtime.GOOS + "/" +
			runtime.GOARCH + ", " + time.Now().Format("2006-01-02"),
		Rows: map[string]map[string]string{},
	}
	for name, hasher := range hashers(t) {
		out.Rows[name] = map[string]string{}
		for user, password := range users {
			row, err := hasher.Hash(password)
			if err != nil {
				t.Fatal(err)
			}
			out.Rows[name][user] = row
		}
	}
	made, err := json.Marshal(out.Made)
	if err != nil {
		t.Fatal(err)
	}
	text, err := json.MarshalIndent(out.Rows, "", " ")
	if err != nil {
		t.Fatal(err)
	}
	file := "// Real rows of labs/password-hashing, made by tests/rows_test.go. Every password is invented.\n" +
		"export const MADE = " + string(made) + ";\nexport const ROWS = " + string(text) + ";\n"
	if err := os.WriteFile(rowsFile, []byte(file), 0o644); err != nil {
		t.Fatal(err)
	}
}

func readRows(t *testing.T) rows {
	t.Helper()
	text, err := os.ReadFile(rowsFile)
	if err != nil {
		t.Fatal(err)
	}
	var out rows
	_, body, found := strings.Cut(string(text), "export const ROWS = ")
	if !found {
		t.Fatal("rows.js has no ROWS")
	}
	if err := json.Unmarshal([]byte(strings.TrimSuffix(strings.TrimSpace(body), ";")), &out.Rows); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestTheRowsOfThePageOpen(t *testing.T) {
	page := readRows(t).Rows
	for name, hasher := range hashers(t) {
		if len(page[name]) != len(users) {
			t.Fatalf("%s: %d rows, want %d", name, len(page[name]), len(users))
		}
		for user, password := range users {
			if !hasher.Check(password, page[name][user]) {
				t.Errorf("%s: the row of %s does not open with the password", name, user)
			}
		}
	}
}
