/* Does the page do what the real library does? This writes down tokens of the page with the answer that each version on the
   page gives, and the whole traffic of three key changes. labs/jwt-library/tests/page_test.go gives the same tokens to the
   Go code at the same moment. node tools/labs_check.mjs jwt-library --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createLive } from './live.js';
import { PRIMES } from './keys.js';
import { SECRET, TEN } from './story.js';
import { b64, createLogin, createShop, forgeHS, forgeNone, hex, hmac, pair, pem, reword, sha256, signHS, signRS, write } from './token.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/* every kind of token, and what v0 to v3 say to it */
function tokens() {
  const a = pair('a'), end = TEN + 900, c = { sub: 'ana', role: 'user', aud: 'shop-api', exp: end }, admin = { role: 'admin' }, hs = signHS(SECRET, c), rs = signRS(a, c), kid = signRS(a, c, 'a'), text = pem(a.n), noEnd = { sub: 'ana', aud: 'shop-api' };
  const sealed = (header, claims, secret) => { const t = write(header, claims); return `${t}.${b64(hmac(secret, t))}`; };
  const list = [
    ['honest, v0', hs], ['honest, v1 and v2', rs], ['honest, v3', kid], ['one word changed, v0', reword(hs, admin)], ['one word changed', reword(kid, admin)], ['sealed with the secret', forgeHS(hs, admin, SECRET)], ['sealed with the public key', forgeHS(rs, admin, text)], ['the same, with the name of a key', sealed({ alg: 'HS256', kid: 'a' }, { ...c, ...admin }, text)],
    ['no seal', forgeNone(rs, admin)], ['no seal, with the name of a key', `${write({ alg: 'none', kid: 'a' }, c)}.`], ['alg none, but a seal is there', `${write({ alg: 'none' }, c)}.${b64(sha256('x'))}`], ['for the printer, v0', signHS(SECRET, { ...c, aud: 'print-api' })], ['for the printer', signRS(a, { ...c, aud: 'print-api' }, 'a')], ['for both', signRS(a, { ...c, aud: ['print-api', 'shop-api'] }, 'a')],
    ['no end', signRS(a, noEnd, 'a')], ['the end is a word', signRS(a, { ...c, exp: 'soon' }, 'a')], ['the wrong key under a right name', signRS(pair('b'), c, 'a')], ['a name that is not on the list', signRS(pair('b'), c, 'b')], ['signs that JSON writes in its own way', signRS(a, { ...c, sub: 'Zoë <b> & "co"' }, 'a')], ['two parts', 'e30.e30'], ['four parts', 'e30.e30.e30.e30'], ['not base64', '!.e30.AAAA'], ['not JSON', 'AAAA.e30.AAAA'],
  ].map(([name, token]) => [name, TEN + 60, token]);
  list.push(['one second before the end', end - 1, kid], ['the second of the end', end, kid]);
  return list.map(([name, now, token]) => { const login = createLogin(); login.publish('a'); const say = [0, 1, 2, 3].map((v) => createShop(v, { secret: SECRET, key: a, fetch: () => login.list }).check(token, now).why || 'in'); return `token ${name} | ${now} | ${say.join(', ')} | ${token}`; });
}
/* one key change, from the first login on: every new letter, every step, every click, in the order in which it happened */
export const ORDERS = [['hang', 'seal', 'wait', 'down'], ['hang', 'wait', 'down', 'seal'], ['seal', 'hang', 'wait', 'down']];
export function change(order, seed = 3) {
  const live = createLive({ version: 3, random: dice(seed) }), { login, shop } = live, out = [], seen = new Map(), spy = (o, name, note) => { const real = o[name]; o[name] = (...l) => { const r = real(...l); note(l, r); return r; }; }; let result = null;
  for (const name of ['publish', 'signWith', 'withdraw']) spy(login, name, ([kid]) => out.push(`${name} ${kid}`));
  spy(shop, 'check', ([token, now], r) => { if (!seen.has(token)) { seen.set(token, seen.size + 1); out.push(`letter ${seen.size} ${r.t.header.kid} ${r.t.claims.sub} ${r.t.claims.exp - TEN} ${hex(sha256(token)).slice(0, 12)}`); } out.push(`click ${seen.get(token)} ${(now - TEN).toFixed(3)} ${r.why || 'in'}`); });
  const run = (until) => { for (let i = 0; i < 900 && !until(); i++) { live.tick(1 / 30); for (const [what, r] of live.events()) if (what === 'result') result = r; } }; let t = 0; run(() => ++t > 150); live.key();
  const WORD = { hang: 'Hang', seal: 'Seal', wait: 'Wait', down: 'Take' }; for (const id of order) { live.tell().acts.find(([w]) => w.startsWith(WORD[id]))[1](); run(() => !live.mode.run); } return { lines: [`change ${order.join(' ')}`, ...out, `questions ${shop.questions}`], out: result.out };
}
export function flood(how) { const live = createLive({ version: 3, how, random: dice(1) }); let r = null; live.names(); for (let i = 0; i < 200 && !r; i++) { live.tick(1 / 30); r = live.events().find(([w]) => w === 'result')?.[1]; } return r.questions; }

function cases() {
  const changes = ORDERS.map((o) => change(o)), keys = ['a', 'b'].map((k) => `key ${k} ${PRIMES[k].p} ${PRIMES[k].q}`);
  return ['# Made by: node tools/labs_check.mjs jwt-library --write', '# Tokens of the page and what its four versions say. page_test.go asks the real ones. The two keys are toys, made for this file.', '', `ten ${TEN}`, `secret ${SECRET}`, ...keys, '', ...tokens(), '', `flood ${flood({})} ${flood({ wait: false })}`, '', ...changes.flatMap((c) => [...c.lines, ''])].join('\n');
}
export default function check({ fail, write: renew, root }) {
  const file = join(root, 'labs/jwt-library/tests/page_cases.txt'), now = cases(); if (renew) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/jwt-library/tests/page_cases.txt is not what the page does now: run it with --write, then go test ./tests/');
  const [right, ...wrong] = ORDERS.map((o) => change(o).out); if (right) fail('cases', `the right order throws ${right} people out`); if (wrong.some((n) => !n)) fail('cases', 'a wrong order throws nobody out');
}
