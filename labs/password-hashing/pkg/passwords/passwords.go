// Package passwords keeps passwords in four ways. What changes is the row in the table of users,
// and with it the work of a thief who has stolen the table:
//
//	v0  a fast hash: one try tests every user at once
//	v1  bcrypt: every row has its own salt, and every try is slow
//	v2  Argon2id: every try also needs its own big block of memory
//	v3  a pepper: a second secret, which is not in the table
//
// Your server computes one hash for each login, the thief one for each try. That is the whole
// idea: make a hash that you can afford once, and nobody can afford a billion times.
//
// table.go is the login itself. line.go is about the other side of "slow": your own server.
package passwords

import "crypto/subtle"

// Hasher is what the four versions have in common.
type Hasher interface {
	// Hash makes a new row for this password.
	Hash(password string) (string, error)
	// Check says whether the password fits the row.
	Check(password, row string) bool
	// Old says that today's settings would give another kind of row.
	Old(row string) bool
}

// same compares every byte, also after the first wrong one. The time tells the thief nothing.
func same(a, b []byte) bool {
	return subtle.ConstantTimeCompare(a, b) == 1
}
