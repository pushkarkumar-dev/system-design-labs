package faas

import (
	"context"
	"time"
)

// v1 keeps a room open after a call. The next call finds it ready.
//
// A room takes one call at a time, so in a crowd everybody needs a room. With
// three rooms open and ten calls at the same moment, seven wait for a new one.
// And when nobody calls for a while, all rooms are closed again.
func (r *Runtime) useRoomsAgain(ctx context.Context, input string) (string, error) {
	room := r.takeFree()
	if room == nil {
		var err error
		if room, err = r.open(); err != nil {
			return "", err
		}
	}
	output, err := r.do(ctx, room, input)
	if err != nil {
		room.Close() // who knows what is still going on in there
		return "", err
	}
	r.giveBack(room)
	return output, nil
}

// takeFree takes a free room out of the list, so that nobody else gets it. It is
// nil when there is none.
func (r *Runtime) takeFree() Room {
	r.mu.Lock()
	defer r.mu.Unlock()
	last := len(r.free) - 1
	if last < 0 {
		return nil
	}
	room := r.free[last].Room
	r.free = r.free[:last]
	r.stats.Warm++
	return room
}

func (r *Runtime) giveBack(room Room) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.free = append(r.free, waiting{room, time.Now()})
	time.AfterFunc(r.Keep, r.closeOld)
}

// closeOld closes the rooms that nobody has used for a while. They are at the
// front, because takeFree uses the end of the list.
func (r *Runtime) closeOld() {
	r.mu.Lock()
	defer r.mu.Unlock()
	for len(r.free) > 0 && time.Since(r.free[0].since) >= r.Keep {
		r.free[0].Close()
		r.free = r.free[1:]
	}
}
