package passwords_test

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"dev.pushkar/password-hashing/pkg/passwords"
	"golang.org/x/crypto/bcrypt"
)

// Weak settings, so that the tests are quick. Never use them for real passwords.
var (
	quickBcrypt = passwords.Bcrypt{Cost: 4}
	quickArgon2 = passwords.Argon2id{Memory: 64, Passes: 1, Lanes: 1}
)

// pepper makes a test pepper: 32 times the same byte. A real one is random.
func pepper(b byte) []byte { return bytes.Repeat([]byte{b}, 32) }

func peppered(t *testing.T, inner passwords.Hasher, peppers map[int][]byte) passwords.Peppered {
	t.Helper()
	h, err := passwords.NewPeppered(inner, peppers)
	if err != nil {
		t.Fatal(err)
	}
	return h
}

func hash(t *testing.T, h passwords.Hasher, password string) string {
	t.Helper()
	row, err := h.Hash(password)
	if err != nil {
		t.Fatal(err)
	}
	return row
}

// What all four versions promise.
func TestTheRightPasswordOpensAndNoOtherDoes(t *testing.T) {
	for name, h := range map[string]passwords.Hasher{
		"v0": passwords.Fast{},
		"v1": quickBcrypt,
		"v2": quickArgon2,
		"v3": peppered(t, quickArgon2, map[int][]byte{1: pepper('a')}),
	} {
		row := hash(t, h, "correct horse battery staple")
		if !h.Check("correct horse battery staple", row) {
			t.Errorf("%s: the right password does not open", name)
		}
		for _, wrong := range []string{"", "correct horse", "Correct horse battery staple", row} {
			if h.Check(wrong, row) {
				t.Errorf("%s: %q opens", name, wrong)
			}
		}
		if h.Old(row) {
			t.Errorf("%s: a new row is old", name)
		}
		if h.Check("", "") || h.Check("x", "no row at all") {
			t.Errorf("%s: a broken row opens", name)
		}
	}
}

// --- v0 ---

func TestFastHashGivesTheSameRowEveryTime(t *testing.T) {
	if hash(t, passwords.Fast{}, "sunshine") != hash(t, passwords.Fast{}, "sunshine") {
		t.Error("v0 has no salt, so equal passwords should have equal rows")
	}
}

// --- v1: bcrypt ---

func TestBcryptRoundtrip(t *testing.T) {
	h := passwords.Bcrypt{Cost: 10}
	row := hash(t, h, "correct horse battery staple")
	if !strings.HasPrefix(row, "$2a$10$") {
		t.Errorf("the row should say how it was made, got %s", row)
	}
	if !h.Check("correct horse battery staple", row) {
		t.Error("the right password does not open")
	}
}

func TestBcryptWrongPassword(t *testing.T) {
	if quickBcrypt.Check("wrong", hash(t, quickBcrypt, "right")) {
		t.Error("a wrong password opens")
	}
}

func TestSaltMakesEveryRowDifferent(t *testing.T) {
	for _, h := range []passwords.Hasher{quickBcrypt, quickArgon2} {
		if hash(t, h, "sunshine") == hash(t, h, "sunshine") {
			t.Errorf("%T: two rows of the same password are equal", h)
		}
	}
}

func TestOldRowsStillOpenAfterTheCostWentUp(t *testing.T) {
	row := hash(t, passwords.Bcrypt{Cost: 4}, "sunshine")
	now := passwords.Bcrypt{Cost: 5}
	if !now.Check("sunshine", row) || !now.Old(row) {
		t.Error("a row with the old cost should still open, and be old")
	}
}

// bcrypt never looks at letter 73. Go refuses to make such a row, but it does not see the rest
// when it checks. Other libraries cut the password off without a word.
func TestBcryptReadsOnly72Bytes(t *testing.T) {
	long := strings.Repeat("a", 72)
	row := hash(t, quickBcrypt, long)
	if !quickBcrypt.Check(long+" and anything else", row) {
		t.Error("letter 73 should make no difference")
	}
	if _, err := quickBcrypt.Hash(long + "b"); !errors.Is(err, bcrypt.ErrPasswordTooLong) {
		t.Errorf("73 letters: got %v", err)
	}
}

// --- v2: Argon2id ---

func TestArgon2idEncodedFormat(t *testing.T) {
	row := hash(t, passwords.Recommended, "sunshine")
	if !strings.HasPrefix(row, "$argon2id$v=19$m=65536,t=3,p=4$") {
		t.Errorf("the row should say how it was made, got %s", row)
	}
	if !passwords.Recommended.Check("sunshine", row) {
		t.Error("the right password does not open")
	}
}

