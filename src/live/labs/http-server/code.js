/* Which lines of the lab the page shows. They are read from the Go files when the site is built (src/lib/live/code.mjs).
   `after` says where to start, each entry of `lines` is a piece of exactly one line, in order. */
export const CODE = {
  'v0-serve': { file: 'pkg/v0/v0.go', after: 'func (s *Server) Serve(', lines: ['defer conn.Close()', 'req, err := http1.ReadHead(', 'if req.Method == "GET" {', 'answer = s.Handle(req)', 'fmt.Fprintf(conn,'] },
  'v0-head': { file: 'pkg/http1/http1.go', after: 'func ReadHead(', lines: ['line, err := readLine(in)', 'if err != nil {', 'return nil, err', '}', 'if line == "" {', 'return req, nil', '}', 'name, value, _ := strings.Cut(line, ":")'] },
  'v1-serve': { file: 'pkg/v1/v1.go', after: 'func (s *Server) Serve(', lines: ['for {', 'req, err := Read(in)', 'answer := s.Handle(req)', 'http1.Write(conn, req, answer, req.KeepAlive())', 'if !req.KeepAlive() {', 'return'] },
  'v1-read': { file: 'pkg/v1/v1.go', after: 'func Read(', lines: ['said := req.Header["content-length"]', 'length, _ := strconv.Atoi(said)', 'req.Body = make([]byte, length)', '_, err = io.ReadFull(in, req.Body)'] },
  'v2-read': { file: 'pkg/v2/v2.go', after: 'func (s *Server) read(', lines: ['req, err := in.Next(s.stopping)', 'if alone || !req.Safe() {', 'running.Wait()', 'alone = !req.Safe()', 'answer := make(chan http1.Response, 1)', 'line <- place{req, answer}', 'running.Go('] },
  'v2-write': { file: 'pkg/v2/v2.go', after: 'func (s *Server) write(', lines: ['for p := range line {', 'answer := <-p.answer', 'last := over.Load() && len(line) == 0', 'err := http1.Write(conn, p.req, answer,'] },
  'v3-next': { file: 'pkg/v3/reader.go', after: 'func (r *Reader) Next(', lines: ['r.clock(r.limits.HeadTime)', 'req, err := r.head()', 'r.clock(r.limits.BodyTime)', 'req.Body, err = r.body(req)'] },
  'v3-clock': { file: 'pkg/v3/reader.go', after: 'func (c clocked) Read(', lines: ['if r.wait > 0 {', 'r.conn.SetReadDeadline(r.end)', '}', 'return r.conn.Read(p)'] },
  'v3-head': { file: 'pkg/v3/reader.go', after: 'func (r *Reader) head(', lines: ['name = strings.ToLower(name)', 'value = strings.TrimSpace(value)', 'value = joined(req.Header, name, value)', 'req.Header[name] = value'] },
  'v3-length': { file: 'pkg/v3/reader.go', after: 'func (r *Reader) exactly(', lines: ['size, err := strconv.ParseUint(length, 10, 64)', 'return nil, Refusal(http.StatusBadRequest)', 'if size > uint64(r.limits.BodySize) {', 'return nil, Refusal(http.StatusRequestEntityTooLarge)', 'body := make([]byte, size)', '_, err = io.ReadFull(r.in, body)'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-serve', 'One request, then hang up'], ['v0-head', 'Read to the empty line']],
  [['v1-serve', 'One request after the other'], ['v1-read', 'Count the body']],
  [['v2-read', 'Start work at once'], ['v2-write', 'Answer in the order asked']],
  [['v3-next', 'A clock for head and body'], ['v3-clock', 'The end stays where it is'], ['v3-head', 'A header twice is noticed'], ['v3-length', 'A length has limits']],
];
