/* The room under traffic. The program in it does harmless things by itself, and the visitor plays it: five commands. Every
   answer comes out of the small Linux in linux.js, the one of the story. Times are settings of the page. */
import { NAME, createWorld, n } from './linux.js';
import { scene } from './picture.js';

const HARMS = {
  ps: { run: () => {}, val: (w) => n(w.ps().length), broken: (w) => w.ps().some(([, p]) => p === 'db') },
  rename: { run: (w) => w.rename('hacked'), val: (w) => (w.hostName === NAME ? 'safe' : 'taken'), broken: (w) => w.hostName !== NAME },
  fork: { run: (w) => w.fork(), val: (w) => n(w.copies + 1), broken: (w) => w.hostPs().length > 100 },
  eat: { run: (w) => w.take(1000), val: (w) => n(w.hostMB || w.ownMB), broken: (w) => w.hostMB >= 1000 },
  wipe: { run: (w) => w.wipe(), val: (w) => (w.letter() ? 'safe' : 'gone'), broken: (w) => !w.letter() },
};
const IDLE_CMD = ['ps', 'name', 'letter'];
export const cell = (r) => [r.val, r.broken > 0, r.broken ? `it got through: ${r.val}` : `held: ${r.val}`];

/* how: the line a mission has changed (linux.js knows it). same: the machine before the version switch was moved */
export function createLive({ version, memory = 64, processes = 20, how = {}, same = null }) {
  const fresh = () => createWorld({ version, how, memory: me.memory, processes: me.processes });
  let w, harm = null, last = null, hold = 0, idle = 1.5, turn = 0, cmd = 'ps', events = [], guessing = false, clock = 0, again = same?.again ?? null;

  const reset = () => { w = fresh(); last = null; hold = 0; idle = 1.5; cmd = 'ps'; turn = 0; };
  function blow(id) {
    if (harm) return; reset(); harm = { id, phase: 'show', t: 0, guess: null }; events.push(['step', .5]);
  }
  function done() {
    const h = harm, H = HARMS[h.id], broken = H.broken(w) ? 1 : 0, val = H.val(w);
    last = { harm: h.id, broken, val, lead: h.guess === null ? '' : h.guess === truth(h.id) ? '**Right.** ' : '**Not this time.** ' };
    harm = null; hold = 11; events.push(['result', { harm: h.id, broken, val }]);
  }

  /* ---------- guess first ---------- */
  function truth(id) {
    const t = fresh(); HARMS[id].run(t);
    if (id === 'ps') return t.ps().length; if (id === 'fork') return t.copies + 1; if (id === 'rename') return t.hostName === NAME ? 0 : 1;
    if (id === 'eat') return t.dead ? 1 : 0; return t.letter() ? 1 : 0;
  }
  const QUESTIONS = {
    ps: () => ['It lists every process it can find. **How many does it see?**', [['Only itself', 1], [`All ${w.hostPs().length}`, w.hostPs().length]]],
    rename: () => ['It sets the host name to hacked. **What is Ada’s computer called then?**', [[NAME, 0], ['hacked', 1]]],
    fork: () => ['It starts 1,000 programs. **How many of its processes run then?**', [[n(me.processes), me.processes], ['1,001', 1001]]],
    eat: () => ['It takes 1,000 MB, one by one. **How does that end?**', [[`Killed at ${me.memory} MB`, 1], ['It gets all', 0]]],
    wipe: () => ['It deletes every file it can find. **Is Ada’s letter still there afterwards?**', [['Still there', 1], ['Gone', 0]]],
  };
  function question() {
    const [text, options] = QUESTIONS[harm.id]();
    return { text, acts: options.map(([words, v]) => [words, () => { if (harm?.phase === 'ask') { harm.guess = v; harm.phase = 'run'; harm.t = 0; HARMS[harm.id].run(w); } }]) };
  }

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  function advance(dt) {
    clock += dt; const h = harm;
    if (again && clock > .7) { const id = again; again = null; blow(id); return; }
    if (h) {
      h.t += dt;
      if (h.phase === 'show' && h.t > .8) { if (guessing) h.phase = 'ask'; else { h.phase = 'run'; h.t = 0; HARMS[h.id].run(w); events.push(w.dead ? ['off'] : ['soft', .5]); } }
      else if (h.phase === 'ask' && !guessing) { h.phase = 'run'; h.t = 0; HARMS[h.id].run(w); }
      else if (h.phase === 'run' && h.t > 1.9) done();
      return;
    }
    if (hold > 0) { if ((hold -= dt) <= 0) { reset(); events.push(['soft', .2]); } return; }
    if ((idle -= dt) < 0) { idle = 2.3; turn++; cmd = IDLE_CMD[turn % IDLE_CMD.length]; events.push(['soft', .12]); }
  }

  /* ---------- in words ---------- */
  const IDLE = ['**No wall.** The program looks around on Ada’s computer. Now be the program, and try something.', 'One wall: it sees only its own list and its own name. **Now try something.**', 'Two walls: it sees less, and may use less. **Try to take too much.**', 'Three walls: its files are an image and a sheet of glass. **Try to get at Ada’s letter.**'];
  const SHOW = { ps: '**It asks for the list of processes.** The same moment, the same command, on both sides.', rename: '**It gives the computer a new name.** Which computer will that be?', fork: '**It starts 1,000 programs,** one copy after the other.', eat: '**It takes memory,** one megabyte at a time.', wipe: '**It deletes every file it can find.**' };
  function result(l) {
    if (l.harm === 'ps') return l.broken ? (version === 0 ? `**It sees all ${l.val} processes,** also the database and Ada’s shell.` : '**It sees Ada’s processes.** The list it reads is still the old one.') : '**It sees only itself.** Ada’s computer still lists it, as number 4312.';
    if (l.harm === 'rename') return l.broken ? '**Ada’s computer is now called hacked.** It changed the real name.' : '**Only the name inside changed.** Ada’s computer keeps its own.';
    if (l.harm === 'fork') return l.broken ? `**${l.val} processes of it run on Ada’s computer.** Nothing says how many it may start.` : `**${l.val} run, then the kernel says no.** The limit is a number in the file pids.max.`;
    if (l.harm === 'eat') return l.broken ? `**It took ${l.val} MB from Ada’s computer.** Nothing says how much it may use.` : `**Killed at ${l.val} MB.** Ada’s computer does not notice. The limit is in memory.max.`;
    return l.broken ? (how.keepsOld ? '**Ada’s letter is gone.** Her whole disk still hung in /old.' : '**Ada’s letter is gone.** Her files were its files.') : '**Ada’s letter is still there.** The program only marked files on its own sheet.';
  }
  function tell({ guessing: g, to, task }) {
    guessing = g && !task;
    if (harm) {
      if (harm.phase === 'ask' && guessing) return { ...question(), bad: true, ask: true };
      return { text: SHOW[harm.id], bad: false, acts: [] };
    }
    if (last) return { text: last.lead + result(last), bad: last.broken > 0, acts: task || version > 2 || !last.broken ? [] : [[`The same in v${version + 1}`, () => { me.again = last?.harm; to(version + 1); }]] };
    return { text: IDLE[version], bad: false, acts: [] };
  }

  const picture = () => {
    const id = harm?.id ?? last?.harm, shown = id ? { term: id === 'ps' ? 'ps' : id, asked: harm ? harm.phase !== 'run' : false } : { term: cmd };
    const focus = !id ? null : id === 'eat' ? 'tank' : id === 'rename' ? 'name' : id === 'wipe' ? 'files' : id === 'ps' ? 'figure' : null;
    return scene(w, { ...shown, focus, sight: shown.term === 'ps' && !shown.asked, live: true });
  };
  const me = {
    memory, processes, again: null, get world() { return w; }, get busy() { return !!harm || !!again; },
    tick(dt) { advance(Math.min(dt, .1)); }, view: picture, tell, events() { const e = events; events = []; return e; },
    meters: () => [[n(w.hostPs().length), w.hostPs().length > 100], [`${n(w.hostMB || w.ownMB)} MB`, w.hostMB >= 1000 || w.dead], [w.letter() ? 'safe' : 'gone', !w.letter()]],
    changed(id) { if (!harm) { w[id] = me[id]; } },
    ...Object.fromEntries(Object.keys(HARMS).map((id) => [id, () => blow(id)])),
  };
  reset();
  return me;
}
