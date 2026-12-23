/* Does the page do what the real code does? This writes down the table of the page, what its thief finds and counts in every
   version, what a login costs, who is locked out without the old pepper and how many hash at once.
   labs/password-hashing/tests/page_test.go asks the Go code the same. node tools/labs_check.mjs password-hashing --write
   makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CROWD, MEM, PASSWORDS, POPULAR, USERS, crack, createTable, crowd } from './vault.js';

const found = (f) => Object.entries(f).sort().map(([u, w]) => `${u}=${w}`).join(',') || '-';
function cases() {
  const out = ['# Made by: node tools/labs_check.mjs password-hashing --write', '# What the page says. page_test.go asks the real code the same.', '', `popular|${POPULAR.join(',')}`, ...USERS.map((u) => `user|${u}|${PASSWORDS[u]}`), `memory|${MEM[1]}|${MEM[2]}`, ''];
  for (const [v, pepper] of [[0, false], [1, false], [2, false], [3, false], [3, true]]) { const c = crack(v, { pepper }); out.push(`crack|${v}|${pepper ? 'pepper' : 'table'}|${c.hashes}|${found(c.found)}`); }
  out.push('');
  /* logins, one after the other on one table. In v3 the second pepper is there, as under traffic */
  for (let v = 0; v < 4; v++) {
    const t = createTable(v); if (v === 3) t.newPepper();
    for (const [u, word] of [['ana', PASSWORDS.ana], ['ana', PASSWORDS.ana], ['ana', 'wrong'], ['zoe', 'anything']]) { const r = t.logIn(u, word); out.push(`login|${v}|${u}|${word}|${r.ok ? 'in' : 'out'}|${r.hashes}`); }
  }
  out.push('');
  /* pepper 1 goes after these have logged in */
  for (const some of [[], ['ana'], USERS.slice(0, 4), USERS]) { const t = createTable(3); t.newPepper(); for (const u of some) t.logIn(u, PASSWORDS[u]); t.drop(1); out.push(`retire|${some.join(',') || '-'}|${t.locked().join(',') || '-'}`); }
  out.push('');
  for (const places of [1, 8, 64, 128]) { const c = crowd(2, { places }); out.push(`crowd|${places}|${CROWD}|${c.running}|${c.memory}`); }
  return `${out.join('\n')}\n`;
}
export default function check({ fail, write: renew, root }) {
  const file = join(root, 'labs/password-hashing/tests/page_cases.txt'), now = cases(); if (renew) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/password-hashing/tests/page_cases.txt is not what the page does now: run it with --write, then go test ./tests/');
  if (Object.keys(crack(3).found).length) fail('cases', 'the thief opens a safe of v3 without the pepper'); if (crack(0).hashes !== POPULAR.length) fail('cases', 'v0: one hash for each word of the list');
}
