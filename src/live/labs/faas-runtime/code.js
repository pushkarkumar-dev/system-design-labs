/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of one line, in order. A line that is missing stops the build. */
export const CODE = {
  v0: { file: 'pkg/faas/v0.go', after: 'func (r *Runtime) newRoomEveryTime(', lines: ['room, err := r.open()', 'if err != nil {', 'return "", err', '}', 'defer room.Close()', 'return r.do(ctx, room, input)'] },
  init: { file: 'pkg/faas/example.go', after: 'Init: func() *State {', lines: ['prime := make([]byte, limit+1)', 'for n := 2; n <= limit; n++ {', 'if isPrime(n) {', 'prime[n] = 1', '}', '}', 'return &State{Prime: prime, Random: newRandom()}'] },
  v1: { file: 'pkg/faas/v1.go', after: 'func (r *Runtime) useRoomsAgain(', lines: ['room := r.takeFree()', 'if room == nil {', 'if room, err = r.open(); err != nil {', 'return "", err', '}', '}', 'output, err := r.do(ctx, room, input)', 'r.giveBack(room)'] },
  take: { file: 'pkg/faas/v1.go', after: 'func (r *Runtime) takeFree(', lines: ['func (r *Runtime) takeFree() Room {', 'last := len(r.free) - 1', 'if last < 0 {', 'return nil', '}', 'room := r.free[last].Room', 'r.free = r.free[:last]', 'return room', '}'] },
  old: { file: 'pkg/faas/v1.go', after: 'func (r *Runtime) closeOld(', lines: ['for len(r.free) > 0 && time.Since(r.free[0].since) >= r.Keep {', 'r.free[0].Close()', 'r.free = r.free[1:]', '}'] },
  photo: { file: 'pkg/faas/v2.go', after: 'func takePhoto(', lines: ['func takePhoto(f Function, photo io.Writer) error {', 'state := f.Init()', 'return gob.NewEncoder(photo).Encode(state)', '}'] },
  unfold: { file: 'pkg/faas/v2.go', after: 'func fromPhoto(', lines: ['func fromPhoto(photo io.Reader) (*State, error) {', 'state := new(State)', 'err := gob.NewDecoder(photo).Decode(state)', 'return state, err', '}'] },
  fresh: { file: 'pkg/faas/v3.go', after: 'func fromPhotoFresh(', lines: ['state, err := fromPhoto(photo)', 'if err != nil {', 'return nil, err', '}', 'if f.Restored != nil {', 'f.Restored(state)', '}', 'return state, nil'] },
  again: { file: 'pkg/faas/example.go', after: 'Restored: func(s *State) {', lines: ['s.Random = newRandom()'] },
  use: { file: 'pkg/faas/v1.go', after: 'func (r *Runtime) useRoomsAgain(', lines: ['output, err := r.do(ctx, room, input)', 'if err != nil {', 'room.Close()', 'return "", err', '}', 'r.giveBack(room)'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0', 'For every call'], ['init', 'What a new room does first']],
  [['v1', 'For every call'], ['take', 'Is there a room without work?'], ['old', 'Close what nobody has used'], ['init', 'What a new room does first']],
  [['photo', 'Once, before the first call'], ['unfold', 'What a new room does first'], ['init', 'What is on the photo']],
  [['fresh', 'What a new room does first'], ['again', 'What has to be new in every room'], ['use', 'After the call']],
];
