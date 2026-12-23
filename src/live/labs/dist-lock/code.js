/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of one line, in order. A line that is missing stops the build. */
const at = (file, after, ...lines) => ({ file, after, lines: [after, ...lines] });
const save = at('pkg/v0/lock.go', 'func (d *Database) Save(', 'd.mu.Lock()', 'defer d.mu.Unlock()', 'd.values[key] = value');
const check = at('pkg/v2/database.go', 'func (d *Database) check(', 'if token < d.newest[key] {', 'return fmt.Errorf(', '}', 'd.newest[key] = token', 'return nil');
const fenced = at('pkg/v2/database.go', 'func (d *Database) Save(', 'if err := d.check(key, token); err != nil {', 'return err', '}', 'd.values[key] = value', 'return nil');
const script = (name, ...lines) => ({ file: 'pkg/v3/lock.go', after: `var ${name} = redis.NewScript(`, lines });
export const CODE = {
  'v0-take': at('pkg/v0/lock.go', 'func (l *Locks) Acquire(', 'if _, taken := l.holder[key]; taken {', 'return false', '}', 'l.holder[key] = worker', 'return true'),
  'v0-give': at('pkg/v0/lock.go', 'func (l *Locks) Release(', 'if l.holder[key] != worker {', 'return false', '}', 'delete(l.holder, key)', 'return true'),
  'v0-save': save,
  'v1-take': at('pkg/v1/lock.go', 'func (l *Locks) Acquire(', 'if old, taken := l.leases[key]; taken &&', 'return false', '}', 'l.leases[key] = lease{worker, l.now().Add(ttl)}', 'return true'),
  'v1-has': at('pkg/v1/lock.go', 'func (l *Locks) has(', 'lease, taken := l.leases[key]', 'return taken && lease.worker == worker && l.now()'),
  'v1-give': at('pkg/v1/lock.go', 'func (l *Locks) Release(', 'if !l.has(key, worker) {', 'return false', '}', 'delete(l.leases, key)', 'return true'),
  'v1-save': save,
  'v2-take': at('pkg/v2/lock.go', 'func (l *Locks) Acquire(', 'if old, taken := l.leases[key]; taken &&', 'return 0, false', '}', 'l.lastToken++', 'l.leases[key] = lease{l.lastToken,', 'return l.lastToken, true'),
  'v2-check': check,
  'v2-save': fenced,
  'v3-take': script('acquire', "if redis.call('EXISTS', KEYS[1]) == 1 then", 'return 0', 'end', "local token = redis.call('INCR', KEYS[2])", "redis.call('SET', KEYS[1], token, 'PX', ARGV[1])", 'return token'),
  'v3-release': script('release', "if redis.call('GET', KEYS[1]) == ARGV[1] then", "return redis.call('DEL', KEYS[1])", 'end', 'return 0'),
  'v3-check': check,
};
export const PIECES = [
  [['v0-take', 'Take the key'], ['v0-give', 'Give it back'], ['v0-save', 'The account saves']],
  [['v1-take', 'Take the key, for a time'], ['v1-has', 'Is it still yours?'], ['v1-give', 'Give it back'], ['v1-save', 'The account saves']],
  [['v2-take', 'Take the key and a number'], ['v2-check', 'The door compares'], ['v2-save', 'The account saves']],
  [['v3-take', 'Take the key, in Redis'], ['v3-release', 'Give back only your own'], ['v3-check', 'The door compares']],
];
