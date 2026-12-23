package passwords

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
)

// Peppered is v3. The pepper is a secret of the server, and it is not in the table. It gets mixed
// into every password before the slow hash. With the table alone, a thief can't even find out
// whether "123456" is right.
//
// He mustn't find it next to the table: a pepper in the same backup protects nobody.
type Peppered struct {
	inner   Hasher
	peppers map[int][]byte // every row says which one it needs
	current int            // the one for new rows
}

// NewPeppered takes numbered peppers. New rows get the highest one. The others stay for old rows.
func NewPeppered(inner Hasher, peppers map[int][]byte) (Peppered, error) {
	p := Peppered{inner: inner, peppers: peppers}
	for number, pepper := range peppers {
		if len(pepper) < 32 {
			return p, fmt.Errorf("pepper %d has %d bytes, it needs at least 32 random ones", number, len(pepper))
		}
		p.current = max(p.current, number)
	}
	if p.current < 1 {
		return p, errors.New("no pepper")
	}
	return p, nil
}

func (p Peppered) Hash(password string) (string, error) {
	mixed := mix(password, p.peppers[p.current])
	row, err := p.inner.Hash(mixed)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("{pepper%d}%s", p.current, row), nil
}

func (p Peppered) Check(password, row string) bool {
	number, inner := cut(row)
	if number == 0 { // a row from the time before the pepper
		return p.inner.Check(password, inner)
	}
	pepper, there := p.peppers[number]
	if !there {
		return false
	}
	return p.inner.Check(mix(password, pepper), inner)
}

// Knows says whether the pepper of this row is still here. If not, its user can't log in any more.
func (p Peppered) Knows(row string) bool {
	number, _ := cut(row)
	return number == 0 || p.peppers[number] != nil
}

// Old: the row has an older pepper, or the settings inside are old.
func (p Peppered) Old(row string) bool {
	number, inner := cut(row)
	return number != p.current || p.inner.Old(inner)
}

// mix makes 44 letters out of every password, long or short. Don't write the pepper behind the
// password instead: bcrypt reads 72 bytes, and behind a long password it would never see it.
func mix(password string, pepper []byte) string {
	mac := hmac.New(sha256.New, pepper)
	mac.Write([]byte(password))
	return base64.StdEncoding.EncodeToString(mac.Sum(nil))
}

// cut splits {pepper1}$argon2id$... into 1 and the rest. A row without a pepper has the number 0.
func cut(row string) (number int, inner string) {
	front, inner, marked := strings.Cut(row, "}")
	if !marked {
		return 0, row
	}
	fmt.Sscanf(front, "{pepper%d", &number)
	return number, inner
}
