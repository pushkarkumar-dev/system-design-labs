/* The three versions step by step, the same shop in each. Every time, state and pattern comes out of shop.js. */
import { IDS, STEP, chain, count, plan, push, start, warm } from './shop.js';
import { moment, seq, still } from './picture.js';

const base = start(), shelf = warm(base), prints = shelf.prints;
const WAIT = { tag: ['waiting', 'plain'] }, ANA = { tag: ['push', 'plain'] }, says = (what) => ({ tag: [what, 'plain'] });
const step = (say, view, at = null, sound = 'step', more = {}) => ({ say, view, at, sound, ...more });
const uses = (id, of) => STEP[id].needs.some((n) => n === of || uses(n, of));
/* a step is this many levels above the one that was changed */
const level = (id, of) => (id === of ? 0 : 1 + Math.max(...STEP[id].needs.filter((n) => n === of || uses(n, of)).map((n) => level(n, of))));
/* the light of a push: into the changed block, and up through everything that stands on it */
const light = (tag, at) => [{ k: tag + 'in', from: 'ana', to: 'blk-' + at, ms: 460 },
  ...IDS.filter((id) => uses(id, at)).flatMap((id) => STEP[id].needs.filter((n) => n === at || uses(n, at)).map((n) => ({ k: `${tag}${n}-${id}`, from: 'blk-' + n, to: 'blk-' + id, ms: 380, wait: 460 + (level(id, at) - 1) * 300 })))];
const send = (k, from, to, more = {}) => ({ k, from, to, ms: 520, ...more });

/* the picture of second t of a run */
const look = (run, t, more = {}) => ({ ...moment(run, t), version: run.version, fay: WAIT, ana: {}, ...more });

function one() {
  const run = plan({ version: 0, repo: base }), at = (t, more) => look(run, t, more), from = (id) => run.spans[id].from;
  const icons = from('icons');
  return {
    steps: [
      step('Fay waits for the new shop. Ana pushes it: ten blocks to build and test.', seq(at(-1, { ana: ANA, sends: [send('a0', 'ana', 'blk-utils')] })), ['v0-run', 'TopoSort'], 'soft'),
      step('A block stands on what it uses. The small squares stand for what a block is made of.', seq({ ...at(0), ana: ANA, sends: light('a', 'utils') }), ['v0-order', 'waitsFor[next.Name]--'], 'ride', { key: true }),
      step('One worker takes utils, at the bottom. Its bar grows until the test is done.', seq(at(0), [500, at(3.2)]), ['v0-run', 'v.exec(ctx, step, needs)']),
      step('Then comes styles. The icons use nothing, but they stand in the row.', seq(at(4), [500, at(6)]), ['v0-run', 'for _, step := range order {']),
      step(`The icons start after **${icons} seconds**. Nothing made them wait, only the row.`, seq(at(icons), [500, at(8)]), ['v0-run', 'for _, step := range order {'], 'no', { key: true, ask: { text: 'The icons use no other block. **When does their test start?**', options: [['At once', 0], [`After ${icons} seconds`, icons], [`After ${run.total} seconds`, run.total]], truth: icons } }),
      step('prices, stock and users could be built side by side. Here they go one by one.', seq(at(9), [350, at(12)], [1000, at(15)], [1650, at(18)]), ['v0-run', 'needs := report.outputs(step.Needs)']),
      step('cart and report, and then checkout. Everybody waits for the one worker.', seq(at(18), [350, at(22)], [1000, at(27)], [1650, at(30)]), ['v0-run', 'report.add(']),
      step(`The roof is on after **${run.total} seconds**, and the shop goes out to Fay.`, seq(at(30), [400, at(run.total, { sends: [send('v0out', 'blk-web', 'fay', { text: 'shop', tone: 'back' })] })], [950, at(run.total, { fay: { tag: ['new shop', 'ok'] } })]), ['v0-run', 'return report, nil'], 'yes', { key: true }),
    ],
    end: { say: `<b>Right, but slow.</b> ${run.total} seconds, and one thing at a time.`, go: 'Next: v1, three workers', bad: true },
  };
}

