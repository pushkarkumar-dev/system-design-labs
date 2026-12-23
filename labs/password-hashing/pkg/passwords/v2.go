package passwords

import (
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"

	"golang.org/x/crypto/argon2"
)

// Argon2id is v2. A try has to fill a big block of memory and work through it several times. The
// thief can buy more computers, but every try that runs at the same time needs its own block.
//
// Its problem: the table alone is still enough to try "123456" for everybody. It only takes longer.
type Argon2id struct {
	Memory uint32 // in KiB
	Passes uint32 // how often it works through the memory
	Lanes  uint8  // how many processor cores can help with one hash
}

// Recommended is the second choice of RFC 9106: 64 MiB, three passes, four lanes.
var Recommended = Argon2id{
	Memory: 64 * 1024, // in KiB
	Passes: 3,
	Lanes:  4,
}

func (a Argon2id) Hash(password string) (string, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	hash := a.compute(password, salt)
	return a.write(salt, hash), nil
}

func (a Argon2id) Check(password, row string) bool {
	made, salt, hash, err := read(row)
	if err != nil {
		return false
	}
	again := made.compute(password, salt)
	return same(again, hash)
}

// Old: the row says which settings it was made with, like a row of bcrypt.
func (a Argon2id) Old(row string) bool {
	made, _, _, err := read(row)
	return err != nil || made != a
}

func (a Argon2id) compute(password string, salt []byte) []byte {
	return argon2.IDKey([]byte(password), salt,
		a.Passes, a.Memory, a.Lanes, hashLength)
}

const (
	hashLength = 32
	mostMemory = 1024 * 1024 // 1 GiB
)

var errRow = errors.New("not a row of Argon2id")

var b64 = base64.RawStdEncoding

// write makes a row that says everything about itself, like other Argon2 libraries do:
//
//	$argon2id$v=19$m=65536,t=3,p=4$salt$hash
func (a Argon2id) write(salt, hash []byte) string {
	return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s", argon2.Version,
		a.Memory, a.Passes, a.Lanes, b64.EncodeToString(salt), b64.EncodeToString(hash))
}

func read(row string) (a Argon2id, salt, hash []byte, err error) {
	part := strings.Split(row, "$")
	if len(part) != 6 || part[1] != "argon2id" || part[2] != fmt.Sprintf("v=%d", argon2.Version) {
		return a, nil, nil, errRow
	}
	_, err1 := fmt.Sscanf(part[3], "m=%d,t=%d,p=%d", &a.Memory, &a.Passes, &a.Lanes)
	salt, err2 := b64.DecodeString(part[4])
	hash, err3 := b64.DecodeString(part[5])
	if err := errors.Join(err1, err2, err3); err != nil {
		return a, nil, nil, err
	}
	// The argon2 package panics at 0 passes or 0 lanes, and a broken row could ask for more memory
	// than there is.
	if len(hash) != hashLength || a.Passes < 1 || a.Lanes < 1 || a.Memory > mostMemory {
		return a, nil, nil, errRow
	}
	return a, salt, hash, nil
}
