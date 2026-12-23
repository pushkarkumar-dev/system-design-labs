package faas

import "io"

// v3 lets the function speak between the photo and the first call. There it can
// choose a new random number, or open a new connection. What must be different
// in every room belongs into Function.Restored.
func fromPhotoFresh(f Function, photo io.Reader) (*State, error) {
	state, err := fromPhoto(photo)
	if err != nil {
		return nil, err
	}
	if f.Restored != nil {
		f.Restored(state)
	}
	return state, nil
}
