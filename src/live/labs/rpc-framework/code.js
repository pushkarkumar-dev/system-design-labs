/* Which lines of the lab the page shows. They are read from the Go files when the site is built (src/lib/live/code.mjs).
   `after` says where to start, each entry of `lines` is a piece of exactly one line, in order. */
export const CODE = {
  'v0-ask': { file: 'pkg/v0/v0.go', after: 'func (w *Wire) Exchange(', lines: ['w.turn.Lock()', '_, err := w.conn.Write(request)', 'reply := make([]byte, bufferSize)', 'n, err := w.conn.Read(reply)', 'return reply[:n], err'] },
  'v0-serve': { file: 'pkg/v0/v0.go', after: 'func Serve(', lines: ['for {', 'n, err := conn.Read(buf)', 'reply := service.Answer(ctx, buf[:n])', 'conn.Write(reply)'] },
  'v1-write': { file: 'pkg/v1/v1.go', after: 'func writeFrame(', lines: ['size := uint32(len(body))', 'binary.BigEndian.PutUint32(frame, size)', 'copy(frame[headerSize:], body)', '_, err := w.Write(frame)'] },
  'v1-read': { file: 'pkg/v1/v1.go', after: 'func readFrame(', lines: ['header := make([]byte, headerSize)', '_, err := io.ReadFull(r, header)', 'size := binary.BigEndian.Uint32(header)', 'body := make([]byte, size)', '_, err = io.ReadFull(r, body)', 'return body, err'] },
  'v1-ask': { file: 'pkg/v1/v1.go', after: 'func (w *Wire) Exchange(', lines: ['w.turn.Lock()', 'defer w.turn.Unlock()', 'w.conn.SetDeadline(end)', 'err := writeFrame(w.conn, request)', 'return readFrame(w.conn)'] },
  'v2-ask': { file: 'pkg/v2/v2.go', after: 'func (w *Wire) Exchange(', lines: ['number := w.last.Add(1)', 'reply := w.open.add(number)', 'defer w.open.take(number)', 'err := writeFrame(w.conn, number, request)', 'select {', 'case body, ok := <-reply:', 'case <-ctx.Done():', 'return nil, ctx.Err()'] },
  'v2-frame': { file: 'pkg/v2/v2.go', after: 'func readFrame(', lines: ['header := make([]byte, headerSize)', 'if _, err = io.ReadFull(r, header); err != nil {', 'return 0, nil, err', '}', 'size := binary.BigEndian.Uint32(header[0:4])', 'number = binary.BigEndian.Uint32(header[4:8])', 'body = make([]byte, size)', '_, err = io.ReadFull(r, body)'] },
  'v2-serve': { file: 'pkg/v2/v2.go', after: 'func Serve(', lines: ['number, request, err := readFrame(conn)', 'go func() {', 'reply := service.Answer(ctx, request)', 'writeFrame(conn, number, reply)', '}()'] },
  'v2-read': { file: 'pkg/v2/v2.go', after: 'func (w *Wire) readReplies(', lines: ['number, body, err := readFrame(w.conn)', 'reply := w.open.take(number)', 'if reply != nil {', 'reply <- body', '}'] },
  'v3-call': { file: 'pkg/v3/v3.go', after: 'func (c Client) Call(', lines: ['if end, ok := ctx.Deadline(); ok {', 'left := time.Until(end).Milliseconds()', 'req.TimeoutMS = max(1, left)', '}', 'return rpc.Do(ctx, c.wire, req, result)'] },
  'v3-around': { file: 'pkg/v3/v3.go', after: 'func NewServer(', lines: ['s.service = around(service,', 's.Count,', 'Recover,', 'Limit,', ')'] },
  'v3-limit': { file: 'pkg/v3/v3.go', after: 'func Limit(', lines: ['left := time.Duration(req.TimeoutMS) * time.Millisecond', 'limited, done := context.WithTimeout(ctx, left)', 'ctx = limited', 'return next(ctx, req)'] },
  'v3-recover': { file: 'pkg/v3/v3.go', after: 'func Recover(', lines: ['defer func() {', 'if p := recover(); p != nil {', 'err = fmt.Errorf("panic: %v", p)', '}', '}()', 'return next(ctx, req)'] },
  'v3-count': { file: 'pkg/v3/v3.go', after: 'func (c *Counter) Count(', lines: ['c.add(req.Method, 1, 0)', 'result, err := next(ctx, req)', 'if err != nil {', 'c.add(req.Method, 0, 1)', '}'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-ask', 'The shop asks'], ['v0-serve', 'The stock room answers']],
  [['v1-write', 'Say first how long it is'], ['v1-read', 'Read exactly that much'], ['v1-ask', 'One call at a time']],
  [['v2-ask', 'A number for every call'], ['v2-serve', 'A worker for every call'], ['v2-read', 'Whose answer is it?'], ['v2-frame', 'Two numbers in front']],
  [['v3-call', 'Say how long you wait'], ['v3-around', 'Three rings around a function'], ['v3-limit', 'The inner ring: time'], ['v3-recover', 'The middle ring: a panic'], ['v3-count', 'The outer ring: count']],
];
