package faas

import (
	"encoding/gob"
	"io"
)

// v2 uses rooms again like v1, but a new room does not run Init. It begins with
// a photo: a copy of what a finished room had in its memory. The photo is taken
// once, before the first call. (A real one is a copy of the whole memory of the
// machine. Here it is a copy of the State.)
//
// So every new room is the same as all others. Did Init choose a random number,
// or open a connection? Then all rooms have the same one.
func takePhoto(f Function, photo io.Writer) error {
	state := f.Init()
	return gob.NewEncoder(photo).Encode(state)
}

// fromPhoto is how a new room begins in version 2.
func fromPhoto(photo io.Reader) (*State, error) {
	state := new(State)
	err := gob.NewDecoder(photo).Decode(state)
	return state, err
}
