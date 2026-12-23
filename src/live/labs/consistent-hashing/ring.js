/* The four versions of the lab in small: the same hash, the same places on the ring, the same owners as in
   labs/consistent-hashing/pkg/ring. Only numbers and names here, no pictures. check.mjs holds both against each other. */

/* ---------- the hash: the first four bytes of MD5 as a number, as in ring.go ---------- */
const SINE = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0), TURN = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]];
function md5(text) {
  const bytes = [...new TextEncoder().encode(text)], bits = bytes.length * 8; bytes.push(128); while (bytes.length % 64 !== 56) bytes.push(0); for (let i = 0; i < 8; i++) bytes.push(i < 4 ? (bits >>> (8 * i)) & 255 : 0);
  let A = 0x67452301, B = 0xefcdab89 | 0, C = 0x98badcfe | 0, D = 0x10325476;
  for (let at = 0; at < bytes.length; at += 64) {
    const word = Array.from({ length: 16 }, (_, i) => bytes[at + 4 * i] | bytes[at + 4 * i + 1] << 8 | bytes[at + 4 * i + 2] << 16 | bytes[at + 4 * i + 3] << 24); let a = A, b = B, c = C, d = D;
    for (let i = 0; i < 64; i++) {
      const round = i >> 4, f = [(b & c) | (~b & d), (d & b) | (~d & c), b ^ c ^ d, c ^ (b | ~d)][round], from = [i, 5 * i + 1, 3 * i + 5, 7 * i][round] % 16, s = TURN[round][i % 4], x = (a + f + SINE[i] + word[from]) | 0;
      a = d; d = c; c = b; b = (b + (x << s | x >>> (32 - s))) | 0;
    }
    A = (A + a) | 0; B = (B + b) | 0; C = (C + c) | 0; D = (D + d) | 0;
  }
  return ((A & 255) << 24 | (A >>> 8 & 255) << 16 | (A >>> 16 & 255) << 8 | A >>> 24) >>> 0;
}
export const ALL = 2 ** 32;                                // so many places are on the ring
const known = new Map();
export function hash(text) { let n = known.get(text); if (n === undefined) { if (known.size > 20000) known.clear(); known.set(text, n = md5(text)); } return n; }

/* ---------- who has a key? ----------
   version 0 to 3. marks: places for each server (v2, v3). copies: v3. What a mission changed in the code:
   same: Owners() does not skip a server that has the key already. seed: every program starts its hash with another text */
export function createRouter(version, { marks = 100, copies = 2, same = false, seed = '' } = {}) {
  const h = (text) => hash(seed + text);
  if (!version) {
    const nodes = [], owner = (key) => (nodes.length ? nodes[h(key) % nodes.length] : '');
    return { version, nodes, h, owner, owners: (key) => (nodes.length ? [owner(key)] : []), add(name) { if (!nodes.includes(name)) nodes.push(name); }, remove(name) { const i = nodes.indexOf(name); if (i >= 0) nodes.splice(i, 1); }, copy() { const r = createRouter(0, { seed }); r.nodes.push(...nodes); return r; } };
  }
  const ring = { version, marks: [], h, copy() { const r = createRouter(version, { marks, copies, same, seed }); r.marks = ring.marks; return r; } };
  ring.remove = (name) => { ring.marks = ring.marks.filter((m) => m.node !== name); };
  ring.add = (name, weight = 1) => { ring.remove(name); const n = version === 1 ? 1 : marks * weight, more = Array.from({ length: n }, (_, i) => ({ pos: h(version === 1 ? name : `${name}#${i}`), node: name })); ring.marks = [...ring.marks, ...more].sort((a, b) => a.pos - b.pos || (a.node < b.node ? -1 : a.node > b.node ? 1 : 0)); };
  /* the first mark after the key, found by halving. Behind the last one comes the first one */
  ring.next = (key) => { const pos = h(key); let lo = 0, hi = ring.marks.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (ring.marks[mid].pos >= pos) hi = mid; else lo = mid + 1; } return lo === ring.marks.length ? 0 : lo; };
  ring.owner = (key) => (ring.marks.length ? ring.marks[ring.next(key)].node : '');
  ring.owners = (key) => {
    if (version < 3) return ring.marks.length ? [ring.owner(key)] : []; const out = [], start = ring.next(key), n = ring.marks.length;
    for (let i = 0; i < n && out.length < copies; i++) { const m = ring.marks[(start + i) % n]; if (!same && out.includes(m.node)) continue; out.push(m.node); } return out;
  };
  return ring;
}

/* ---------- the servers with their data: what cluster.go does ---------- */
export function createCluster(router, names = []) {
  const c = { router, data: new Map() };
  c.join = (name, weight) => { router.add(name, weight); if (!c.data.has(name)) c.data.set(name, new Set()); };
  c.crash = (name) => { router.remove(name); c.data.delete(name); };
  c.put = (key) => { for (const n of router.owners(key)) c.data.get(n).add(key); };
  c.has = (key) => router.owners(key).some((n) => c.data.get(n)?.has(key));
  c.missing = (keys) => keys.filter((k) => !c.has(k));
  c.load = (keys) => { const load = Object.fromEntries([...c.data.keys()].map((n) => [n, 0])); for (const k of keys) { const n = router.owner(k); if (n) load[n]++; } return load; };
  names.forEach((n) => c.join(n)); return c;
}

/* ---------- the shop of the page ----------
   The names of the servers are the ones of the lab's demo. With one mark each, cache.05 has half of the ring: that is
   what most rings of five look like (45 % for the biggest, on average over 1,000 rings).
   The 48 names were picked out of 107 short ones, so that few carts behave as the 10,000 keys of the demo do. */
export const SERVERS = ['cache.01', 'cache.02', 'cache.03', 'cache.04', 'cache.05', 'cache.06', 'cache.07'];
export const PEOPLE = 'aki ana ann ava bao ben bob cem dia eli ema evi fay gia gil gus hal ira jay jia joe joy leo lia meg mia ned noa paz per ray rio rob roy sid sol tao teo tia tim uma val vic wei wim yui zia zoe'.split(' ');
export const some = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
