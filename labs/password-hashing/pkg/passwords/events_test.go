package passwords_test

import (
	"errors"
	"runtime"
	"strings"
	"testing"

	"dev.pushkar/password-hashing/pkg/passwords"
	"golang.org/x/crypto/bcrypt"
)

// Ten invented users. Six of them chose a popular password, two of these the same one.
var users = map[string]string{
	"ana": "sunshine", "ben": "sunshine", "cleo": "123456", "dan": "qwerty", "eva": "letmein", "finn": "football",
	"gus": "paper lamp river seven", "hana": "nine green spoons", "ivo": "w8#Lk2!vQz", "jil": "my cat eats clocks",
}

func versions(t *testing.T) []passwords.Hasher {
	return []passwords.Hasher{
		passwords.Fast{},
		quickBcrypt,
		quickArgon2,
		peppered(t, quickArgon2, map[int][]byte{1: pepper('a')}),
	}
}

func stolenTable(t *testing.T, h passwords.Hasher) map[string]string {
	t.Helper()
	table := open(t, "", h)
	for name, password := range users {
		signUp(t, table, name, password)
	}
	return table.Rows()
}

// The thief has the table and tries 20 popular passwords. How many users fall, and how many hashes
// does he compute for it?
func TestWhatAThiefFindsInTheTable(t *testing.T) {
	want := []struct{ found, hashes int }{
		{6, 20},  // one hash for each guess, for all users together
		{6, 128}, // every user alone, and every hash is slow
		{6, 128}, // the same, and every hash needs its own block of memory
		{0, 200}, // he can't tell a right guess from a wrong one
	}
	for i, h := range versions(t) {
		rows := stolenTable(t, h)
		var found map[string]string
		var hashes int
		switch i {
		case 0:
			found, hashes = passwords.CrackTogether(rows, passwords.Popular)
		case 1, 2:
			found, hashes = passwords.Crack(rows, passwords.Popular, h)
		case 3: // the pepper is not in the table, so he tries without it
			for name, row := range rows {
				rows[name] = strings.TrimPrefix(row, "{pepper1}")
			}
			found, hashes = passwords.Crack(rows, passwords.Popular, quickArgon2)
		}
		t.Logf("v%d: %d of %d users fall, %d hashes", i, len(found), len(users), hashes)
		if len(found) != want[i].found || hashes != want[i].hashes {
			t.Errorf("v%d: want %+v", i, want[i])
		}
		for name, password := range found {
			if users[name] != password {
				t.Errorf("v%d: %s has another password", i, name)
			}
		}
	}
}

// The thief also found the pepper, perhaps in the same backup. Then v3 is v2.
func TestAStolenPepperIsWorthNothing(t *testing.T) {
	h := versions(t)[3]
	found, hashes := passwords.Crack(stolenTable(t, h), passwords.Popular, h)
	if len(found) != 6 || hashes != 128 {
		t.Errorf("%d users, %d hashes, want 6 and 128", len(found), hashes)
	}
}

// A try is only cheap when many of them fit side by side. Go counts the memory for us.
func TestHowMuchMemoryOneTryNeeds(t *testing.T) {
	const kib, mib = 1 << 10, 1 << 20
	for i, v := range []struct {
		h           passwords.Hasher
		least, most uint64
	}{
		{passwords.Fast{}, 0, 1 * kib},
		{passwords.Bcrypt{Cost: 10}, 4 * kib, 8 * kib},
		{passwords.Recommended, 64 * mib, 65 * mib},
		{peppered(t, passwords.Recommended, map[int][]byte{1: pepper('a')}), 64 * mib, 65 * mib},
	} {
		row := hash(t, v.h, "sunshine")
		var before, after runtime.MemStats
		runtime.ReadMemStats(&before)
		v.h.Check("a guess", row)
		runtime.ReadMemStats(&after)
		used := after.TotalAlloc - before.TotalAlloc
		t.Logf("v%d: %d bytes", i, used)
		if used < v.least || used > v.most {
			t.Errorf("v%d: one try takes %d bytes, want %d to %d", i, used, v.least, v.most)
		}
	}
}

// Ana and Ben have the same password. Can everybody see it?
func TestTwoUsersWithTheSamePassword(t *testing.T) {
	for i, h := range versions(t) {
		rows := stolenTable(t, h)
		equal := rows["ana"] == rows["ben"]
		t.Logf("v%d: equal rows: %v", i, equal)
		if equal != (i == 0) {
			t.Errorf("v%d: equal rows: %v", i, equal)
		}
	}
}

func TestAPassphraseOf80Letters(t *testing.T) {
	for i, h := range versions(t) {
		_, err := h.Hash(strings.Repeat("eight ab", 10))
		t.Logf("v%d: %v", i, err)
		if errors.Is(err, bcrypt.ErrPasswordTooLong) != (i == 1) {
			t.Errorf("v%d: got %v", i, err)
		}
	}
}
