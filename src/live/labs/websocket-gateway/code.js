/* Which lines of the lab the page shows. They are read from the Go files when the site is built (src/lib/live/code.mjs).
   `after` says where to start, each entry of `lines` is a piece of exactly one line, in order. */
export const CODE = {
  'v0-say': { file: 'pkg/v0/v0.go', after: 'func (r *Room) Say(', lines: ['r.mu.Lock()', 'defer r.mu.Unlock()', 'r.tell(chat.Message(user, text))'] },
  'v0-tell': { file: 'pkg/v0/v0.go', after: 'func (r *Room) tell(', lines: ['for _, m := range r.members {', 'm.conn.Write(event)', '}'] },
  'v1-tell': { file: 'pkg/v1/v1.go', after: 'func (r *Room) tell(', lines: ['for _, m := range r.members {', 'select {', 'case m.Queue <- event:', 'default:', 'm.missed++', '}', '}'] },
  'v1-send': { file: 'pkg/v1/v1.go', after: 'func send(', lines: ['for event := range queue {', 'err := conn.Write(event)', 'if err != nil {', 'return', '}', '}'] },
  'v1-serve': { file: 'pkg/v1/v1.go', after: 'func (g *Gateway) ServeHTTP(', lines: ['me := NewMember(ask.Get("user"))', 'go send(conn, me.Queue)', 'room.Join(me)', 'defer room.Leave(me)', 'text, err := conn.Read()', 'room.Say(me.User, text)'] },
  'v2-deaf': { file: 'pkg/v2/v2.go', after: 'func (g *Gateway) ServeHTTP(', lines: ['conn, err := ws.Upgrade(w, r)', 'if err != nil {', 'return', '}', 'conn.HangUpAfter(g.PingEvery + g.PongWait)'] },
  'v2-send': { file: 'pkg/v2/v2.go', after: 'func (g *Gateway) send(', lines: ['clock := time.NewTicker(g.PingEvery)', 'select {', 'case event, open := <-queue:', 'err = conn.Write(event)', 'case <-clock.C:', 'err = conn.Ping()'] },
  'v2-clock': { file: 'pkg/ws/conn.go', after: 'func (c *Conn) read()', lines: ['if c.silence > 0 {', 'c.conn.SetDeadline(time.Now().Add(c.silence))', '}', 'f, err := ReadFrame(c.in)'] },
  'v3-say': { file: 'pkg/v3/v3.go', after: 'func (r *Room) Say(', lines: ['r.last++', 'event := chat.Event{', 'r.history = append(r.history, event)', 'if len(r.history) > History {', 'r.history = r.history[1:]', '}', 'r.tell(event)'] },
  'v3-join': { file: 'pkg/v3/v3.go', after: 'func (r *Room) Join(', lines: ['for _, event := range r.history {', 'if event.Number > seen {', 'm.queue <- event.Bytes()', 'i := slices.IndexFunc(r.members, m.samePhone)', 'r.members[i].conn.Close()', 'r.members[i] = m'] },
  'v3-const': { file: 'pkg/v3/v3.go', after: 'const (', lines: ['History = 100', 'KeepEmpty = TokenLife', ')'] },
  'v3-serve': { file: 'pkg/v3/v3.go', after: 'func (g *Gateway) ServeHTTP(', lines: ['pass, seen, err := g.who(r)', 'conn.HangUpAfter(g.PingEvery + g.PongWait)', 'me.queue <- g.token(pass)', 'go g.send(me)', 'room := g.enter(me, seen)'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-say', 'Somebody says something'], ['v0-tell', 'Carry it to one phone after the other']],
  [['v1-tell', 'Drop a copy into every queue'], ['v1-send', 'Every phone empties its own queue'], ['v1-serve', 'One goroutine for every phone']],
  [['v2-send', 'Now and then: are you there?'], ['v2-deaf', 'Hang up after 40 s of silence'], ['v2-clock', 'Every frame is a sign of life']],
  [['v3-say', 'Give it a number, keep it'], ['v3-join', 'Bring back what was missed'], ['v3-serve', 'The door of v3'], ['v3-const', 'How much the shelf holds']],
];
