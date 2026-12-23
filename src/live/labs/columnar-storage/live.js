/* The file while questions keep coming. Nia asks, the head runs, and every byte count comes from file.js. A harm is a
   question, shuffled rows, or a late order. The answer is compared with the one that looking at every order gives, so a
   lost order is found and not assumed. How fast the head runs is a setting of this simulation. */
import { ask, kb, layout, table } from './file.js';
import { TITLE, view } from './story.js';

const RUN = 1.7, HOLD = 1.8, WRITE = 1.3, SHOW = 6, LOOP = ['sum', 'day3', 'order17'];
const RIGHT = { sum: 4000, day3: 500, order17: 1 };

export function createLive({ version = 0, how = {}, same = null } = {}) {
  const live = { version, how, result: null };
  let turn = same?.turn ?? 0, asked = 0, total = 0, t = -0.9, q = LOOP[turn % 3], data = 'sorted', counted = false, events = [], job = null, shown = 0, guessMode = false, guess = null, reply = null;

  const answer = () => ask(version, q, data, how);
  const share = (a) => (a.read > a.size * 0.75 ? 'all' : a.read > a.size * 0.25 ? 'half' : 'little');

  /* ---------- breaking it ---------- */
  function trouble(what) {
    if (job) return;
    live.result = null; reply = guess = null;
    job = { what, stage: 'ready', at: 0 };
    data = what === 'shuffle' ? 'shuffled' : what === 'late' ? 'late' : 'sorted';
    q = what === 'shuffle' || what === 'late' ? 'day3' : what;
    t = 0; counted = false; events.push(['off']);
  }
  for (const id of ['sum', 'day3', 'order17', 'shuffle', 'late']) live[id] = () => trouble(id);
  function start() { if (job?.stage !== 'ready') return; job.stage = job.what === 'late' ? 'write' : 'read'; job.at = 0; t = 0; events.push(['ride']); }

  function count() { counted = true; asked++; total += answer().read; }
  function finish() {
    const a = answer(), v2 = ask(2, q, data);
    const lost = RIGHT[q] - a.count, longer = how.words ? Math.max(0, a.read - v2.read) : 0;
    const r = { harm: job.what, read: a.read, size: a.size, opened: a.opened, lost, longer, broken: lost ? 1 : longer ? 1 : 0, version };
    live.result = r; shown = 0; job = null;
    if (guess) { reply = guess === share(a) ? 'Right.' : 'Not this time.'; events.push([guess === share(a) ? 'yes' : 'no']); guess = null; } else events.push([r.broken ? 'no' : 'hit']);
    events.push(['result', r]);
  }

  live.tick = (dt) => {
    if (job) {
      job.at += dt;
      if (job.stage === 'ready') { if (!guessMode && job.at > 1.1) start(); return; }
      if (job.stage === 'write') { t = Math.min(1, job.at / WRITE); if (job.at > WRITE + 0.3) { job.stage = 'read'; job.at = 0; t = 0; } return; }
      t = Math.min(1, job.at / RUN);
      if (t >= 1) { if (!counted) count(); if (job.at > RUN + 0.4) finish(); }
      return;
    }
    if (live.result) { shown += dt; if (shown > SHOW) { live.result = null; reply = null; data = 'sorted'; turn++; q = LOOP[turn % 3]; t = -0.6; counted = false; } return; }
    t += dt / RUN;
    if (t >= 1 && !counted) { count(); events.push(['soft', 0.4]); }
    if (t >= 1 + HOLD / RUN) { turn++; q = LOOP[turn % 3]; t = -0.2; counted = false; data = 'sorted'; }
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = () => { live.result = null; };
  Object.defineProperties(live, { busy: { get: () => !!job }, turn: { get: () => turn } });

  live.meters = () => [[String(asked), false], [kb(total), false], [asked ? kb(Math.round(total / asked)) : '0 B', false]];

  live.view = (room) => {
    const writing = job?.stage === 'write', p = Math.max(0, Math.min(1, t)), a = answer(), r = live.result;
    const wrong = r?.broken ? (r.lost ? `${a.count} orders, not ${RIGHT[q]}` : `v2 reads ${kb(ask(2, q, data).read)}`) : null;
    return view({
      data, layout: version, how, gates: version >= 2, q: writing ? 'write' : q, run: writing || (job ? job.stage === 'read' : t > 0), t: p,
      who: writing ? 'The shop writes' : 'Nia asks', title: writing ? TITLE.write : TITLE[q], bars: !writing, wrong, mark: q === 'order17' && !writing ? { id: 17 } : undefined,
    }, true)(room);
  };

  /* ---------- in words ---------- */
  const what = { sum: 'Nia adds up the amounts of **all orders.**', day3: 'Nia wants the amounts of **day 3 only.**', order17: 'Nia wants to see **all of order 17.**', shuffle: 'The same orders, **shuffled.** Then Nia asks for day 3.', late: 'An order of day 3 arrives **after day 8.** The file is written again.' };
  const idle = [
    'v0 keeps each order in one piece. **For one column it reads all of them.**',
    'v1 keeps each column in one piece. **One whole order is now spread over four.**',
    'v2 has a gate on each group. **A group that cannot help is never read.**',
    'v3 writes repeated values once. **The same answers come from a shorter file.**',
  ];
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    guessMode = guessing;
    if (job?.stage === 'ready') {
      if (!guessing) return { text: what[job.what], acts: [['Run it', start]] };
      const say = (g) => () => { guess = g; start(); };
      return { text: `${what[job.what]} How much of the file is read?`, ask: true, acts: [['Over 3/4', say('all')], ['In between', say('half')], ['1/4 or less', say('little')]] };
    }
    if (job) return { text: job.stage === 'write' ? 'No block has a gap, so **every byte is written again.**' : 'The head runs. **What it touches lights up,** the rest stays dark.', acts: [] };
    if (live.result) {
      const r = live.result;
      return { text: (reply ? `**${reply}** ` : '') + verdict(r, version), bad: r.broken > 0, acts: !task && version < 3 && !r.broken ? [[`Try v${version + 1}`, () => to(version + 1)]] : [] };
    }
    return { text: idle[version], acts: !task && asked > 2 && version < 3 ? [[`Try v${version + 1}`, () => to(version + 1)]] : [] };
  };
  return live;
}

