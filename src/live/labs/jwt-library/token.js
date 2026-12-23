/* Tokens for real, in the browser: the same rules as labs/jwt-library/pkg/jwt, in small. HMAC, RSA and SHA-256 are
   written out here, because a picture cannot wait for the browser's own (they answer later, and only over https).
   A token that this file makes opens the Go code too: check.mjs writes some down, and tests/page_test.go tries them.

   Time is in seconds. `how` says which line a mission took out. */
import { PRIMES } from './keys.js';

const enc = new TextEncoder(), dec = new TextDecoder(), bytes = (x) => (typeof x === 'string' ? enc.encode(x) : x), join = (...l) => { const out = new Uint8Array(l.reduce((n, a) => n + a.length, 0)); let i = 0; for (const a of l) { out.set(a, i); i += a.length; } return out; };
export const hex = (l) => [...l].map((b) => b.toString(16).padStart(2, '0')).join(''), same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/* ---------- SHA-256 and HMAC ---------- */
const ROOT = (n, p) => { const x = n ** (1 / p); return ((x - Math.floor(x)) * 2 ** 32) >>> 0; }, FIRST = (() => { const l = []; for (let n = 2; l.length < 64; n++) if (l.every((p) => n % p)) l.push(n); return l; })(), K = FIRST.map((p) => ROOT(p, 3)), H0 = FIRST.slice(0, 8).map((p) => ROOT(p, 2)), turn = (x, n) => (x >>> n) | (x << (32 - n));
export function sha256(data) {
  const d = bytes(data), size = ((d.length + 72) >> 6) << 6, m = new Uint8Array(size), view = new DataView(m.buffer), w = new Int32Array(64); let h = H0.slice(); m.set(d); m[d.length] = 0x80; view.setUint32(size - 8, Math.floor(d.length / 2 ** 29)); view.setUint32(size - 4, d.length << 3);
  for (let at = 0; at < size; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getInt32(at + i * 4); for (let i = 16; i < 64; i++) { const a = w[i - 15], b = w[i - 2]; w[i] = (w[i - 16] + (turn(a, 7) ^ turn(a, 18) ^ (a >>> 3)) + w[i - 7] + (turn(b, 17) ^ turn(b, 19) ^ (b >>> 10))) | 0; }
    let [a, b, c, e, f, g, i2, j] = h; for (let i = 0; i < 64; i++) { const x = (j + (turn(f, 6) ^ turn(f, 11) ^ turn(f, 25)) + ((f & g) ^ (~f & i2)) + K[i] + w[i]) | 0, y = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0; j = i2; i2 = g; g = f; f = (e + x) | 0; e = c; c = b; b = a; a = (x + y) | 0; }
    h = [a, b, c, e, f, g, i2, j].map((v, i) => (v + h[i]) | 0);
  }
  const out = new DataView(new ArrayBuffer(32)); h.forEach((v, i) => out.setInt32(i * 4, v)); return new Uint8Array(out.buffer);
}
export function hmac(secret, text) { let k = bytes(secret); if (k.length > 64) k = sha256(k); const pad = (x) => { const p = new Uint8Array(64).fill(x); k.forEach((b, i) => { p[i] ^= b; }); return p; }; return sha256(join(pad(0x5c), sha256(join(pad(0x36), bytes(text))))); }

