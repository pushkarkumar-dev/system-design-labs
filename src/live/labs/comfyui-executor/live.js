/* Orders for pictures come in, one after the other, for "Break it" and the missions. The executors of graph.js run them, and
   this file plays what their log says. How long a machine works and how fast a model moves are settings: SEC and SPEED. */
import { PARTS, cost, createExecutor, inOrder, order } from './graph.js';
import { big, scene } from './scene.js';
import { keysOf, noise, sets } from './story.js';

export const SEC = { 4: 1.1, 6: .4, 7: .4, 5: .15, 3: 1.7, 8: .4, 9: .3 }, SPEED = 5000, SMALL = 6000;          // seconds of each node, MB a second, MB of a small GPU
const LOOK = .09, OUT = .3, FULL = 1.1, PAUSE = 1.5, REMEMBER = 12, ALL = Object.values(PARTS).reduce((a, b) => a + b, 0);  // a look into the cache, a model that goes out, a crash, between two orders, how long a result stays
const WHO = ['dog', 'fox', 'owl', 'bear', 'frog', 'mouse', 'duck', 'cat'], WHERE = ['red', 'blue', 'green', 'white', 'old'], FILES = ['paint', 'comic', 'clay', 'ink', 'film', 'toon'], AVOID = ['blur, text', 'dark, blur', 'text, noise', 'blur, frame'];
const CARDS = { 4: 'swap', 6: 'word', 9: 'name', 3: 'seed', 7: 'avoid' }, IDS = Object.keys(SEC), COUNT = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'All seven'];
/* the picture that belongs to an order: everything made anew, on a GPU that is big enough */
const right = (w) => createExecutor({ mb: 1e6 }).run(w).image.pixels.join();