function two() {
  const run = plan({ version: 1, repo: base }), ten = plan({ version: 1, repo: base, workers: 10 }), at = (t, more) => look(run, t, more), long = chain();
  const again = push(base, { kind: 'page' }, 1), next = plan({ version: 1, repo: again }), at2 = (t, more) => look(next, t, more);
  const same = IDS.filter((id) => moment(next, next.total).blocks[id].bits === prints[id]).length;
  const options = [6, 12, run.total].map((s) => [`${s} seconds`, s]);
  return {
    steps: [
      step('New: three workers. A block may start when everything below it is done.', seq(at(0, { ana: ANA, sends: light('b', 'utils') })), ['v1-ready', 'r.find(need).Status != Passed'], 'ride', { key: true }),
      step('utils, styles and icons use nothing. So they start together.', seq(at(0), [300, at(1.6)]), ['v1-start', 'for running < v.workers {']),
      step('The icons are done. Their worker waits, since all the rest needs utils.', seq(at(1.6), [300, at(3.6)]), ['v1-start', 'break']),
      step('utils is done. prices, stock and users start side by side.', seq(at(4), [500, at(5.6)]), ['v1-start', 'go func() {'], 'hit'),
      step('Then cart and report. checkout needs the cart, so it has to wait.', seq(at(7), [500, at(9.5)]), ['v1-wait', 'report.add(<-finished)']),
      step('checkout starts when the cart is done. The roof goes on last.', seq(at(11), [500, at(14)], [1200, at(17.5)]), ['v1-ready', 'for _, need := range step.Needs {']),
      step(`Done after **${run.total} seconds**. The yellow chain is the longest, each block on the next.`, seq(at(run.total, { chain: long, sends: [send('v1out', 'blk-web', 'fay', { text: 'shop', tone: 'back' })] }), [600, at(run.total, { chain: long, fay: { tag: ['new shop', 'ok'] } })]), ['v1-ready', 'return true'], 'yes', { key: true }),
      step(`**${ten.total} seconds** again, and seven workers never start. The chain decides.`, seq(look(ten, 0, { chain: long }), [400, look(ten, 1.6, { chain: long })], [1100, look(ten, 8, { chain: long })], [1800, look(ten, ten.total, { chain: long })]), ['v1-start', 'for running < v.workers {'], 'no', { key: true, ask: { text: 'Ten workers instead of three. **How long does the push take now?**', options, truth: ten.total } }),
      step('Ana changes only the text of the page, and pushes again.', seq(at2(0, { ana: says('page text'), sends: light('c', 'web') })), ['v1-start', 'report.next(&waiting)'], 'ride'),
      step(`All ten are built again, for **${next.total} seconds**. ${same} of them have the same squares as before.`, seq(at2(1.6), [400, at2(8)], [1100, at2(14)], [1800, at2(next.total, { fay: { tag: ['new shop', 'ok'] } })]), ['v1-start', 'finished <- v.exec(ctx, step, needs)'], 'no', { key: true }),
    ],
    end: { say: '<b>Fast, but forgetful.</b> It builds again what nobody has touched.', go: 'Next: v2, keep old results', bad: true },
  };
}

