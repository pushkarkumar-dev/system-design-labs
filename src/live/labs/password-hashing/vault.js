/* The table of users and the thief, small enough for a page. The rules are those of labs/password-hashing/pkg/passwords.
   The rows are real rows of that code (rows.js). The page can work out SHA-256 itself, but not bcrypt or Argon2id: whether a
   word opens a row of those it knows from the passwords of these invented people. check.mjs writes down what happens
   here, and the Go code has to answer the same. */
import { hex, sha256 } from '../jwt-library/token.js';
import { ROWS } from './rows.js';

export const PASSWORDS = { ana: 'sunshine', ben: 'sunshine', cleo: '123456', dan: 'qwerty', eva: 'letmein', finn: 'football', gus: 'paper lamp river seven', hana: 'nine green spoons', ivo: 'w8#Lk2!vQz', jil: 'my cat eats clocks' };
export const USERS = Object.keys(PASSWORDS), name = (u) => u[0].toUpperCase() + u.slice(1);
export const POPULAR = ['123456', 'password', 'qwerty', '111111', 'abc123', 'dragon', 'football', 'monkey', 'letmein', 'iloveyou', 'baseball', 'master', 'shadow', 'sunshine', 'princess', 'welcome', 'superman', 'michael', 'trustno1', 'hello'];
/* bytes of memory for one try, and two settings of the page: the thief's graphics card and your server */
export const KB = 1024, MB = 1024 * KB, GB = 1024 * MB, MEM = [128, 4 * KB, 64 * MB, 64 * MB], CARD = 24 * GB, SERVER = 4 * GB, PLACES = 8, CROWD = 100;
export const size = (b) => (b >= GB ? `${+(b / GB).toFixed(1)} GB` : b >= MB ? `${Math.round(b / MB)} MB` : b >= KB ? `${Math.round(b / KB)} KB` : `${b} B`);
export const many = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} million` : n.toLocaleString('en-US'));
export const fast = (word) => hex(sha256(word));
/* what stands in the table for a user. mark: which pepper the row needs */
export const row = (version, user, mark = 1) => (version === 0 ? fast(PASSWORDS[user]) : ROWS[version === 3 && mark === 2 ? 'new' : 'v' + version][user]);
/* what a small safe shows of its row: the start of the hash, and for a salted row the start of the salt */
const parts = (r) => { const t = r.replace(/^\{pepper\d\}/, ''); if (t.startsWith('$argon2')) { const p = t.split('$'); return [p[5], p[4]]; } return t.startsWith('$2') ? [t.slice(29), t.slice(7, 29)] : [t, '']; };
export const short = (r) => parts(r)[0].slice(0, 6), salt = (r) => parts(r)[1].slice(0, 4);
/* how: which line a mission took out. line: false lets every login hash at once, nobody: false answers an unknown name at once */
export function createTable(version, { how = {} } = {}) {
  const t = { version, how, current: 1, peppers: version === 3 ? [1] : [], marks: Object.fromEntries(USERS.map((u) => [u, 1])) };
  t.newPepper = () => { t.current = 2; t.peppers.push(2); };
  t.drop = (mark) => { t.peppers = t.peppers.filter((m) => m !== mark); };
  /* one login: did it work, and how many slow hashes did the server compute for it */
  t.logIn = (user, password) => {
    const known = user in PASSWORDS; if (!known && how.nobody === false) return { ok: false, hashes: 0 };
    if (known && version === 3 && !t.peppers.includes(t.marks[user])) return { ok: false, hashes: 0, locked: true };
    const ok = known && PASSWORDS[user] === password; if (!ok) return { ok, hashes: 1 };
    if (version === 3 && t.marks[user] !== t.current) { t.marks[user] = t.current; return { ok, hashes: 2, renewed: true }; }
    return { ok, hashes: 1 };
  };
  t.locked = () => USERS.filter((u) => version === 3 && !t.peppers.includes(t.marks[u]));
  return t;
}
/* the thief has the rows, and perhaps the pepper. One step for every hash that he computes: the word, the safes that he
   holds it against, and those that open. Without a salt one hash serves all users. With a salt, one hash is for one user */
export function crack(version, { pepper = false, guesses = POPULAR } = {}) {
  const steps = [], found = {}, can = version < 3 || pepper;
  for (const word of guesses) {
    if (version === 0) { const hit = USERS.filter((u) => row(0, u) === fast(word)); for (const u of hit) found[u] = word; steps.push({ word, to: USERS, hit }); continue; }
    for (const user of USERS) { if (found[user]) continue; const fits = can && PASSWORDS[user] === word; if (fits) found[user] = word; steps.push({ word, to: [user], hit: fits ? [user] : [] }); }
  }
  return { steps, found, hashes: steps.length };
}
/* people who log in at the same moment: how many hashes run, how many wait, and how much memory that takes */
export function crowd(version, { how = {}, places = PLACES, people = CROWD } = {}) {
  /* the line belongs to v2 and v3: a try of v0 or v1 needs so little that everybody may hash at once */
  const running = how.line === false || version < 2 ? people : Math.min(people, places), memory = running * MEM[version];
  return { running, waiting: people - running, memory, falls: memory > SERVER };
}
