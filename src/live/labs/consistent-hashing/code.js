/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built, so they
   are always the lab's (src/lib/live/code.mjs). */
export const CODE = {
  hash: { file: 'pkg/ring/ring.go', after: 'func Hash(text string) uint32 {', lines: ['func Hash(text string) uint32 {', 'sum := md5.Sum([]byte(text))', 'return binary.BigEndian.Uint32(sum[:4])', '}'] },
  'v0-owner': { file: 'pkg/ring/v0.go', after: 'func (r *Remainder) Owner(', lines: ['func (r *Remainder) Owner(', 'n := uint32(len(r.nodes))', 'return r.nodes[Hash(key)%n]', '}'] },
  has: { file: 'pkg/ring/cluster.go', after: 'func (c *Cluster) Has(', lines: ['func (c *Cluster) Has(', 'for _, node := range owners(c.ring, key) {', 'if c.data[node][key] {', 'return true', '}', '}', 'return false', '}'] },
  'v1-add': { file: 'pkg/ring/v1.go', after: 'func (r *Ring) Add(', lines: ['func (r *Ring) Add(', 'm := mark{Hash(n.Name), n.Name}', 'r.marks = append(r.marks, m)', 'r.sort()', '}'] },
  'v1-next': { file: 'pkg/ring/v1.go', after: 'func (r *Ring) next(', lines: ['func (r *Ring) next(', 'pos := Hash(key)', 'after := func(i int) bool {', 'return r.marks[i].pos >= pos', '}', 'i := sort.Search(len(r.marks), after)', 'if i == len(r.marks) {', 'return 0', '}', 'return i', '}'] },
  'v1-owner': { file: 'pkg/ring/v1.go', after: 'func (r *Ring) Owner(', lines: ['func (r *Ring) Owner(', 'return r.marks[r.next(key)].node', '}'] },
  'v1-remove': { file: 'pkg/ring/v1.go', after: 'func (r *Ring) Remove(', lines: ['func (r *Ring) Remove(', 'r.marks = slices.DeleteFunc(r.marks, func(m mark) bool {', 'return m.node == name', '})', '}'] },
  'v2-add': { file: 'pkg/ring/v2.go', after: 'func (r *VNodeRing) Add(', lines: ['func (r *VNodeRing) Add(', 'count := r.perServer * max(1, n.Weight)', 'for i := 0; i < count; i++ {', 'label := fmt.Sprintf("%s#%d", n.Name, i)', 'm := mark{Hash(label), n.Name}', 'r.marks = append(r.marks, m)', '}', 'r.sort()', '}'] },
  crash: { file: 'pkg/ring/cluster.go', after: 'func (c *Cluster) Crash(', lines: ['func (c *Cluster) Crash(', 'c.ring.Remove(name)', 'delete(c.data, name)', '}'] },
  'v3-owners': { file: 'pkg/ring/v3.go', after: 'func (r *CopyRing) Owners(', lines: ['start := r.next(key)', 'for i := range r.marks {', 'm := r.marks[(start+i)%len(r.marks)]', 'if slices.Contains(owners, m.node) {', 'continue', '}', 'owners = append(owners, m.node)', 'if len(owners) == r.copies {', 'break', '}', '}', 'return owners'] },
  put: { file: 'pkg/ring/cluster.go', after: 'func (c *Cluster) Put(', lines: ['func (c *Cluster) Put(', 'for _, node := range owners(c.ring, key) {', 'c.data[node][key] = true', '}', '}'] },
};
export const PIECES = [
  [['v0-owner', 'Which server has the key?'], ['hash', 'A text becomes a number'], ['has', 'Look for the key there']],
  [['v1-add', 'A server gets a place on the ring'], ['v1-next', 'The next server on the ring'], ['v1-owner', 'Which server has the key?'], ['v1-remove', 'A server is gone'], ['hash', 'A text becomes a number']],
  [['v2-add', 'Many places for each server'], ['v1-next', 'The next mark, as in v1'], ['crash', 'A dead server takes its keys along'], ['has', 'Look for the key there']],
  [['v3-owners', 'The owner, and who has the copy'], ['put', 'Write to both'], ['has', 'Ask one after the other'], ['crash', 'A dead server takes its keys along']],
];