/* ---------- RSA: numbers of 2,048 bits, padded as in PKCS #1 v1.5 ---------- */
const SIZE = 256, E = 65537n, big = (l) => BigInt('0x' + (hex(l) || '0')), small = (n, len) => { const s = n.toString(16).padStart(len * 2, '0'), out = new Uint8Array(len); for (let i = 0; i < len; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16); return out; };
/* b to the power of e, some digits at a time: a signature takes about ten milliseconds, too long for one picture */
function power(b, e, n) { b %= n; const t = [1n], digits = e.toString(16); for (let i = 1; i < 16; i++) t.push(t[i - 1] * b % n); let r = 1n, i = 0; return (count = Infinity) => { for (; i < digits.length && count-- > 0; i++) { for (let k = 0; k < 4; k++) r = r * r % n; if (digits[i] !== '0') r = r * t[parseInt(digits[i], 16)] % n; } return i < digits.length ? null : r; }; }
function inverse(a, m) { let [r, s, x, y] = [m, ((a % m) + m) % m, 0n, 1n]; while (s) { const q = r / s; [r, s] = [s, r - q * s]; [x, y] = [y, x - q * y]; } return ((x % m) + m) % m; }
const KIND = Uint8Array.from([0x30, 0x31, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01, 0x05, 0x00, 0x04, 0x20]);
const padded = (sum) => join(Uint8Array.of(0, 1), new Uint8Array(SIZE - 54).fill(255), Uint8Array.of(0), KIND, sum);
/* a pair: { kid, n, sign(text), begin(text) }. Whoever has only n can check, and not sign. begin() gives work(count):
   call it until the signature comes out */
const PAIRS = {};
export const pair = (kid) => (PAIRS[kid] ??= make(kid));
function make(kid) {
  const p = BigInt('0x' + PRIMES[kid].p), q = BigInt('0x' + PRIMES[kid].q), n = p * q, d = inverse(E, (p - 1n) * (q - 1n)), dp = d % (p - 1n), dq = d % (q - 1n), qi = inverse(q, p), done = new Map();
  const begin = (text) => { if (done.has(text)) return () => done.get(text); const m = big(padded(sha256(text))), one = power(m, dp, p), two = power(m, dq, q); let a = null, b = null; return (count) => { if (a === null) { a = one(count); if (a === null || count !== undefined) return null; } b = two(count); if (b === null) return null; const sig = small(b + q * ((((a - b) * qi) % p + p) % p), SIZE); if (done.size > 400) done.clear(); done.set(text, sig); return sig; }; };
  return { kid, n, begin, sign: (text) => begin(text)() };
}
/* what is inside of a seal, seen with a public key: a fingerprint of 32 bytes, or null when the key is another one */
export function inside(n, sig) { if (sig.length !== SIZE) return null; const s = big(sig); if (s >= n) return null; let r = s; for (let i = 0; i < 16; i++) r = r * r % n; const m = small(r * s % n, SIZE), sum = m.slice(-32); return same(m, padded(sum)) ? sum : null; }
/* the public key as text: this is what lies around, and what the thief uses as a secret in v1 */
export function pem(n) { const der = join(Uint8Array.from([0x30, 0x82, 0x01, 0x22, 0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00, 0x03, 0x82, 0x01, 0x0f, 0x00, 0x30, 0x82, 0x01, 0x0a, 0x02, 0x82, 0x01, 0x01, 0x00]), small(n, SIZE), Uint8Array.from([0x02, 0x03, 0x01, 0x00, 0x01])); return `-----BEGIN PUBLIC KEY-----\n${btoa(String.fromCharCode(...der)).match(/.{1,64}/g).join('\n')}\n-----END PUBLIC KEY-----\n`; }
export const number = (n) => b64(small(n, SIZE));

