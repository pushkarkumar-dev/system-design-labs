package v2

import (
	"errors"
	"fmt"
	"sync"
)

// ErrOldToken means that somebody else has had the lock in the meantime.
var ErrOldToken = errors.New("this token is too old")

// Database checks the token of everybody who comes.
//
// In a real database, the newest token is a column in the row that it guards:
//
//	UPDATE account SET balance = 70, token = 34 WHERE id = 1 AND token <= 34
//
// When this changes no row, the token was too old.
type Database struct {
	mu     sync.Mutex
	values map[string]int
	newest map[string]int64 // for every key: the highest token that was here
}

func NewDatabase() *Database {
	return &Database{values: map[string]int{}, newest: map[string]int64{}}
}

// check turns away a token that is smaller than one that was here before.
func (d *Database) check(key string, token int64) error {
	if token < d.newest[key] {
		return fmt.Errorf("%w: it is %d, and %d was here already", ErrOldToken, token, d.newest[key])
	}
	d.newest[key] = token
	return nil
}

func (d *Database) Save(key string, value int, token int64) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	if err := d.check(key, token); err != nil {
		return err
	}
	d.values[key] = value
	return nil
}

// Read checks the token too. A worker reads the balance, takes something off
// and saves the rest. After it has read, no older worker may change the balance
// any more.
func (d *Database) Read(key string, token int64) (int, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if err := d.check(key, token); err != nil {
		return 0, err
	}
	return d.values[key], nil
}

// Value only looks, for a page that shows the balance. Never save something
// that was worked out from it.
func (d *Database) Value(key string) int {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.values[key]
}
