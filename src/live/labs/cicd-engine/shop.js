/* The pipeline of the lab (labs/cicd-engine/examples/shop.json) and the three versions of the engine, in the browser:
   the same order, the same key, the same "stop when one fails". A run is worked out at once, with the time of every step,
   and the pictures then play it. Seconds are settings. Nothing here knows about pictures.
   pkg/cicd/page_test.go pushes the changes of check.mjs through the real engine, and it has to do what this does. */

/* name, what it needs, seconds. In the order in which TopoSort puts them */
export const STEPS = [
  ['utils', [], 4], ['styles', [], 3], ['icons', [], 2], ['prices', ['utils'], 3], ['stock', ['utils'], 3], ['users', ['utils'], 3],
  ['cart', ['prices', 'stock'], 4], ['report', ['prices', 'stock'], 5], ['checkout', ['cart', 'users'], 5], ['web', ['checkout', 'styles', 'icons'], 3],
].map(([id, needs, sec]) => ({ id, needs, sec }));
export const IDS = STEPS.map((s) => s.id), STEP = Object.fromEntries(STEPS.map((s) => [s.id, s]));

/* The repository: for every step its own files (code: what was changed, note: its comment), its env and its command */
export const start = () => Object.fromEntries(IDS.map((id) => [id, { code: [], note: 0, env: '', cmd: '' }]));
const edit = (repo, id, more) => ({ ...repo, [id]: { ...repo[id], ...more } });

/* One push. n makes every change a new one. Gives a new repository, the old one stays as it is */
export function push(repo, { kind, step }, n = 1) {
  const at = { comment: 'utils', round: 'utils', check: 'checkout', env: 'styles', wrong: 'prices', page: 'web', fn: step }[kind];
  if (kind === 'none') return repo;
  if (kind === 'comment') return edit(repo, at, { note: n });
  if (kind === 'check') return edit(repo, at, { cmd: 'check' + n });
  if (kind === 'env') return edit(repo, at, { env: 'dark' + n });
  const word = { round: 'round', wrong: 'cheap', page: 'page', fn: 'fn' }[kind];
  return edit(repo, at, { code: [...repo[at].code.filter((c) => !c.startsWith(word)), word + n] });
}

/* What a step prints: the results of what it needs, and its own code. A comment does not get into it */
const output = (repo, id, needs) => [...Object.keys(needs).sort().map((k) => needs[k]), id, ...repo[id].code].join(' ');

/* The key: everything that the command can see. how.own and how.nocmd are the lines that the two missions take out */
export function key(repo, id, needs, how = {}) {
  const s = repo[id];
  return JSON.stringify([id, how.nocmd ? '' : s.cmd, s.env, s.note, s.code, how.own ? [] : Object.keys(needs).sort().map((k) => [k, needs[k]])]);
}

/* Would the test of this step fail, if it ran? The checkout works out Fay's bill: rounding up makes it a cent too high.
   The new check asks for a bill of an empty cart, and that one has never been right */
export function fails(repo, id, needs) {
  if (id === 'prices') return repo.prices.code.some((c) => c.startsWith('cheap'));
  return id === 'checkout' && (!!repo.checkout.cmd || Object.values(needs).some((out) => /\bround/.test(out)));
}
/* would any test fail, if everything ran? */
export function broken(repo) {
  const out = {};
  return STEPS.some(({ id, needs }) => { const got = Object.fromEntries(needs.map((k) => [k, out[k]])); out[id] = output(repo, id, got); return fails(repo, id, got); });
}

/* the fingerprint as the picture shows it: 16 small squares, worked out from the key */
export function print(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  const bits = h & 0xffff;
  return bits === 0 || bits === 0xffff ? 0x5a3c : bits;
}

/* One run. store: key -> output, the old results of v2. Gives the spans { id, lane, from, to, status, key } and how long it took.
   status: ran, cached, failed, cancelled, skipped. v0 has one worker, v1 and v2 have `workers`, and a step starts as soon as all
   that it needs has passed and a worker is free. When one fails, the others are stopped and nothing new starts */
export function plan({ version, repo, store = new Map(), workers = 3, how = {} }) {
  const lanes = version === 0 ? 1 : workers, free = Array.from({ length: lanes }, (_, i) => i), spans = {}, out = {}, saved = [];
  const waiting = STEPS.slice(), running = [], events = [];
  let t = 0, failed = false;
  for (;;) {
    while (free.length && !failed) {
      const i = waiting.findIndex((s) => s.needs.every((k) => out[k] !== undefined));
      if (i < 0) break;
      const [{ id, needs, sec }] = waiting.splice(i, 1), got = Object.fromEntries(needs.map((k) => [k, out[k]]));
      const k = key(repo, id, got, how), old = version === 2 ? store.get(k) : undefined, lane = free.shift();
      const span = { id, lane, from: t, to: t + (old === undefined ? sec : 0), key: k, status: 'running' };
      span.ok = old !== undefined || !fails(repo, id, got);
      span.out = old ?? output(repo, id, got);
      span.cached = old !== undefined;
      spans[id] = span;
      running.push(span);
      events.push({ t, what: 'start', id });
    }
    if (!running.length) break;
    const span = running.reduce((a, b) => (b.to < a.to ? b : a));
    running.splice(running.indexOf(span), 1);
    t = span.to;
    free.push(span.lane);
    free.sort((a, b) => a - b);
    span.status = span.cached ? 'cached' : span.ok ? 'ran' : 'failed';
    events.push({ t, what: 'end', id: span.id });
    if (span.ok) { out[span.id] = span.out; if (!span.cached) saved.push([span.key, span.out]); }
    else {
      failed = true;
      for (const other of running) { other.to = t; other.status = 'cancelled'; }
      break;
    }
  }
  for (const { id } of STEPS) spans[id] ??= { id, status: 'skipped' };
  return { spans, total: t, passed: !failed, saved, lanes, version, events };
}

/* the longest chain of needs: what no number of workers can make shorter */
export function chain() {
  const long = {}, before = {};
  for (const { id, needs, sec } of STEPS) { before[id] = needs.slice().sort((a, b) => long[b] - long[a])[0]; long[id] = sec + (long[before[id]] ?? 0); }
  const path = [IDS.slice().sort((a, b) => long[b] - long[a])[0]];
  while (before[path[0]]) path.unshift(before[path[0]]);
  return path;
}

/* how many steps ran to their end, and how many came from the shelf */
export const count = (run, status) => IDS.filter((id) => status.includes(run.spans[id].status)).length;
/* the first green run, so that the shelf is not empty */
export function warm(repo, how = {}) {
  const run = plan({ version: 2, repo, how });
  return { store: new Map(run.saved), prints: Object.fromEntries(IDS.map((id) => [id, print(run.spans[id].key)])) };
}