/* ---------- the token: header.claims.seal ---------- */
export const b64 = (l) => btoa(String.fromCharCode(...bytes(l))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const back = (s) => { if (!/^[\w-]*$/.test(s) || s.length % 4 === 1) return null; const l = Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)); return b64(l) === s ? l : null; };
const json = (o) => JSON.stringify(o).replace(/[<>&\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
/* the text that gets sealed. The claims stand in the order of the alphabet, as Go writes them */
export const write = ({ alg, kid }, claims) => `${b64(json({ alg, typ: 'JWT', ...(kid ? { kid } : {}) }))}.${b64(json(Object.fromEntries(Object.keys(claims).sort().map((k) => [k, claims[k]]))))}`;
export function open(token) { const part = token.split('.'); if (part.length !== 3) return null; const [h, c, sig] = part.map(back); if (!h || !c || !sig) return null; try { return { header: JSON.parse(dec.decode(h)), claims: JSON.parse(dec.decode(c)), text: `${part[0]}.${part[1]}`, sig }; } catch { return null; } }
export const signHS = (secret, claims) => { const text = write({ alg: 'HS256' }, claims); return `${text}.${b64(hmac(secret, text))}`; };
export const signRS = (key, claims, kid = '') => { const text = write({ alg: 'RS256', kid }, claims); return `${text}.${b64(key.sign(text))}`; };

/* ---------- the thief: pkg/jwt/thief.go ---------- */
export const reword = (token, change) => { const t = open(token); return `${write(t.header, { ...t.claims, ...change })}.${b64(t.sig)}`; };
export const forgeHS = (token, change, secret) => signHS(secret, { ...open(token).claims, ...change });
export const forgeNone = (token, change) => `${write({ alg: 'none' }, { ...open(token).claims, ...change })}.`;

/* ---------- the four checks: v0.go to v3.go ---------- */
export const MAX_AGE = 600, MIN_WAIT = 10;
/* { secret } for v0, { key: text } for v1, { key: n } for v2, { fetch } for v3, which gives { name: n }.
   check(token, now) gives { ok, why, trail }: the trail is [what was looked at, did it fit], in the order of the code */
export function createShop(version, { secret, key, fetch, audience = 'shop-api', how = {} } = {}) {
  const shop = { version, secret, key, keys: {}, fetched: -Infinity, asked: -Infinity, questions: 0 };
  const isFor = (aud) => (Array.isArray(aud) ? aud.includes(audience) : aud === audience);
  function refresh(now) { if (how.wait !== false && now - shop.asked < MIN_WAIT) return; shop.asked = now; shop.questions++; const list = fetch(now); if (!list) return; shop.keys = list; shop.fetched = now; }
  function find(kid, now) { if (now - shop.fetched >= MAX_AGE || !shop.keys[kid]) refresh(now); return shop.keys[kid]; }
  shop.check = (token, now) => {
    const t = open(token), trail = [], fit = (what, yes) => { trail.push([what, yes]); return yes; }, no = (why) => ({ ok: false, why, trail, t }); if (!t) return no('malformed');
    const rsa = (n) => { const sum = n && inside(n, t.sig); return !!sum && same(sum, sha256(t.text)); }, mac = (k) => same(hmac(k, t.text), t.sig);
    if (version === 0) { if (!fit('seal', mac(shop.secret))) return no('signature'); }
    else if (version === 1) { const { alg } = t.header; if (!fit('seal', alg === 'RS256' ? rsa(shop.n ??= key.n) : alg === 'HS256' ? mac(shop.text ??= pem(key.n)) : alg === 'none' && !t.sig.length)) return no('signature'); }
    else {
      let n = shop.key?.n; if (version === 3) { n = find(t.header.kid ?? '', now); if (!fit('name', !!n)) return no('unknown key'); }
      if (how.kind !== false && !fit('kind', t.header.alg === 'RS256')) return no('algorithm'); if (!fit('seal', rsa(n))) return no('signature'); if (how.audience !== false && !fit('for', isFor(t.claims.aud))) return no('audience');
    }
    if (typeof t.claims.exp !== 'number') { fit('time', false); return no('no end'); } if (!fit('time', Math.floor(now) < t.claims.exp)) return no('expired'); return { ok: true, why: '', trail, t };
  };
  return shop;
}

/* ---------- the login server: issuer.go ---------- */
export function createLogin() { const login = { list: {}, kid: null, publish(kid) { login.list = { ...login.list, [kid]: pair(kid).n }; }, signWith(kid) { login.kid = kid; }, withdraw(kid) { const { [kid]: _, ...rest } = login.list; login.list = rest; }, sign: (claims) => signRS(pair(login.kid), claims, login.kid) }; return login; }
