package passwords

import (
	"crypto/sha256"
	"encoding/hex"
)

// Fast is v0: SHA-256. A good hash for files, and a bad one for passwords.
//
// Its problem: it was made to be fast, and the same password always gives the same row. A thief
// computes each guess once and looks for it in the whole table.
type Fast struct{}

func (Fast) Hash(password string) (string, error) {
	sum := sha256.Sum256([]byte(password))
	return hex.EncodeToString(sum[:]), nil
}

func (f Fast) Check(password, row string) bool {
	again, _ := f.Hash(password)
	return same([]byte(again), []byte(row))
}

func (Fast) Old(string) bool { return false } // it has no settings