func TestNeedsRehashWhenParamsChange(t *testing.T) {
	row := hash(t, quickArgon2, "sunshine")
	for name, now := range map[string]passwords.Argon2id{
		"more memory": {Memory: 128, Passes: 1, Lanes: 1},
		"more passes": {Memory: 64, Passes: 2, Lanes: 1},
		"more lanes":  {Memory: 64, Passes: 1, Lanes: 2},
	} {
		if !now.Check("sunshine", row) || !now.Old(row) {
			t.Errorf("%s: the row should still open, and be old", name)
		}
	}
}

// Without the checks in read, the argon2 package panics at three of these rows.
func TestBrokenRowsOpenNothing(t *testing.T) {
	good := hash(t, quickArgon2, "sunshine")
	part := strings.Split(good, "$") // "", argon2id, v=19, m=64,t=1,p=1, salt, hash
	with := func(i int, text string) string {
		changed := append([]string{}, part...)
		changed[i] = text
		return strings.Join(changed, "$")
	}
	for name, row := range map[string]string{
		"no hash":           with(5, ""),
		"half a hash":       with(5, part[5][:20]),
		"no passes":         with(3, "m=64,t=0,p=1"),
		"no lanes":          with(3, "m=64,t=1,p=0"),
		"a lot of memory":   with(3, "m=4294967295,t=1,p=1"),
		"another version":   with(2, "v=16"),
		"another kind":      with(1, "argon2i"),
		"not base64":        with(4, "%%%"),
		"cut off":           good[:30],
		"one part too many": good + "$",
	} {
		if quickArgon2.Check("sunshine", row) || quickArgon2.Check("", row) {
			t.Errorf("%s: the row opens", name)
		}
		if !quickArgon2.Old(row) {
			t.Errorf("%s: a broken row should be made again", name)
		}
	}
}

// --- v3: the pepper ---

func TestArgon2idPepperMismatch(t *testing.T) {
	row := hash(t, peppered(t, quickArgon2, map[int][]byte{1: pepper('a')}), "sunshine")
	if !strings.HasPrefix(row, "{pepper1}$argon2id$") {
		t.Errorf("the row should say which pepper it needs, got %s", row)
	}
	if peppered(t, quickArgon2, map[int][]byte{1: pepper('b')}).Check("sunshine", row) {
		t.Error("the row opens with another pepper")
	}
	// The thief has the row and knows how v3 works, but not the pepper.
	if quickArgon2.Check("sunshine", strings.TrimPrefix(row, "{pepper1}")) {
		t.Error("the row opens without a pepper")
	}
}

// Java made this row for "sunshine", with pepper 1 = 32 times 'a'.
func TestARowFromJavaOpensHere(t *testing.T) {
	const row = "{pepper1}$argon2id$v=19$m=65536,t=3,p=4$3efh/ISCM2qgieNZrfcr/A$fra7gikNSz+jLqwpiJ/Wzuw7HcKZ4ty1aRXgeK5MjjU"
	h := peppered(t, passwords.Recommended, map[int][]byte{1: pepper('a')})
	if !h.Check("sunshine", row) || h.Check("Sunshine", row) || h.Old(row) {
		t.Error("both sides should make the same kind of row")
	}
}

func TestPepperRotationOldVersionStillVerifies(t *testing.T) {
	before := peppered(t, quickArgon2, map[int][]byte{1: pepper('a')})
	row := hash(t, before, "sunshine")

	both := peppered(t, quickArgon2, map[int][]byte{1: pepper('a'), 2: pepper('b')})
	if !both.Check("sunshine", row) || !both.Old(row) {
		t.Error("a row with the old pepper should still open, and be old")
	}
	fresh := hash(t, both, "sunshine")
	if !strings.HasPrefix(fresh, "{pepper2}") || !both.Check("sunshine", fresh) || both.Old(fresh) {
		t.Errorf("new rows should use the new pepper, got %s", fresh)
	}

	tooEarly := peppered(t, quickArgon2, map[int][]byte{2: pepper('b')})
	if tooEarly.Check("sunshine", row) || tooEarly.Knows(row) || !tooEarly.Knows(fresh) {
		t.Error("without its pepper the row can't open")
	}
}

// The day the pepper gets switched on: the table is full of rows without one.
func TestRowsFromBeforeThePepperStillOpen(t *testing.T) {
	row := hash(t, quickArgon2, "sunshine")
	h := peppered(t, quickArgon2, map[int][]byte{1: pepper('a')})
	if !h.Check("sunshine", row) || h.Check("wrong", row) {
		t.Error("the row should open like before")
	}
	if !h.Old(row) || !h.Knows(row) {
		t.Error("the row should get its pepper with the next login")
	}
}

