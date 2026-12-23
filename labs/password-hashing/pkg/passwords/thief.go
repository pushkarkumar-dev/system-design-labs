package passwords

// The thief of this lab has the table, knows which passwords many people choose, and only ever
// meets the tables in this folder.

// Popular are passwords that stand near the top of every list of leaked ones.
var Popular = []string{
	"123456", "password", "qwerty", "111111", "abc123",
	"dragon", "football", "monkey", "letmein", "iloveyou",
	"baseball", "master", "shadow", "sunshine", "princess",
	"welcome", "superman", "michael", "trustno1", "hello",
}

// CrackTogether works for rows without a salt. It computes each guess once and looks for it in
// the whole table. It counts how many hashes that takes.
func CrackTogether(rows map[string]string, guesses []string) (found map[string]string, hashes int) {
	found = map[string]string{}
	for _, guess := range guesses {
		hash, _ := Fast{}.Hash(guess)
		hashes++
		for name, row := range rows {
			if row == hash {
				found[name] = guess
			}
		}
	}
	return found, hashes
}

// Crack works for rows with a salt. The same guess gives another hash in every row, so the thief
// has to start again for each user.
func Crack(rows map[string]string, guesses []string, h Hasher) (found map[string]string, hashes int) {
	found = map[string]string{}
	for name, row := range rows {
		for _, guess := range guesses {
			hashes++
			if h.Check(guess, row) {
				found[name] = guess
				break
			}
		}
	}
	return found, hashes
}
