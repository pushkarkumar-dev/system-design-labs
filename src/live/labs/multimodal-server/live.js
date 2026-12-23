/* The server under traffic, for "Break it" and the missions. Three people send their pictures and ask for a row. Every answer
   is computed by model.js when its turn comes, then shown at the speed of the dial: a place that goes through the model takes
   1 / rate seconds here. That speed and how often someone asks are settings of this simulation, not measurements. */
import { SIDE, SQUARES, answer, board, pictureCache, rowsOf } from './model.js';
import { passRange, render } from './art.js';

const ARRIVES = 1.3, REST = .9, REMEMBER = 12, LINE = 8;       // seconds between questions, to read an answer, to keep a result; longest queue
const NAMES = ['Ana', 'Ben', 'Cai'];
const PICTURES = [['CATS', 'DOGS', 'OWLS', 'BEES'], ['MILK', 'EGGS', 'RICE', 'SALT'], ['RAIN', 'SNOW', 'WIND', 'MIST']];
const OTHER = ['BOAT', 'TRAM', 'BIKE', 'TAXI', 'SOUP', 'CAKE', 'PLUM', 'PEAR', 'BLUE', 'PINK', 'GOLD', 'GRAY'];
const same4 = (s) => s.replace(/_/g, ' ').trim();
const typed = (text) => { const w = String(text).toUpperCase().replace(/[^A-Z ]/g, '').split(/ +/).filter(Boolean); return w.length ? board(Array.from({ length: SIDE }, (_, i) => w[i] || '')) : null; };

