/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built
   (src/lib/live/code.ts), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of exactly one line, in order. A line that is missing or not unique stops the build. */
const F = 'pkg/flags/';
export const CODE = {
  on: { file: F + 'client.go', after: 'func (c *Client) On(', lines: ['func (c *Client) On(', 'flag, known := c.Flag(name)', 'return known && c.decide(flag, user)', '}'] },
  everybody: { file: F + 'v0.go', after: 'func Everybody(', lines: ['func Everybody(', 'return flag.On', '}'] },
  poll: { file: F + 'v0.go', after: 'func (c *Client) Poll(', lines: ['for {', 'if err := c.Refresh(ctx);', 'log.Printf(', '}', 'select {', 'case <-time.After(every):', 'case <-ctx.Done():', 'return', '}', '}'] },
  do: { file: F + 'store.go', after: 'func (s *Store) do(', lines: ['s.log = append(s.log, change)', 'apply(s.flags, change)', 's.tell(change)', 'return nil', '}'] },
  for: { file: F + 'v1.go', after: 'func For(', lines: ['func For(', 'for _, rule := range flag.Rules {', 'if rule.fits(flag.Name, user) {', 'return rule.On', '}', '}', 'return flag.On', '}'] },
  fits: { file: F + 'v1.go', after: 'func (r Rule) fits(', lines: ['case len(r.Users) > 0:', 'return slices.Contains(r.Users, user.ID)', 'case user.ID == "":', 'return false', 'default:', 'return Seat(user.ID, flag) < r.Percent', '}'] },
  seat: { file: F + 'v1.go', after: 'func Seat(', lines: ['func Seat(', 'sum := sha256.Sum256(', 'number := binary.BigEndian.Uint64(sum[:8])', 'return int(number % 100)', '}'] },
  watch: { file: F + 'v2.go', after: 'func (s *Store) Watch(', lines: ['func (s *Store) Watch(', 's.mu.Lock()', 'defer s.mu.Unlock()', 'line = make(chan Change, waiting)', 's.lines[line] = true', 'return sorted(s.flags), line', '}'] },
  tell: { file: F + 'v2.go', after: 'func (s *Store) tell(', lines: ['func (s *Store) tell(', 'for line := range s.lines {', 'select {', 'case line <- change:', 'default:', 's.hangUp(line)', '}', '}'] },
  hear: { file: F + 'v2.go', after: 'func (c *Client) hear(', lines: ['quiet := time.AfterFunc(c.patience, cancel)', 'defer quiet.Stop()', 'res, err := c.get(ctx, "/flags/stream")', 'for lines.Scan() {', 'quiet.Reset(c.patience)'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
const ON = ['on', 'Ask the app\'s own copy'], POLL = ['poll', 'Ask the server again and again'], FOR = ['for', 'The first rule that fits'], FITS = ['fits', 'Is this person in?'], SEAT = ['seat', 'Work out the seat'];
export const PIECES = [
  [ON, ['everybody', 'On or off for everybody'], POLL, ['do', 'The server takes a change']],
  [FOR, FITS, SEAT, POLL],
  [['watch', 'Open a line'], ['tell', 'Send the news down every line'], ['hear', 'Listen, and count the silence'], FITS, ON],
];
