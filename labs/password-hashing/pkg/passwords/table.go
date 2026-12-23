package passwords

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"maps"
	"os"
	"sync"
)

var ErrTaken = errors.New("this name is taken")

// Table is the list of users: a name and a row for each. It is the thing that gets stolen.
type Table struct {
	hasher Hasher
	nobody string // a row that no password fits
	file   string // empty: only in memory

	mu   sync.Mutex
	rows map[string]string
}

// OpenTable reads the table from a file, if there is one. Without a name it stays in memory.
func OpenTable(file string, hasher Hasher) (*Table, error) {
	t := &Table{hasher: hasher, file: file, rows: map[string]string{}}
	text, err := os.ReadFile(file)
	if err == nil {
		err = json.Unmarshal(text, &t.rows)
	}
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	number := make([]byte, 32)
	if _, err := rand.Read(number); err != nil {
		return nil, err
	}
	t.nobody, err = hasher.Hash(hex.EncodeToString(number))
	return t, err
}

func (t *Table) SignUp(name, password string) error {
	row, err := t.hasher.Hash(password)
	if err != nil {
		return err
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	if _, taken := t.rows[name]; taken {
		return ErrTaken
	}
	return t.store(name, row)
}

func (t *Table) LogIn(name, password string) bool {
	row, known := t.row(name)
	if !known {
		row = t.nobody // as much work as for a real user, or the time would tell who has an account
	}
	fits := t.hasher.Check(password, row)
	if !fits || !known {
		return false
	}
	if t.hasher.Old(row) {
		t.renew(name, password)
	}
	return true
}

// renew makes the row again with today's settings. This is the only moment for it: the table
// doesn't know the password, and Ana has just typed it. If it goes wrong, the old row stays.
func (t *Table) renew(name, password string) {
	row, err := t.hasher.Hash(password)
	if err != nil {
		return
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	t.store(name, row)
}

func (t *Table) row(name string) (row string, known bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	row, known = t.rows[name]
	return row, known
}

// Rows is a copy of the table: what a thief gets.
func (t *Table) Rows() map[string]string {
	t.mu.Lock()
	defer t.mu.Unlock()
	return maps.Clone(t.rows)
}

// Old counts the rows that still need old settings. At zero, the old pepper can go.
func (t *Table) Old() int {
	count := 0
	for _, row := range t.Rows() {
		if t.hasher.Old(row) {
			count++
		}
	}
	return count
}

// store writes a new file next to the old one and then changes their names. If the program stops
// halfway, the old table is still there.
func (t *Table) store(name, row string) error {
	rows := maps.Clone(t.rows)
	rows[name] = row
	if t.file != "" {
		text, err := json.MarshalIndent(rows, "", "  ")
		if err != nil {
			return err
		}
		if err := os.WriteFile(t.file+".new", append(text, '\n'), 0o600); err != nil {
			return err
		}
		if err := os.Rename(t.file+".new", t.file); err != nil {
			return err
		}
	}
	t.rows = rows
	return nil
}
