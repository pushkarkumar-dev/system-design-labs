package faas

import (
	"math/rand/v2"
	"time"
)

// Function is what a customer brings.
type Function struct {
	Name     string
	MemoryMB int           // what a room may use. It is on the bill
	Timeout  time.Duration // a call that takes longer is stopped

	// Init runs when a room opens, before the first call. It returns everything
	// that Handle needs.
	Init func() *State

	// Handle runs for every call.
	Handle func(state *State, input string) string

	// Restored runs in a room that begins with a photo, before its first call.
	// Only version 3 calls it.
	Restored func(state *State)
}

// State is what a room keeps in its memory between two calls.
type State struct {
	Prime  []byte    // 1 for every number that is a prime
	Random *rand.PCG // where the ticket numbers come from
}
