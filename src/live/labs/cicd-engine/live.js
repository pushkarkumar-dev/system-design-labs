/* The shop under traffic: Ana pushes one change after the other, and the engine builds. A harm is a push of its own kind.
   It goes on top of the last green push, and a push that is still being built is dropped. Times are settings. */
import { IDS, STEP, STEPS, broken, count, plan, push, start, warm } from './shop.js';
import { moment, scene } from './picture.js';

const SPEED = 3, REST = 1.4;                                        // seconds of the shop in one second here, and the pause between two pushes
const WHAT = { comment: 'a comment in utils', round: 'utils rounds the tax up', check: 'a new check in the command of checkout', env: 'a new variable for styles', wrong: 'a wrong price in prices', page: 'new text on the page' };
const ASK = { comment: 'Only a comment changes in utils.', round: 'Ana rounds the tax up in utils.', check: 'The command of checkout gets a new check.', env: 'styles gets a new variable.', wrong: 'Ana types a wrong price in prices.' };
const SAYS = { comment: 'a comment', round: 'tax', check: 'new check', env: 'variable', wrong: 'price', page: 'page text' };
const AT = { comment: 'utils', round: 'utils', check: 'checkout', env: 'styles', wrong: 'prices', page: 'web' };
/* why a failed test fails, and what Fay gets when it did not run */
const FAILS = { round: 'checkout fails: Fay’s bill is 10.17, not 10.16.', check: 'The new check fails: an empty cart costs -0.53.', wrong: 'prices fails: bread has to cost 250.' };
const SHIPPED = { round: 'Fay pays 10.17 for bread that costs 10.16. The test of checkout never ran.', check: 'The new check never ran. An empty cart still costs Fay -0.53.' };
const uses = (id, of) => STEP[id].needs.some((n) => n === of || uses(n, of));
const level = (id, of) => (id === of ? 0 : 1 + Math.max(...STEP[id].needs.filter((n) => n === of || uses(n, of)).map((n) => level(n, of))));
const step = (n) => `${n} ${n === 1 ? 'block' : 'blocks'}`;