// Written behind the password, the pepper would be out of sight for bcrypt here.
func TestPepperCountsBehindALongPasswordToo(t *testing.T) {
	long := strings.Repeat("correct horse battery staple ", 4)
	one := peppered(t, quickBcrypt, map[int][]byte{1: pepper('a')})
	two := peppered(t, quickBcrypt, map[int][]byte{1: pepper('b')})
	row := hash(t, one, long)
	if !one.Check(long, row) || two.Check(long, row) || one.Check(long+"!", row) {
		t.Error("every letter and the whole pepper have to count")
	}
}

func TestWithoutAGoodPepperNothingStarts(t *testing.T) {
	for name, peppers := range map[string]map[int][]byte{
		"none":      nil,
		"short":     {1: []byte("secret")},
		"empty":     {1: {}},
		"one short": {1: pepper('a'), 2: []byte("secret")},
		"no number": {0: pepper('a')},
	} {
		if _, err := passwords.NewPeppered(quickArgon2, peppers); err == nil {
			t.Errorf("%s: no error", name)
		}
	}
}

// --- the table ---

func open(t *testing.T, file string, h passwords.Hasher) *passwords.Table {
	t.Helper()
	table, err := passwords.OpenTable(file, h)
	if err != nil {
		t.Fatal(err)
	}
	return table
}

func signUp(t *testing.T, table *passwords.Table, name, password string) {
	t.Helper()
	if err := table.SignUp(name, password); err != nil {
		t.Fatal(err)
	}
}

func TestSignUpAndLogIn(t *testing.T) {
	table := open(t, "", quickArgon2)
	signUp(t, table, "ana", "sunshine")
	if !table.LogIn("ana", "sunshine") {
		t.Error("ana can't log in")
	}
	if table.LogIn("ana", "wrong") || table.LogIn("ben", "sunshine") || table.LogIn("", "") {
		t.Error("somebody got in who shouldn't")
	}
	if err := table.SignUp("ana", "my own"); !errors.Is(err, passwords.ErrTaken) || !table.LogIn("ana", "sunshine") {
		t.Errorf("nobody should take over ana's name, got %v", err)
	}
}

// counting counts how often it has to work.
type counting struct {
	passwords.Hasher
	checks int
}

func (c *counting) Check(password, row string) bool {
	c.checks++
	return c.Hasher.Check(password, row)
}

// A name that does not exist must cost as much as a real one. Otherwise the answer comes at once,
// and a stranger can find out who has an account here.
func TestAnUnknownNameIsAsMuchWorkAsAKnownOne(t *testing.T) {
	h := &counting{Hasher: quickArgon2}
	table := open(t, "", h)
	signUp(t, table, "ana", "sunshine")
	for _, name := range []string{"ana", "nobody"} {
		h.checks = 0
		if table.LogIn(name, "wrong") || h.checks != 1 {
			t.Errorf("%s: %d hashes, want 1", name, h.checks)
		}
	}
	if table.LogIn("nobody", "") {
		t.Error("the row of nobody opens")
	}
}

// The way to a new pepper: add it, wait for the logins, then remove the old one.
func TestALoginMovesTheRowToTheNewPepper(t *testing.T) {
	file := filepath.Join(t.TempDir(), "users.json")
	one, two := pepper('a'), pepper('b')
	table := open(t, file, peppered(t, quickArgon2, map[int][]byte{1: one}))
	signUp(t, table, "ana", "sunshine")
	signUp(t, table, "ben", "sunshine")

	table = open(t, file, peppered(t, quickArgon2, map[int][]byte{1: one, 2: two}))
	if table.Old() != 2 {
		t.Errorf("%d old rows, want 2", table.Old())
	}
	if table.LogIn("ana", "wrong"); table.Old() != 2 {
		t.Error("a wrong password must not change the row")
	}
	if !table.LogIn("ana", "sunshine") || table.Old() != 1 {
		t.Error("ana's login should have moved her row")
	}

	// Ben has not logged in since. Without the old pepper he is locked out.
	table = open(t, file, peppered(t, quickArgon2, map[int][]byte{2: two}))
	if !table.LogIn("ana", "sunshine") {
		t.Error("ana can't log in any more")
	}
	if table.LogIn("ben", "sunshine") {
		t.Error("ben's row needs the old pepper, so how did he get in?")
	}
}

func TestTheTableIsForItsOwnerOnly(t *testing.T) {
	file := filepath.Join(t.TempDir(), "users.json")
	signUp(t, open(t, file, quickArgon2), "ana", "sunshine")
	info, err := os.Stat(file)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Errorf("the file has the rights %o, want 600", info.Mode().Perm())
	}
	if text, _ := os.ReadFile(file); strings.Contains(string(text), "sunshine") {
		t.Error("the password stands in the file")
	}
	os.WriteFile(file, []byte("{broken"), 0o600)
	if _, err := passwords.OpenTable(file, quickArgon2); err == nil {
		t.Error("a broken table must not be taken for an empty one")
	}
}