export function createLive({ version = 0, text = '', gpu = 12, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, text, gpu, result: null }, mission = Object.keys(how).length > 0, still = how.wire === false; let E = createExecutor({ version, mb: gpu * 1000, how });
  let now = same ? { ...same.now } : { seed: 5 + Math.floor(random() * 90), text: 'a cat on a red sofa', file: 'photo', name: 'cat', avoid: 'text, watermark' }, last = null, job = null, rest = 0, hold = null, asked = null, shown = 0, events = [], turn = same?.turn ?? 0, shots = same ? [...same.shots] : [], serial = same?.serial ?? 0;

  /* ---------- one order ---------- */
  function play(o, kind, M = E) {
    rest = 0; const w = order(o), run = M.run(w), ids = inOrder(w), real = keysOf(w), keys = keysOf(w, how); let at = 0, i = 0;
    const parts = M.log.map((e) => { const node = typeof e.thing === 'string', id = ids[i], from = at; at += { ran: SEC[id], cached: LOOK, in: e.thing.mb / SPEED, out: OUT, full: FULL }[e.what]; if (node) i++; return { ...e, id, from, to: at }; });
    const differ = (now, then) => (then && M === E ? IDS.filter((id) => now[id] !== then[id]) : IDS), fresh = differ(keys, last?.keys), need = differ(real, last?.real).length, kept = new Set(parts.filter((p) => p.what === 'cached').map((p) => p.id)), starts = parts.some((p) => p.what === 'ran' && p.id === '3');
    job = { o, w, kind, M, run, parts, keys, fresh, need, kept, sec: at, t: 0, ...cost(M.log), raw: starts ? noise(w, run.results, 0) : null, clear: run.results[3]?.[0], wrong: !run.failed && run.image.pixels.join() !== right(w), first: !last || M !== E }; if (M === E) last = { keys, real }; return job;
  }
  const next = () => { now = { ...now, file: 'photo', seed: still ? now.seed : now.seed + 1 }; play(now, still && last ? 'same' : 'seed'); };
  const words = () => { let t = now.text; while (t === now.text) { const n = turn++; t = `a ${WHO[n % WHO.length]} on a ${WHERE[Math.floor(n / WHO.length) % WHERE.length]} sofa`; } return t; };
  const shot = () => { if (job.run.failed) return false; shots.push({ id: ++serial, pixels: job.run.image.pixels, wrong: job.wrong }); if (shots.length > 5) shots.shift(); return true; };
  function end() {
    if (shot()) events.push(['soft', .5]); else events.push(['hit']);
    rest = job.run.failed || job.wrong ? 2.4 : PAUSE; if (hold) { const harm = hold.harm; hold = null; judge(harm); } if (job.M === E && job.o.file !== 'photo') now = { ...now, file: 'photo' };
  }

  /* ---------- breaking it ---------- */
  const start = (harm, o, M) => { if (job.t < job.sec) shot(); live.result = null; asked = null; if (o) now = { ...now, ...o }; hold = { harm }; play(now, harm, M); };
  live.name = () => start('name', { name: 'cat-' + (2 + turn++) }); live.word = () => start('word', { text: words() }); live.swap = () => { const n = turn++; start('swap', { file: FILES[n % FILES.length] + (n < FILES.length ? '' : '-' + (1 + Math.floor(n / FILES.length))) }); };
  live.small = () => start('small', null, createExecutor({ version, mb: SMALL, how }));
  live.can = (what) => !hold && (what === 'seed' || what === 'avoid'); live.press = (what) => { live.result = null; if (what === 'seed') { now = { ...now, seed: now.seed + 1 }; play(now, 'seed'); } if (what === 'avoid') { now = { ...now, avoid: AVOID[turn++ % AVOID.length] }; play(now, 'avoid'); } };
  live.changed = (id) => {
    if (id === 'text' && live.text.trim() && !hold) { now = { ...now, text: live.text.trim() }; live.result = null; play(now, 'own'); }
    if (id === 'gpu') { E = createExecutor({ version, mb: live.gpu * 1000, how }); last = null; if (!hold) { live.result = null; play(now, 'gpu'); } }
  };
  function done(r) { live.result = { ...r, broken: r.broken || 0 }; shown = 0; events.push(['result', live.result]); }
  function judge(harm) {
    const { ran, mb, run, wrong } = job, full = job.parts.find((p) => p.what === 'full'), miss = full && full.thing.mb - full.free;
    if (wrong) return done({ harm, broken: 1, cell: ['old', true, 'The old picture came again'], found: 'The old picture came again', text: `**${harm === 'word' ? 'The words are new' : 'The file is new'}, and the picture is the old one.** ${COUNT[ran]} of the seven machines ran. The others said that nothing had changed.` });
    if (full && how.once && harm === 'swap') return done({ harm, broken: 1, cell: ['fails', true, 'The GPU is full'], found: `No picture, for want of ${big(miss)} MB`, text: `**No picture, and only ${big(miss)} MB are missing.** One model made room, and that was not enough.` });
    if (harm === 'name') return done(ran > 1 ? { harm, broken: ran - 1, go: 1, cell: ['7 ran', true, 'All seven machines ran'], found: `${COUNT[ran - 1]} machines ran for nothing`, text: '**All seven ran, for another name.** The picture is the same as before, square by square.' } : { harm, cell: ['1 ran', false, 'Only the last machine ran'], text: '**Only the last machine ran.** It saves the same picture under another name. Everything before it came out of the cache.' });
    if (harm === 'word') return done(ran > 4 ? { harm, broken: ran - 4, go: 1, cell: ['7 ran', true, 'All seven machines ran'], found: `${COUNT[ran - 4]} machines ran for nothing`, text: '**All seven ran.** The file, the words to avoid and the empty picture were the same as before, and v0 made all three again.' } : { harm, cell: [`${ran} ran`, false, `${COUNT[ran]} machines ran`], text: `**${COUNT[ran]} ran: the words, and everything after them.** The change runs down the cables. The other ${COUNT[7 - ran].toLowerCase()} never woke up.` });
    if (harm === 'swap') return done(full ? { harm, broken: 1, go: 2, cell: ['fails', true, 'No picture, the GPU is full'], found: 'The picture never came', text: `**No picture.** The ${full.thing.part === 'model' ? 'big' : 'new'} model needs ${big(full.thing.mb)} MB, and ${big(full.free)} are free. The old models are still in there, and v1 never takes one out.` } : version ? { harm, cell: [`${ran} ran`, false, `It works, and ${ran} machines ran`], text: `**It works.** What was not used for the longest time went out, and ${big(mb)} MB came in. Only the empty picture was there already.` } : { harm, cell: ['7 ran', false, 'It works, and all seven ran'], text: '**It works.** v0 empties the GPU before every order. That is slow, but the GPU never fills up.' });
    done(full ? { harm, broken: 1, go: 2, cell: ['fails', true, 'No picture, the GPU is full'], found: 'The picture never came', text: `**No picture.** The text model is still in the GPU when the big one comes. ${big(full.thing.mb)} MB are needed, and ${big(full.free)} are free.` } : { harm, cell: ['works', false, `It works with ${big(SMALL)} MB`], text: `**It works.** When the words are done, their model goes out, and the big one has room. The three never have to be there at the same time.` });
  }

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    shown += dt; if (live.result && shown > REMEMBER) { live.result = null; asked = null; } if (hold && !hold.free) return;
    if (rest > 0) { rest -= dt; if (rest <= 0) next(); return; }
    const was = job.t; job.t += dt; for (const p of job.parts) if (p.from >= was && p.from < job.t) events.push(p.what === 'cached' ? ['soft', .12] : p.what === 'in' ? ['step', .1 + p.thing.mb / 20000] : p.what === 'out' ? ['step', .5] : p.what === 'full' ? ['off'] : ['step', .2 + SEC[p.id] / 8]);
    if (job.t >= job.sec) end();
  };
  live.events = () => { const l = events; events = []; return l; };
  Object.defineProperties(live, { busy: { get: () => !!hold }, now: { get: () => now }, shots: { get: () => shots }, serial: { get: () => serial }, turn: { get: () => turn }, job: { get: () => job } });
  const soFar = () => cost(job.parts.filter((p) => p.from <= job.t));
  live.meters = () => { const { ran, mb } = soFar(), failed = job.run.failed && job.t >= job.sec; return [[`${ran} of 7`, ran > job.need], [`${big(mb)} MB`, false], [failed ? 'no picture' : `${Math.min(job.t, job.sec).toFixed(1)} s`, !!failed]]; };

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const { parts, w, M, run, kept } = job, over = job.t >= job.sec, n = over ? parts.length - 1 : Math.max(0, parts.findIndex((p) => p.to > job.t)), p = parts[n], card = {}, slim = room.narrow;
    for (const id of IDS) card[id] = kept.has(id) ? 'done' : 'wait'; for (const q of parts.slice(0, n)) if (q.what === 'ran') card[q.id] = 'done'; else if (q.what === 'cached') card[q.id] = 'cached';
    card[p.id] = p.what === 'full' ? 'fail' : p.what === 'cached' ? 'cached' : over ? 'done' : 'run'; const at3 = parts.find((q) => q.id === '3' && q.what === 'ran'), samples = at3 && job.t >= at3.from, been = card[3] === 'cached';
    const mineFile = w[4].inputs.ckpt_name, open = card[4] === 'run', files = version ? [...new Set([...M.cache.values()].flat().filter((o) => o?.mb).map((o) => o.file))].filter((f) => f !== mineFile || !open) : open ? [] : [mineFile], show = [...new Set(['photo.safetensors', mineFile, ...files.reverse()])].filter((f) => files.includes(f)).slice(0, 2);
    const inside = (f, part) => p.models.some((m) => m.file === f && m.part === part), ram = show.flatMap((file) => Object.entries(PARTS).map(([part, mb]) => ({ file, part, mb }))).filter((m) => !inside(m.file, m.part)), want = p.what === 'full' ? p.thing : p.what === 'out' ? parts.slice(n).find((q) => q.what === 'in' || q.what === 'full').thing : null;
    const mine = job.kind, changed = { name: '9', word: '6', own: '6', swap: '4', avoid: '7', seed: '3' }[mine], said = changed && !job.first ? { [changed]: [{ name: 'another name', word: 'one new word', own: 'your words', swap: 'another file', avoid: 'other words', seed: 'a new seed' }[mine], 'gold', { name: 'new name', word: 'new word', own: 'yours', swap: 'new file', avoid: 'new words', seed: 'new seed' }[mine]] } : {}; if (changed === '3' && version) delete said[3];
    const failed = over && run.failed, v = scene({
      card, sets: sets(w), keys: version ? job.keys : null, fresh: version && !job.first ? job.fresh : [], gpu: p.models, ram, files: show, mb: M.mb, live: true, slow: p.what === 'in' ? Math.max(260, 900 * (p.to - p.from)) : 300, loud: p.what === 'in' || p.what === 'out' ? `${p.thing.file}:${p.thing.part}` : null,
      light: over ? [] : Object.values(w[p.id].inputs).filter(Array.isArray).map((l) => l[0]), latent: samples ? (job.t < at3.from + .12 ? job.raw : job.clear) : been ? job.clear : null, clear: samples ? 1000 * (SEC[3] - .3) : 260, said, press: hold ? {} : CARDS,
      picture: over && !failed ? run.image.pixels : null, wrong: over && job.wrong, want, tight: p.what === 'full', wantSays: p.what === 'full' ? `${big(p.free)} MB are free` : undefined, jolt: p.what === 'full' && job.t - p.from < .1 ? .6 : 0,
      shots: slim ? null : shots.map((s, i) => ({ ...s, big: over && !failed && i === shots.length - 1, slot: shots.length - 1 - i - (over && !failed ? 1 : 0) })),
    }, room); return v;
  };

  /* ---------- what stands on top ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (words, ...acts) => ({ text: words, acts }), { ran, run, kind } = job;
    if (hold && !hold.free) {
      if (!guessing || task) hold.free = true; else {
        const answer = (yes) => () => { hold.free = true; asked = yes ? 'Right.' : 'Not this time.'; events.push([yes ? 'yes' : 'no']); }, count = (...l) => l.map((n) => [COUNT[n], answer(n === ran)]), works = [['Yes', answer(!run.failed)], ['No', answer(!!run.failed)]];
        return { ask: true, ...{ name: { text: 'The same picture, only its name is another one. **How many of the seven machines run?**', acts: count(1, 3, 7) }, word: { text: `One word is new: ${job.o.text}. **How many of the seven machines run?**`, acts: count(1, 4, 7) }, swap: { text: `Another file, with three other models of ${big(ALL)} MB. **Does the picture come?**`, acts: works }, small: { text: `The same program on a small computer. The GPU has ${big(SMALL)} MB, the models have ${big(ALL)}. **Does the picture come?**`, acts: works } }[hold.harm] };
      }
    }
    if (hold) return is({ name: 'The same picture, only its name is another one.', word: `One word is new: **${job.o.text}**.`, swap: `Another file, with three other models of ${big(ALL)} MB.`, small: `The same program on a small computer. **Its GPU has ${big(SMALL)} MB.**` }[hold.harm]);
    if (live.result) { const r = live.result; return { text: (asked ? `**${asked}** ` : '') + r.text, bad: r.broken > 0, acts: r.go && !task ? [[`Try v${r.go}`, () => to(r.go)]] : [] }; }
    const over = job.t >= job.sec, full = job.parts.find((p) => p.what === 'full'); if (over && full) return { text: `**No picture.** The ${{ model: 'big model', clip: 'text model', vae: 'decoder' }[full.thing.part]} needs ${big(full.thing.mb)} MB, and ${big(full.free)} are free.`, bad: true, acts: [] };
    if (over && job.wrong) return { text: '**This is not the picture that was ordered.** It is an old one.', bad: true, acts: [] };
    if (kind === 'own') return is(over ? `Your words, your picture. **${COUNT[ran]} of the seven machines ran for it.**` : 'Your words are on their way. **Watch which machines wake up.**'); if (kind === 'avoid') return is(`Other words to avoid. **${COUNT[ran]} of the seven machines run.**`);
    if (kind === 'same') return is('The same order again and again. **Nothing runs, and the picture is right.**'); if (job.first) return is(version ? 'The first order. **Nothing is in the cache yet**, so all seven machines run.' : 'The first order. **All seven machines run**, one after the other.');
    if (mission) return is('Every order has a new seed. **Three machines run, and every picture is right.**');
    return is(version ? 'Every order has a new seed. Four results come out of the cache, three machines run. **Press a machine to change something else.**' : 'Only the seed is new in every order. Three machines have something new to do, and all seven run. **Press a machine to change something else.**');
  };
  next(); return live;
}
/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => r.cell;