export function createLive({ version = 1, rate = 45, text = '', how = {}, same = null, random = Math.random } = {}) {
  const live = { version, rate, text, result: null };
  const people = same ? same.people : NAMES.map((name, i) => ({ name, file: name.toLowerCase() + '.png', rows: board(PICTURES[i]), row: 1 + i }));
  const cache = pictureCache({ name: how.byName ? (rows, file) => file : (rows) => rows });
  const order = Array.from({ length: SQUARES }, (_, i) => i), exchange = (i, j) => { [order[i], order[j]] = [order[j], order[i]]; };
  let queue = [], job = null, wait = .2, shown = 0, events = [], hold = null, asked = null, picked = null, turn = same ? same.turn : 0, right = same?.right ?? 0, total = same?.total ?? 0, last = same?.last ?? 0, spare = 0, serial = same?.serial ?? 0;

  const words = () => OTHER[Math.floor(random() * OTHER.length)];
  const request = (p, more = {}) => ({ id: serial++, who: p, rows: p.rows, file: p.file, row: p.row, ...more });
  const next = () => { const p = people[turn++ % people.length]; p.row = 1 + (p.row % SIDE); return request(p); };
  /* the model's answer to one request, with the work it takes in this version */
  function start(r) {
    const got = answer(version, r.rows, r.row, cache, { ...how, file: r.file }), want = rowsOf(r.rows)[r.row - 1];
    let sum = 0; const ends = got.steps.map((w) => (sum += w.places));
    job = { ...r, got, want, ends, done: 0, written: 0, ok: got.said === want, over: 0 };
  }
  for (let i = 0; i < 2; i++) queue.push(next());

  /* ---------- breaking it ---------- */
  const lastAsked = () => job?.who || people[0];
  function harm(kind, r, extra = {}) { live.result = null; asked = null; picked = null; hold = { kind, ...extra }; job = null; queue = queue.filter((q) => q.who !== r.who); start({ ...r, kind, ...extra }); }
  live.swap = () => {
    const p = lastAsked(), at = (p.row - 1) * SIDE, l = [...p.rows], old = version === 0 || how.average ? answer(version, p.rows, p.row, null, how).said : '';
    const j = [1, 2, 3].find((q) => l[at + q] !== l[at]) || 1; [l[at], l[at + j]] = [l[at + j], l[at]]; p.rows = l.join(''); exchange(at, at + j);
    harm('swap', request(p), { old });
  };
  live.again = () => {
    const p = lastAsked(); if (version === 3) answer(3, p.rows, p.row, cache, { ...how, file: p.file });      // it was asked before, so it is on the shelf
    p.row = 1 + (p.row % SIDE); harm('again', request(p));
  };
  live.file = () => {
    const p = lastAsked(), old = rowsOf(p.rows)[p.row - 1];
    if (version === 3) answer(3, p.rows, p.row, cache, { ...how, file: p.file });      // the old file was asked about before
    const rows = rowsOf(p.rows); let w = words(); while (w === old) w = words(); rows[p.row - 1] = w; p.rows = board(rows); harm('file', request(p), { old });
  };
  live.changed = (id) => {
    if (id !== 'text') return; const rows = typed(live.text); if (!rows) return;
    const you = { name: 'You', file: 'you.png', rows, row: 1 }; const k = people.findIndex((p) => p.name === 'You'); if (k >= 0) { you.row = 1 + (people[k].row % SIDE); people[k] = you; } else people.push(you);
    queue = [request(you), ...queue.filter((q) => q.who.name !== 'You')]; job = null; wait = 0; hold = null; live.result = null;
  };
  live.can = (what) => !hold && !!job && String(what).startsWith('sq:');
  live.press = (what) => {
    const i = +String(what).split(':')[1]; if (!job) return; if (picked === null || picked === i) { picked = picked === i ? null : i; return; }
    const p = job.who, l = [...p.rows]; [l[i], l[picked]] = [l[picked], l[i]]; exchange(i, picked); p.rows = l.join(''); p.row = 1 + Math.floor(i / SIDE); picked = null; queue.unshift(request(p)); job = null; wait = 0; events.push(['step', .4]);
  };

  function judge() {
    total++; if (job.ok) right++; last = job.got.places; events.push([job.ok ? 'yes' : 'no']);
    if (job.kind !== hold?.kind || !hold) return;
    const { got, ok, want } = job, said = `**${same4(got.said) || 'nothing'}**`, row = `Row ${job.row} is ${same4(want)}`;
    let cell, found, textNow, go = null;
    if (hold.kind === 'swap') {
      if (ok) { cell = ['seen', false, 'It reads the new row']; textNow = `${row} now, and it says ${said}. It sees where each letter stands.`; }
      else { cell = [version ? 'wrong' : 'blind', true, version ? 'A wrong answer' : 'It does not see the change']; textNow = version && !how.average ? `${row} now. It says ${said}.` : got.said === hold.old ? `${row} now. It says ${said}, the same as before the swap. **An average has no order.**` : `${row} now, and it says ${said}. **An average has no order.**`; go = version ? null : 1; }
    } else if (hold.kind === 'again') {
      const full = got.places > 6 && version > 0; cell = [String(got.places), !ok || full, `${got.places} places computed`];
      textNow = !ok ? `It says ${said}. ${row}.` : full ? `Right, but **${got.places} places** went through the model, and the picture had not changed.` : `**${got.places} places.** The squares came from the shelf.`; go = version === 0 ? 1 : version < 3 ? version + 1 : null; found = !ok ? 'A wrong answer' : full ? 'The same picture, computed again' : 'Nothing was computed twice';
    } else {
      const stale = !ok && version === 3; cell = ok ? ['new', false, 'It reads the new file'] : [stale ? 'old' : 'wrong', true, stale ? 'The old answer' : 'A wrong answer'];
      textNow = ok ? `${row} in the new file, and it says ${said}.` : stale ? `It says ${said}, the **old** row. ${row} now. The shelf knew the file by its name.` : `It says ${said}. ${row}.`; go = version === 0 ? 1 : null;
    }
    live.result = { harm: hold.kind, broken: ok ? 0 : 1, cell, found: found || cell[2], text: textNow, go }; shown = 0; hold = null; events.push(['result', live.result]);
  }

  live.tick = (dt) => {
    shown += dt; if (live.result && shown > REMEMBER) { live.result = null; asked = null; }
    if (hold && !hold.free && hold.guessing) return;
    spare += dt; while (spare >= ARRIVES) { spare -= ARRIVES; if (queue.length < LINE && !hold) queue.push(next()); }
    if (!job) { if ((wait -= dt) <= 0 && queue.length) start(queue.shift()); return; }
    if (job.done < job.got.places) {
      job.done = Math.min(job.got.places, job.done + dt * live.rate);
      while (job.written < job.ends.length && job.done >= job.ends[job.written]) { job.written++; events.push(['soft', .25]); }
      if (job.done >= job.got.places) judge();
    } else if ((job.over += dt) > (job.kind ? 2.6 : REST)) { wait = 0; if (queue.length) start(queue.shift()); }
  };
  live.events = () => { const l = events; events = []; return l; };
  Object.defineProperties(live, { busy: { get: () => !!hold }, people: { get: () => people }, turn: { get: () => turn }, right: { get: () => right }, total: { get: () => total }, last: { get: () => last }, serial: { get: () => serial }, job: { get: () => job } });
  live.meters = () => [[total ? `${right} of ${total}` : '0', right < total], [String(last), last > 22], [String(queue.length), queue.length >= LINE - 2]];

  live.view = (room) => {
    const kept = version === 3 ? [...cache.kept.keys()] : null, j = job;
    const owner = (key) => people.find((p) => (how.byName ? p.file === key : p.rows === key));
    const melted = version === 0 || how.average, done = !!j && j.done >= j.got.places;
    /* where the light is now: it walks along the places of this pass. With one vector, place 1 stands behind the average */
    let light = null;
    if (j && !done) { const k = j.written, n = Math.max(1, Math.ceil(j.done - (k ? j.ends[k - 1] : 0))), [from, to] = passRange(melted ? 1 : version, k, !!j.got.reused); light = [from, Math.min(to, melted ? (n === 1 ? 0 : SQUARES - 2 + n) : from + n - 1)]; }
    const said = j ? j.got.steps.slice(0, j.written) : [], gone = version === 2 && done && j.over > .5;
    const S = { rows: j?.rows || people[0].rows, ids: [...order], name: j ? `${j.file}, from ${j.who.name}` : 'The picture', row: j?.row || 0, cut: true, mark: false, press: true,
      tokens: j ? (melted ? 'average' : 'squares') : null, kept: !!j && version >= 2 && (!!j.got.reused || j.done >= (version === 3 ? SQUARES : SQUARES + 3)), words: !!j, gone,
      crash: gone ? [...Array.from({ length: SQUARES }, (_, i) => 'q' + i), ...said.map((_, i) => 'a' + i), 'w0row', 'w1' + j.row, 'w2?'] : null,
      said: said.map((w) => w.word), look: said.length && j.over < REST ? said.at(-1).look : null, run: light, count: j ? Math.floor(j.done) : null, bad: done && !j.ok, loud: done,
      shelf: kept && kept.map((key) => ({ key, rows: owner(key)?.rows || (how.byName ? people[0].rows : key), name: how.byName ? key : owner(key)?.name || 'older' })),
      hit: j && version === 3 ? (how.byName ? j.file : j.rows) : null };
    const view = render(S, room); view.quick = true; view.boxes = [];       /* the queue stands where the model stood in the story */
    if (picked !== null) { const b = view.bricks.find((x) => x.k === 'p' + picked); if (b) b.focus = true; }
    if (!room.narrow) {
      queue.slice(0, 2).forEach((q, i) => { view.bricks.push({ k: 'wait' + q.id, at: [3.95 + i * .95, 1.0], size: [.85, .85], solid: true, mini: q.rows, enter: 'drop' }); view.labels.push({ k: 'who' + q.id, at: [3.99 + i * .95, 2.15], text: q.who.name, align: 'left', tone: 'plain' }); });
      if (queue.length) view.labels.push({ k: 'waiting', at: [3.99, .68], text: queue.length > 2 ? `Waiting: ${queue.length}` : 'Waiting', align: 'left', tone: 'plain' });
    }
    return view;
  };

  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    if (hold && !hold.free) {
      if (!guessing || task) { hold.free = true; hold.guessing = false; } else {
        hold.guessing = true;
        const got = job.got, yes = hold.kind === 'again' ? got.places > 6 : job.ok;
        const press = (said) => () => { hold.free = true; hold.guessing = false; const ok = said === yes; asked = ok ? 'Right.' : 'Not this time.'; events.push([ok ? 'yes' : 'no']); };
        const ask = { swap: `Two letters of row ${job.row} change places. **Will the answer change with them?**`, again: 'The same picture, another row. **Will the model run the 16 squares again?**', file: 'The file is saved again with another word in it, under the **same name**. Will the answer be the new one?' }[hold.kind];
        if (hold.kind === 'again') { const redo = got.places > 6; return { ask: true, text: ask, acts: [['Yes, all of them', () => { hold.free = true; hold.guessing = false; asked = redo ? 'Right.' : 'Not this time.'; }], ['No, only the words', () => { hold.free = true; hold.guessing = false; asked = redo ? 'Not this time.' : 'Right.'; }]] }; }
        return { ask: true, text: ask, acts: [['Yes', press(true)], ['No', press(false)]] };
      }
    }
    if (live.result) { const r = live.result; return { text: (asked ? `**${asked}** ` : '') + r.text, bad: r.broken > 0, acts: r.go && !task ? [[`Try v${r.go}`, () => to(r.go)]] : [] }; }
    if (picked !== null) return { text: 'Now press a second square, and the two letters change places.', acts: [] };
    if (hold) return { text: { swap: 'Two letters change places, and the question comes again.', again: 'The same picture, and another row is asked for.', file: 'The same file name, and other letters in it.' }[hold.kind], acts: [] };
    const say = how.average ? 'Each answer comes from one grey token. **Is it the right row?**' : how.byName ? 'Three people ask about their pictures. The shelf is full of them.' : ['The picture is one grey token. **It names letters, but seldom the right ones.**', 'Every answer is right. For each letter, **all 16 squares run again**, and people wait.', 'The squares run once for each question. The next question runs them again.', 'A picture that was seen before comes from the shelf. **Only the words run.**'][version];
    return { text: say, acts: [] };
  };
  return live;
}

export const cell = (r) => r.cell;
