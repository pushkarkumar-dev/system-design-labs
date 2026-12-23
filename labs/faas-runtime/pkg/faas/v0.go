package faas

import "context"

// v0 opens a new room for every call, and closes it afterwards. Nobody can see
// what somebody else has left behind. But every caller waits for Init.
func (r *Runtime) newRoomEveryTime(ctx context.Context, input string) (string, error) {
	room, err := r.open()
	if err != nil {
		return "", err
	}
	defer room.Close()
	return r.do(ctx, room, input)
}
