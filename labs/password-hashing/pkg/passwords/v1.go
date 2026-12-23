package passwords

import "golang.org/x/crypto/bcrypt"

// Bcrypt is v1. It puts a salt into every row: random letters that everybody may read. The same
// password now looks different in every row, so the thief has to try each user alone.
// And it is slow on purpose. The cost says how slow: one more doubles the work.
//
// Its problem: a try needs only 4 KiB of memory, so a graphics card runs very many side by side.
// It also reads only 72 bytes of a password.
type Bcrypt struct {
	Cost int
}

func (b Bcrypt) Hash(password string) (string, error) {
	row, err := bcrypt.GenerateFromPassword( // with a new salt every time
		[]byte(password), b.Cost)
	return string(row), err
}

func (b Bcrypt) Check(password, row string) bool {
	err := bcrypt.CompareHashAndPassword(
		[]byte(row), []byte(password))
	return err == nil
}

// Old: the row says which cost it was made with. So old rows still open when you raise the cost.
func (b Bcrypt) Old(row string) bool {
	cost, err := bcrypt.Cost([]byte(row))
	return err != nil || cost != b.Cost
}
