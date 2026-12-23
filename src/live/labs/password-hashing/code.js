/* Which lines of the lab the page shows. They are read from the Go files when the site is built (src/lib/live/code.mjs). */
const P = 'pkg/passwords/';
export const CODE = {
  'v0-hash': { file: P + 'v0.go', after: 'func (Fast) Hash(', lines: ['func (Fast) Hash(', 'sum := sha256.Sum256(', 'return hex.EncodeToString(', '}'] },
  'v0-thief': { file: P + 'thief.go', after: 'func CrackTogether(', lines: ['for _, guess := range guesses {', 'hash, _ := Fast{}.Hash(guess)', 'hashes++', 'for name, row := range rows {', 'if row == hash {', 'found[name] = guess'] },
  login: { file: P + 'table.go', after: 'func (t *Table) LogIn(', lines: ['func (t *Table) LogIn(', 'row, known := t.row(name)', 'if !known {', 'row = t.nobody', '}', 'fits := t.hasher.Check(password, row)', 'if !fits || !known {', 'return false', '}'] },
  'v1-hash': { file: P + 'v1.go', after: 'func (b Bcrypt) Hash(', lines: ['func (b Bcrypt) Hash(', 'row, err := bcrypt.GenerateFromPassword(', '[]byte(password), b.Cost)', 'return string(row), err', '}'] },
  crack: { file: P + 'thief.go', after: 'func Crack(', lines: ['for name, row := range rows {', 'for _, guess := range guesses {', 'hashes++', 'if h.Check(guess, row) {', 'found[name] = guess', 'break'] },
  'v2-size': { file: P + 'v2.go', after: 'var Recommended', lines: ['var Recommended = Argon2id{', 'Memory: 64 * 1024,', 'Passes: 3,', 'Lanes:  4,', '}'] },
  'v2-hash': { file: P + 'v2.go', after: 'func (a Argon2id) compute(', lines: ['func (a Argon2id) compute(', 'return argon2.IDKey(', 'a.Passes, a.Memory, a.Lanes, hashLength)', '}'] },
  line: { file: P + 'line.go', after: 'func (l Line) Check(', lines: ['func (l Line) Check(', 'l.places <- struct{}{}', 'defer func() { <-l.places }()', 'return l.Hasher.Check(password, row)', '}'] },
  server: { file: 'cmd/server/main.go', after: 'const places', lines: ['const places = 8', 'line := passwords.NewLine(hasher, places)', 'table, err := passwords.OpenTable(file, line)'] },
  'v3-mix': { file: P + 'v3.go', after: 'func mix(', lines: ['func mix(', 'mac := hmac.New(sha256.New, pepper)', 'mac.Write([]byte(password))', 'return base64.StdEncoding.EncodeToString(', '}'] },
  'v3-check': { file: P + 'v3.go', after: 'func (p Peppered) Check(', lines: ['func (p Peppered) Check(', 'number, inner := cut(row)', 'pepper, there := p.peppers[number]', 'if !there {', 'return false', '}', 'return p.inner.Check(mix(password, pepper), inner)'] },
};
export const PIECES = [
  [['v0-hash', 'The row is a fast hash'], ['v0-thief', 'One guess, every user'], ['login', 'A login']],
  [['v1-hash', 'Slow, with a new salt'], ['crack', 'Every user on their own'], ['login', 'A login']],
  [['v2-size', '64 MB, three times'], ['v2-hash', 'Fill the memory'], ['line', 'A few at a time'], ['server', 'Eight places'], ['login', 'A login']],
  [['v3-mix', 'Mix in the pepper first'], ['v3-check', 'Which pepper does this row need?'], ['login', 'A login'], ['crack', 'Every user on their own'], ['server', 'Eight places']],
];