export function createLive({ version, workers = 3, how = {}, same = null, random = Math.random }) {
  const m = { version, workers };
  const first = same?.state ?? (() => { const repo = start(), w = warm(repo, how); return { repo, store: w.store, rows: w.prints, n: 0 }; })();
  const state = { repo: first.repo, store: new Map(first.store), rows: { ...first.rows }, n: first.n };
  let cur = null, wait = .5, events = [], last = null;
  const make = (repo) => plan({ version, repo, store: state.store, workers: m.workers, how });

  function begin(change, harm = null) {
    const repo = push(state.repo, change, ++state.n), run = make(repo);
    cur = { change, harm, repo, run, t: 0, age: 0, done: false, hold: false, asked: false, lead: '', at: AT[change.kind] ?? change.step, waste: 0 };
    last = null;
    events.push(['soft', .6]);
  }
  const random1 = () => { const pick = Math.floor(random() * 4); if (pick === 0) return { kind: 'page' }; if (pick === 1) return { kind: 'comment' }; return { kind: 'fn', step: IDS[Math.floor(random() * 9)] }; };

  function finish() {
    const { run, repo, harm } = cur;
    cur.done = true;
    cur.waste = IDS.filter((id) => run.spans[id].status === 'ran' && state.store.has(run.spans[id].key)).length;
    for (const [k, out] of run.saved) state.store.set(k, out);
    const now = moment(run, run.total);
    for (const id of IDS) if (['done', 'cached'].includes(now.blocks[id].state)) state.rows[id] = now.blocks[id].bits;
    cur.bad = run.passed && broken(repo);
    if (run.passed) state.repo = repo;
    events.push([run.passed && !cur.bad ? 'yes' : 'no']);
    if (harm) { last = { harm, broken: cur.bad ? 1 : 0, time: run.total, built: count(run, ['ran', 'failed']), passed: run.passed, waste: cur.waste }; events.push(['result', last]); }
    wait = harm ? 6 : REST;
  }

  m.tick = (dt) => {
    if (cur?.hold) return;
    if (cur) cur.age += dt;
    if (cur && !cur.done) {
      const was = cur.t;
      cur.t += dt * SPEED;
      for (const id of IDS) { const s = cur.run.spans[id]; if (s.status === 'skipped') continue; if (s.to > was && s.to <= cur.t) events.push(s.status === 'cached' ? ['soft', .3] : ['step', STEPS.findIndex((x) => x.id === id) / 10]); }
      if (cur.t >= cur.run.total) finish();
    } else if ((wait -= dt) < 0) begin(random1());
  };
  m.events = () => events.splice(0);
  Object.defineProperty(m, 'busy', { get: () => !!cur?.harm && !cur.done, enumerable: true });
  Object.defineProperty(m, 'state', { get: () => state });
  for (const kind of ['comment', 'round', 'check', 'env', 'wrong']) m[kind] = () => begin({ kind }, kind);
  m.can = (what) => !m.busy && what.startsWith('blk:');
  m.press = (what) => begin({ kind: 'fn', step: what.slice(4) });
  m.changed = (id) => { if (id === 'workers' && cur && !cur.done && version) { cur.run = make(cur.repo); cur.t = 0; } };

  /* ---------- the picture ---------- */
  m.view = (room) => {
    let s;
    if (!cur) s = { blocks: Object.fromEntries(IDS.map((id) => [id, { state: 'old', bits: state.rows[id] }])), lanes: version ? m.workers : 1, bars: [], now: 0 };
    else s = moment(cur.run, cur.t);
    /* the shop flies to Fay, and only then does she have it. bad: the test that would have stopped it never ran */
    const sends = [], flight = cur?.done && cur.run.passed ? (cur.age * SPEED - cur.run.total) / 3 : null;
    if (cur) {
      const { at, age, run, t, done } = cur, k = 'p' + state.n;
      if (age < .5) sends.push({ k: k + 'in', from: 'ana', to: 'blk-' + at, t: age / .5 });
      for (const id of IDS) {
        if (uses(id, at)) for (const need of STEP[id].needs) { const p = (age - .45 - (level(id, at) - 1) * .2) / .3; if ((need === at || uses(need, at)) && p > 0 && p < 1) sends.push({ k: `${k}${need}-${id}`, from: 'blk-' + need, to: 'blk-' + id, t: p }); }
        const span = run.spans[id];
        if (span.cached && span.status !== 'skipped') { const p = ((done ? age * SPEED : t) - span.from) / 1.2; if (p >= 0 && p < 1 && age > .15) sends.push({ k: k + 'c' + id, from: 'shelf-' + id, to: 'blk-' + id, t: p, tone: 'back' }); }
      }
      if (flight !== null && flight < 1) sends.push({ k: k + 'out', from: 'blk-web', to: 'fay', t: Math.max(0, flight), text: 'shop', tone: cur.bad ? 'fail' : 'back' });
    }
    const fay = !cur ? { tag: ['has the shop', 'ok'] } : !cur.done || (flight !== null && flight < 1) ? { tag: ['waiting', 'plain'] } : cur.bad ? { tag: [cur.harm === 'check' ? 'cart: -0.53' : 'pays 10.17', 'bad'] } : cur.run.passed ? { tag: ['new shop', 'ok'] } : { tag: ['old shop', 'plain'] };
    return scene({ ...s, version, shelf: version === 2 ? shelfNow() : null, fay, ana: { tag: cur && cur.age < 1.5 ? [SAYS[cur.change.kind] ?? cur.change.step, 'plain'] : null }, sends, quick: true, press: true })(room);
  };
  /* the shelf fills while the run goes on */
  const shelfNow = () => { const rows = { ...state.rows }; if (cur && !cur.done) { const now = moment(cur.run, cur.t); for (const id of IDS) if (['done', 'cached'].includes(now.blocks[id].state)) rows[id] = now.blocks[id].bits; } return rows; };

  /* ---------- words ---------- */
  const built = () => (cur ? IDS.filter((id) => ['ran', 'failed'].includes(cur.run.spans[id].status) && cur.run.spans[id].to <= cur.t).length : 0);
  const cached = () => (cur ? IDS.filter((id) => cur.run.spans[id].status === 'cached' && cur.run.spans[id].to <= cur.t).length : 0);
  m.meters = () => {
    const bad = !!cur?.done && (!cur.run.passed || cur.bad);
    return [[`${Math.floor(Math.min(cur?.t ?? 0, cur?.run.total ?? 0))} s`, bad], [`${built()} of 10`, !!cur?.done && cur.waste > 0], [`${cached()}`, false]];
  };
  const name = (change) => WHAT[change.kind] ?? `a new function in ${change.step}`;
  m.tell = ({ guessing, to, task }) => {
    if (!cur) return { text: 'Fay has the shop. Press a block to change its file.', acts: [] };
    const { harm, run, done } = cur;
    if (harm && guessing && !task && !cur.asked && !done) {
      cur.hold = true;
      const truth = count(run, ['ran', 'failed']), options = [...new Set([truth, 10, 1, 4, 8])].slice(0, 3).sort((a, b) => a - b);
      return { text: `${ASK[harm]} **How many of the 10 blocks will be built?**`, ask: true, acts: options.map((n) => [step(n), () => { cur.hold = false; cur.asked = true; cur.lead = n === truth ? '<b>Right.</b> ' : '<b>Not this time.</b> '; }]) };
    }
    const next = version < 2 ? [[`Try v${version + 1}`, () => to(version + 1)]] : [];
    if (!done) return { text: `${harm ? cur.lead : ''}Ana pushes: ${name(cur.change)}. ${built()} built, ${cached()} from the shelf.`, acts: [] };
    const all = count(run, ['ran', 'failed']), old = count(run, ['cached']), sum = `${step(all)} built, ${run.total} seconds.`;
    if (cur.bad) return { text: `<b>Green, and wrong.</b> ${SHIPPED[harm] ?? 'The shop that goes out has a mistake in it.'}`, bad: true, acts: [] };
    if (!run.passed) return { text: `${cur.lead}${FAILS[harm] ?? 'A test fails.'} Nothing goes out. ${sum}`, acts: harm ? next : [] };
    if (cur.waste && harm) return { text: `${cur.lead}Green after ${run.total} seconds. ${step(cur.waste)} had not changed, and were built again.`, acts: next };
    return { text: `${harm ? cur.lead : ''}Green after ${run.total} seconds: ${all} built, ${old} from the shelf. Fay gets the new shop.`, acts: harm ? next : [] };
  };
  return m;
}

export function cell(r) {
  if (r.broken) return ['green', true, 'green, and the shop is wrong'];
  return [`${r.time} s`, r.waste > 0, `${r.time} seconds, ${r.built} built${r.passed ? '' : ', stopped by a failed test'}`];
}