function three() {
  const store = new Map(shelf.store), rows = { ...prints };
  /* one push after the other, each with the shelf that the one before has left behind */
  const go = (repo) => { const run = plan({ version: 2, repo, store }); for (const [k, out] of run.saved) store.set(k, out); const had = { ...rows }, m = moment(run, run.total); for (const id of IDS) if (['done', 'cached'].includes(m.blocks[id].state)) rows[id] = m.blocks[id].bits; return { run, had, has: { ...rows } }; };
  const page = push(base, { kind: 'page' }, 1), a = go(page), added = push(page, { kind: 'fn', step: 'utils' }, 1), b = go(added), c = go(push(added, { kind: 'comment' }, 2));
  const at = (p, t, more = {}) => look(p.run, t, { shelf: t >= p.run.total ? p.has : p.had, ...more });
  const built = count(b.run, ['ran']), little = count(c.run, ['ran']), before = moment(a.run, a.run.total).blocks, after = moment(b.run, b.run.total).blocks;
  const tiles = (upto) => ({ name: 'checkout', old: before.checkout.bits, now: after.checkout.bits, changed: 3, upto });
  const options = [1, built, 10].map((n) => [`${n}`, n]);
  const done = { fay: { tag: ['new shop', 'ok'] } };
  const flying = IDS.filter((id) => id !== 'web').map((id, i) => send('f' + id, 'shelf-' + id, 'blk-' + id, { wait: i * 90, tone: 'back' }));
  return {
    steps: [
      step('New: every result is kept on a shelf, with the squares of what made it.', seq({ ...still(prints, { fay: { tag: ['has the shop', 'ok'] }, ana: {} }), version: 2, shelf: {} }, [200, { ...still(prints, { fay: { tag: ['has the shop', 'ok'] }, ana: {} }), version: 2, shelf: prints, sends: IDS.map((id, i) => send('s' + id, 'blk-' + id, 'shelf-' + id, { wait: i * 70, tone: 'back' })) }]), ['v2-look', 'v.save(key, result.Output)'], 'ride', { key: true }),
      step('The key holds the command, the variables, the files, and the results from below.', seq({ ...still(prints, { fay: WAIT }), version: 2, shelf: prints, look: 'checkout', tiles: { name: 'checkout', old: prints.checkout, now: prints.checkout, changed: -1 } }), ['v2-key', 'addAll("result", needs)'], 'soft'),
      step('Ana changes only the text of the page. utils asks the shelf first.', seq(at(a, -1, { ana: says('page text'), fay: WAIT, look: 'utils', sends: [{ k: 'p-in', from: 'ana', to: 'blk-web', ms: 460 }, send('p-back', 'shelf-utils', 'blk-utils', { wait: 500, tone: 'back' })] })), ['v2-look', 'if old, ok := v.load(key); ok {'], 'ride'),
      step('The same squares are there, so the old result flies in. No test runs.', seq(at(a, -1, { look: 'utils', sends: flying }), [650, at(a, .5, { sends: flying })]), ['v2-look', 'return fromCache(step, old)'], 'hit', { key: true }),
      step(`Nine blocks come from the shelf. Only the roof is built: **${a.run.total} seconds**, not 19.`, seq(at(a, 1.5), [500, at(a, a.run.total, done)]), ['v2-look', 'result := v.exec(ctx, step, needs)'], 'yes', { key: true }),
      step('Now Ana adds a function to utils. Its squares change at once.', seq(at(b, 0, { ana: says('utils'), fay: WAIT, sends: light('d', 'utils') })), ['v2-key', 'addAll("file", step.Files)'], 'ride', { key: true }),
      step(`**${built} of 10.** utils, and all that stands on it, although their own files are the same.`, seq(at(b, 2), [350, at(b, 5.5)], [950, at(b, 9)], [1550, at(b, 14)], [2150, at(b, b.run.total, done)]), ['v2-look', 'result := v.exec(ctx, step, needs)'], 'no', { key: true, ask: { text: 'A new function in utils. **How many of the ten blocks are built again?**', options, truth: built } }),
      step('Why checkout too? A result from below is part of its key, and that one is new.', seq(at(b, b.run.total, { tiles: tiles(0), look: 'checkout', ...done }), [350, at(b, b.run.total, { tiles: tiles(1), look: 'checkout', ...done })], [700, at(b, b.run.total, { tiles: tiles(2), look: 'checkout', ...done })], [1050, at(b, b.run.total, { tiles: tiles(3), look: 'checkout', ...done })], [1400, at(b, b.run.total, { tiles: tiles(4), look: 'checkout', ...done })]), ['v2-key', 'addAll("result", needs)']),
      step('styles and icons use nothing from utils. Their squares are still on the shelf.', seq(at(b, b.run.total, { look: 'styles', sends: [send('g-s', 'shelf-styles', 'blk-styles', { tone: 'back' }), send('g-i', 'shelf-icons', 'blk-icons', { tone: 'back', wait: 150 })], ...done })), ['v2-look', 'return fromCache(step, old)'], 'soft'),
      step('Next push: only a comment in utils is different.', seq(at(c, 0, { ana: says('a comment'), fay: WAIT, sends: [{ k: 'e-in', from: 'ana', to: 'blk-utils', ms: 460 }] }), [500, at(c, 2, { fay: WAIT })]), ['v2-key', 'addAll("file", step.Files)'], 'ride'),
      step(`**${little === 1 ? 'One' : little} of 10.** utils gives the same result as before, so nothing above it changes.`, seq(at(c, 3.6), [500, at(c, c.run.total, done)]), ['v2-key', 'addAll("result", needs)'], 'yes', { key: true, ask: { text: 'Only a comment is new in utils. **How many blocks are built this time?**', options: [['1', 1], [`${built}`, built], ['10', 10]], truth: little } }),
    ],
    end: { say: `<b>Only what can differ is built.</b> The comment cost ${c.run.total} seconds, not 19.`, go: null },
  };
}

export const stories = [one, two, three];