export function verdict(r, version) {
  if (r.lost) return `**A wrong answer, and no error.** ${r.lost === 1 ? 'One order of day 3 is' : `${r.lost} orders are`} missing, because a gate stayed shut.`;
  if (r.longer) return `**${kb(r.read)}, more than v2 reads.** A word list for values that are all different only adds bytes.`;
  const read = `**${kb(r.read)} of ${kb(r.size)}.**`;
  if (r.harm === 'order17') return [`${read} v0 knows the place of order 17 and reads that one order.`, `${read} One order is in four bands, so v1 reads all four.`, `${read} Only one group has order 17, and v2 reads that group.`, `${read} Only one group has order 17, and its blocks are short.`][version];
  if (r.harm === 'sum') return [`${read} v0 passes over every column to reach the amounts.`, `${read} v1 reads the band of the amounts and nothing else.`, `${read} All 4 gates open, because Nia wants every order.`, `${read} Amounts are all different, so v3 cannot make them shorter.`][version];
  if (r.harm === 'shuffle') return version < 2 ? `${read} ${version ? 'v1 reads both bands, whatever the order is.' : 'v0 reads everything, whatever the order is.'}` : `${read} Every gate says 1 to 8 now, so all 4 groups open.`;
  if (r.harm === 'late') return version < 2 ? `${read} The late order is found, and ${version ? 'two bands are read.' : 'the whole file is read.'}` : `${read} The last gate says 3 to 8 now, so 2 groups open.`;
  return [`${read} v0 reads every order to find day 3.`, `${read} v1 reads all 8 days, and then all amounts.`, `${read} One gate opens, and three groups stay shut.`, `${read} One gate opens, and its days are only two runs.`][version];
}

export const cell = (r) => [r.read < 1000 ? '0.2' : String(Math.round(r.read / 1000)), r.broken > 0, `${kb(r.read)} read${r.broken ? ', and it goes wrong' : ''}`];
