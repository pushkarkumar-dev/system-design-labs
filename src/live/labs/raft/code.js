/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of exactly one line, in order. A line that is missing or not unique stops the build. */
const file = (v) => `pkg/v${v}/raft.go`, SAFE = ['copies := 1', 'for _, p := range n.Peers() {', 'if n.match[p] >= i {', 'copies++', '}', '}', 'return copies > n.Nodes/2 &&', 'n.termAt(i) == n.term'];
export const CODE = {
  'v0-tick': { file: file(0), after: 'func (n *Node) Tick(', lines: ['n.clock--', 'if n.clock > 0 {', 'return', '}', 'if n.role == Leader {', 'n.heartbeat()', '} else {', 'n.startElection()', '}'] },
  'v0-elect': { file: file(0), after: 'func (n *Node) startElection(', lines: ['n.term++', 'n.role = Candidate', 'n.votedFor = n.ID', 'n.votes = map', 'n.clock = n.Timeout()', 'n.sendAll(Message{Kind: RequestVote})'] },
  'v0-vote': { file: file(0), after: 'func (n *Node) onRequestVote(', lines: ['yes := m.Term == n.term &&', '(n.votedFor == Nobody', 'if yes {', 'n.votedFor = m.From', 'n.clock = n.Timeout()', '}', 'n.send(m.From'] },
  'v0-count': { file: file(0), after: 'func (n *Node) onVote(', lines: ['n.votes[m.From] = true', 'if len(n.votes) > n.Nodes/2 {', 'n.role = Leader', 'n.leader = n.ID', 'n.heartbeat()', '}'] },
  'v0-command': { file: file(0), after: 'func (n *Node) onCommand(', lines: ['if n.role != Leader {', 'n.refuse(m)', 'return', '}', 'e := n.write(m)', 'value := n.data.Do(e.Cmd)', 'n.answer(e, value)', '}'] },
  'v1-command': { file: file(1), after: 'func (n *Node) onCommand(', lines: ['n.write(m)', 'for _, p := range n.Peers() {', 'if n.next[p] == n.last() {', 'n.sendLog(p)', '}', '}'] },
  'v1-check': { file: file(1), after: 'func (n *Node) onAppend(', lines: ['at := m.PrevIndex', 'if n.termAt(at) != m.PrevTerm {', 'n.reject(m.From, min(n.last(), at-1))', 'return', '}'] },
  'v1-append': { file: file(1), after: 'func (n *Node) onAppend(', lines: ['for _, e := range m.Entries {', 'at++', 'if n.termAt(at) != e.Term {', 'n.log = append(n.log[:at], e)', '}', '}', 'n.commit(min(m.Commit, at))', 'n.accept(m.From, at)'] },
  'v1-safe': { file: file(1), after: 'func (n *Node) safe(', lines: SAFE },
  'v1-vote': { file: file(1), after: 'func (n *Node) onRequestVote(', lines: ['yes := m.Term == n.term &&', 'n.knowsEnough(m) &&', '(n.votedFor == Nobody', 'if yes {', 'n.votedFor = m.From', 'n.clock = n.Timeout()', '}', 'n.send(m.From'] },
  'v2-save': { file: file(2), after: 'func (n *Node) save()', lines: ['func (n *Node) save()', 'n.Disk.Save(Saved{', 'Term:', 'VotedFor:', 'Log:', '})', '}'] },
  'v2-append': { file: file(2), after: 'func (n *Node) onAppend(', lines: ['for _, e := range m.Entries {', 'at++', 'if n.termAt(at) != e.Term {', 'n.log = append(n.log[:at], e)', '}', '}', 'if len(m.Entries) > 0 {', 'n.save()', '}', 'n.commit(min(m.Commit, at))', 'n.accept(m.From, at)'] },
  'v2-new': { file: file(2), after: 'func New(', lines: ['saved := c.Disk.Load()', 'n.term = saved.Term', 'n.votedFor = saved.VotedFor', 'n.log = saved.Log'] },
  'v2-vote': { file: file(2), after: 'func (n *Node) onRequestVote(', lines: ['yes := m.Term == n.term &&', 'n.knowsEnough(m) &&', '(n.votedFor == Nobody', 'if yes {', 'n.votedFor = m.From', 'n.save()', 'n.clock = n.Timeout()', '}', 'n.send(m.From'] },
  'v2-safe': { file: file(2), after: 'func (n *Node) safe(', lines: SAFE },
  'v3-commit': { file: file(3), after: 'func (n *Node) commit(', lines: ['if n.slot(n.committed) >= n.SnapshotEvery {', 'n.takeSnapshot()', '}'] },
  'v3-take': { file: file(3), after: 'func (n *Node) takeSnapshot(', lines: ['n.startFrom(Snapshot{', 'Index: n.committed,', 'Term:', 'Data:', '})'] },
  'v3-send': { file: file(3), after: 'func (n *Node) sendLog(', lines: ['prev := n.next[p] - 1', 'if prev < n.snapshot.Index {', 'n.send(p, Message{', 'InstallSnapshot,', 'Snapshot: n.snapshot,', '})', 'return', '}'] },
  'v3-on': { file: file(3), after: 'func (n *Node) onSnapshot(', lines: ['s := m.Snapshot', 'if s.Index > n.committed {', 'n.data = s.Data.Copy()', 'n.committed = s.Index', 'n.startFrom(s)', '}', 'n.accept(m.From, s.Index)'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-tick', 'A millisecond passes'], ['v0-elect', 'My clock ran out'], ['v0-vote', 'Somebody wants my vote'], ['v0-count', 'I got a vote'], ['v0-command', 'A customer asks']],
  [['v1-command', 'A customer asks the leader'], ['v1-check', 'A copy arrives. Does it fit?'], ['v1-append', 'Write it down, and say so'], ['v1-safe', 'Is an entry safe?'], ['v1-vote', 'Somebody wants my vote']],
  [['v2-save', 'Write to the disk'], ['v2-append', 'A copy arrives'], ['v2-new', 'Start again'], ['v2-vote', 'Somebody wants my vote'], ['v2-safe', 'Is an entry safe?']],
  [['v3-commit', 'Enough entries are safe'], ['v3-take', 'Melt them into a snapshot'], ['v3-send', 'What does this server need?'], ['v3-on', 'A snapshot arrives']],
];
