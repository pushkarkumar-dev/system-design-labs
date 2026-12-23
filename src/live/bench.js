/* The top of a lab page: watch one version step by step (or guess first), put it under traffic and break it, take a mission.
   Copied from pushkar1005.github.io, system-design/src/live/bench.js, and changed for labs. The marked line of code comes
   from dsa-assets/run/app.js there. Nothing in this file knows what a lab does: that is in labs/<slug>/lab.js. */
import { createSound } from './sound.js';

const LABS = import.meta.glob('./labs/*/lab.js');
const $ = (id) => document.getElementById(id);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;'), rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const ICON = { play: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 2l12 7-12 7z"/></svg>', pause: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 2h4v14H3zM11 2h4v14h-4z"/></svg>' };
/* the right button, but this time nothing broke: some mistakes only show at the wrong moment */
const CLOSE = 'Nothing broke this time, but you are close. Press it again, at another moment or with another answer.';
const TICK = '<svg class="tick" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.4l2.8 2.8L10 3.4"/></svg><span class="vh">, solved</span>';
const keep = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } } };

export async function mount() {
  const root = $('bench'); if (!root) return; const slug = root.dataset.slug, { lab } = await LABS[`./labs/${slug}/lab.js`]();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, all = (q, el = root) => [...el.querySelectorAll(q)], on = (el, ev, fn) => el.addEventListener(ev, fn);
  const stage = lab.stage($('liveStage'), { calm }), sound = createSound(), last = lab.versions.length - 1, told = {}, harms = new Set(lab.harm.map((h) => h.id));
  let mode = 'follow', open = 'Code', v = 0, story = null, step = 0, playing = false, wait = 0, speed = 1, ended = false, ringing = 0;
  const steps = () => story.steps, phone = () => innerWidth <= 640, up = () => { if (phone()) scrollTo({ top: $('tabs').getBoundingClientRect().top + scrollY - 6, behavior: calm ? 'auto' : 'smooth' }); };
  const books = $('books'), here = books.querySelector('[aria-current]'); if (here) books.scrollLeft = here.offsetLeft - books.offsetLeft - 48;

  /* ---------- the sentence on top ---------- */
  let saying = '', doing = '';
  const say = (html, cls = '') => { if (saying === html + cls) return; saying = html + cls; $('say').className = 'say ' + cls; $('sayText').innerHTML = html; };
  /* the buttons next to it: [words, what it does, number]. Left alone while they stay the same, so focus is not lost */
  function act(...l) {
    const box = $('sayDo'), k = l.map((x) => x[0]).join('|'); if (k === doing) { l.forEach(([, fn], i) => { box.children[i].onclick = fn; }); return; } const had = box.contains(document.activeElement); doing = k; box.hidden = !l.length; box.classList.toggle('many', l.length > 1 || (l.length > 0 && mode === 'follow' && saying.length > 80));
    box.replaceChildren(...l.map(([t, fn, n]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; if (n) { const i = document.createElement('i'); i.textContent = n; b.append(i); } b.append(t); b.onclick = fn; return b; })); if (had) (box.firstChild || $('play')).focus({ preventScroll: true });
  }

  /* ---------- the code: the line that runs now ---------- */
  function rangeIn(el, from, to) { const r = document.createRange(), w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, i = 0, begun = false; while ((n = w.nextNode())) { const e = i + n.length; if (!begun && from < e) { r.setStart(n, from - i); begun = true; } if (to <= e) { r.setEnd(n, to - i); return r; } i = e; } return null; }
  function light(at) {
    all('.ln.on').forEach((l) => l.classList.remove('on')); CSS.highlights?.delete('step'); $('now').textContent = ''; if (!at) return; const [id, want, bit, k] = at, box = root.querySelector(`.ver[data-ver="${v}"]`), piece = box.querySelector(`[data-piece="${id}"]`); if (!piece) return;
    const lines = all('.ln', piece), el = k === undefined ? lines.find((l) => l.textContent.includes(want)) : lines[k]; all('.piece', box).forEach((p) => { p.open = p === piece; });
    el.classList.add('on'); $('now').textContent = el.textContent.trim(); if (bit && window.Highlight) { const i = el.textContent.indexOf(bit), r = i < 0 ? null : rangeIn(el, i, i + bit.length); if (r) CSS.highlights.set('step', new Highlight(r)); }
    const pane = $('paneCode'), top = el.offsetTop - pane.offsetTop; if (pane.scrollHeight > pane.clientHeight + 4 && (top < pane.scrollTop + 20 || top > pane.scrollTop + pane.clientHeight - 70)) pane.scrollTo({ top: top - pane.clientHeight / 2, behavior: calm ? 'auto' : 'smooth' });
  }

  /* ---------- step by step ---------- */
  const NOTES = { ride: () => sound.note([9, 6, 3], { vol: .12, long: .4 }), yes: () => sound.yes(), no: () => sound.no(), off: () => sound.off(), hit: () => sound.hit(), soft: () => sound.step(.55, 'soft'), step: () => sound.step(.35) };
  const ring = (s) => { clearTimeout(ringing); if (s === 'yes' || s === 'hit' || s === 'no') ringing = setTimeout(NOTES[s], calm ? 0 : 380); else NOTES[s]?.(); };
  const label = () => { $('play').innerHTML = playing ? ICON.pause + 'Pause' : ICON.play + (ask ? 'Skip' : ended || step >= steps().length - 1 ? 'Again' : 'Play'); };
  function play(yes) { if (yes && ask) return pass(); if (yes && (ended || step >= steps().length - 1)) go(0); playing = yes; $('say').setAttribute('aria-live', yes ? 'off' : 'polite'); label(); }
  function go(i, { instant = false, hush = instant, lead = '' } = {}) {
    const n = steps().length, was = step; ask = null; step = Math.max(0, Math.min(n - 1, i)); if (step === 0) { score = [0, 0]; asked.clear(); } ended = false; const s = steps()[step], quick = instant || step < was || step > was + 1;
    stage.set(s.view, { instant: quick }); light(s.at); say(lead + rich(s.say)); act(); if (!hush) ring(quick ? 'soft' : s.sound);
    const r = $('scrub'); r.value = step; r.style.setProperty('--p', (n > 1 ? step / (n - 1) * 100 : 0) + '%'); r.setAttribute('aria-valuetext', `Step ${step + 1} of ${n}`); $('count').textContent = `${step + 1} of ${n}`; wait = (s.sound === 'soft' ? 800 : 1400) + s.say.length * 33 + (s.key ? 500 : 0); label();
  }
  function onward() { if (step >= steps().length - 1) finish(); else if (!stop(step + 1)) go(step + 1); }
  function show(version, { instant = true } = {}) {
    v = version; story = lab.stories[v](); all('.ver').forEach((b) => { b.hidden = +b.dataset.ver !== v; }); pressed(); $('paneCode').scrollTop = 0;
    const n = steps().length; $('scrub').max = n - 1; $('marks').innerHTML = steps().flatMap((s, i) => (s.key ? [`<i style="left:${i / (n - 1) * 100}%"></i>`] : [])).join(''); step = 0; go(0, { instant, hush: true });
  }
  const pressed = () => { all('[data-v]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.v === v))); all('[data-col]').forEach((c) => c.toggleAttribute('data-on', +c.dataset.col === v)); all('[data-versions]').forEach((d) => { d.hidden = !d.dataset.versions.split(' ').includes(String(v)); }); };
  function finish() {
    ended = true; play(false); const { end } = story, got = score[1] ? `<b>${score[0] === score[1] ? (score[1] > 1 ? 'You guessed them all.' : 'You guessed right.') : `You guessed ${score[0]} of ${score[1]}.`}</b> ` : ''; if (end.bad) sound.no(); else sound.win();
    say(got + end.say, end.bad ? 'bad' : ''); act(...(v < last ? [[end.go, () => { show(v + 1); play(!calm); }]] : [['Break it', () => tab('Break')], ['Take a mission', () => tab('Mission')]])); label();
  }

  /* ---------- guess first ---------- */
  /* on by default here: a lab asks once or twice, at its surprise, and not at every step */
  let guessing = keep.get('study-guess', 1) === 1, ask = null, score = [0, 0]; const asked = new Set();
  function setGuess(yes, save = true) { guessing = yes; if (save) keep.set('study-guess', yes ? 1 : 0); $('guess').setAttribute('aria-pressed', String(yes)); root.toggleAttribute('data-guess', yes); }
  /* true when it stopped to ask */
  function stop(i) { const q = guessing && !asked.has(i) && steps()[i].ask; if (!q) return false; ask = { i, was: playing, text: q.text, right: q.options.findIndex((o) => o[1] === q.truth) }; playing = false; $('say').setAttribute('aria-live', 'polite'); light(null); say(rich(q.text)); act(...q.options.map(([t], n) => [t, () => answer(n), n + 1])); label(); return true; }
  function answer(n) { const { i, right, was } = ask, ok = n === right; asked.add(i); score[1]++; if (ok) score[0]++; go(i, { hush: true, lead: `<b class="${ok ? 'ok' : 'no'}">${ok ? 'Right.' : 'Not this time.'}</b> ` }); sound[ok ? 'yes' : 'no'](); wait += 1300; if (was) play(true); }
  function pass() { const { i, was } = ask; asked.add(i); go(i); if (was) play(true); }

  /* ---------- break it: the same machine under traffic ---------- */
  let machine = null, task = null, lately = 0, notes = keep.get('lab-notes', {})[slug] || {}; const dials = Object.fromEntries(lab.dials.map((d) => [d.id, d.start]));
  const posOf = (d, x) => (d.log ? Math.log(x / d.from) / Math.log(d.to / d.from) : (x - d.from) / (d.to - d.from)) * 100, valueOf = (d, p) => { const x = d.log ? d.from * (d.to / d.from) ** (p / 100) : d.from + (d.to - d.from) * p / 100; return x > 1000 ? Math.round(x / 100) * 100 : x > 100 ? Math.round(x / 10) * 10 : Math.round(x); };
  function dial(d, x) {
    dials[d.id] = x; if (machine) { machine[d.id] = x; machine.changed?.(d.id); } const box = root.querySelector(`[data-dial="${d.id}"]`), i = box.querySelector('input'); if (d.type === 'text') { if (i.value !== x) i.value = x; return; } if (d.type === 'choice') { all('button', box).forEach((b) => b.setAttribute('aria-pressed', String(b.value === String(x)))); return; }
    const p = posOf(d, x); i.value = p; i.style.setProperty('--p', p + '%'); i.setAttribute('aria-valuetext', `${d.show(x)} ${d.pane ? '' : d.name}`); box.querySelector('[data-show]').textContent = d.show(x);
  }
  function run(same = null) { machine = lab.live({ version: v, ...dials, how: task?.m.how, same }); saying = ''; lately = 0; stage.set(machine.view(stage.room), { instant: !same }); tell(); }
  /* on a phone the buttons are below the picture: go back up first, so that nobody misses it */
  function harm(id) { if (!machine || machine.busy) return; const away = phone() && $('tabs').getBoundingClientRect().top < -70, blow = () => { if (!machine || machine.busy) return; machine[id](); tell(); }; if (!away) return blow(); up(); setTimeout(blow, calm ? 0 : 450); }
  /* things in the picture that can be pressed: a button of the table, or something of the lab's own (machine.can, machine.press) */
  stage.onpress?.({ can: (what) => mode === 'break' && !!machine && !task?.over && (harms.has(what) ? !machine.busy : !!machine.can?.(what)), press: (what) => { if (harms.has(what)) return harm(what); machine.press(what); sound.step(.4); tell(); } });
  function tell() {
    const t = machine.tell({ guessing, to, task: !!task }); if (task?.over) return; say(rich(t.text), t.bad ? 'bad' : ''); act(...t.acts.map(([w, fn], i) => [w, () => { fn(); tell(); }, ...(t.ask ? [i + 1] : [])]));
    const busy = !!machine.busy; all('[data-harm]').forEach((b) => { b.disabled = busy; }); all('dd', $('meters')).forEach((d, i) => { const [text, bad] = machine.meters()[i]; if (d.textContent !== text) d.textContent = text; d.parentNode.classList.toggle('bad', bad); });
  }
  function heard() {
    for (const [what, x] of machine.events()) {
      if (what !== 'result') { if (what === 'soft') sound.step(x ?? .3, 'soft'); else if (what === 'step') sound.step(x ?? .3); else NOTES[what]?.(); } else if (task) judge(x); else { note(x); if (x.broken) sound.no(); else sound.hit(); }
    }
  }
  /* what came out goes into the table, and stays there for the next visit */
  function note(r) { const c = lab.cell(r); if (!c || !r.harm) return; notes[r.harm + v] = c; const book = keep.get('lab-notes', {}); book[slug] = notes; keep.set('lab-notes', book); table(r.harm + v); }
  function table(fresh) { all('[data-cell]').forEach((d) => { const c = notes[d.dataset.cell]; if (!c) return; d.innerHTML = `<span aria-hidden="true">${esc(c[0])}</span><span class="vh">${esc(c[2])}</span>`; d.title = c[2]; d.className = c[1] ? 'lost' : 'kept'; if (d.dataset.cell === fresh && !calm) d.animate([{ background: 'rgba(255, 198, 40, .55)' }, { background: 'transparent' }], { duration: 1400 }); }); }
  function to(version) { const same = machine; v = version; pressed(); run(same); sound.add(); }

  /* ---------- missions: a line is missing, and one event shows it ---------- */
  const solved = () => keep.get('lab-missions', {})[slug] || [];
  function ticks() { const book = keep.get('lab-missions', {}); for (const a of [...books.children, $('tabMission')]) { const s = a.id ? slug : a.pathname.split('/').filter(Boolean).pop(), won = (book[s] || []).filter(Boolean).length; if (won > 1 && !a.querySelector('.tick')) a.insertAdjacentHTML('beforeend', TICK); } }
  function board() { const won = solved(); all('[data-start]').forEach((b) => { const i = +b.dataset.start; b.setAttribute('aria-pressed', String(task?.i === i)); b.querySelector('em').textContent = won[i] ? 'Solved' : ''; }); all('.task').forEach((t) => { t.hidden = +t.dataset.of !== task?.i; t.querySelector('.why').hidden = !task?.over; t.querySelector('.tip').hidden = !!task?.over; }); $('nextLab').hidden = lab.missions.some((_, i) => !won[i]); }
  function start(i) {
    const m = lab.missions[i]; task = { i, m, over: false, tries: 0 }; root.dataset.task = i; v = m.version; pressed(); for (const d of lab.dials) dial(d, m[d.id] ?? d.start); run(); board(); const tip = root.querySelector(`.task[data-of="${i}"] .tip p`); tip.textContent = ''; $('say').setAttribute('aria-live', 'polite'); up(); sound.add();
  }
  function leave() { task = null; delete root.dataset.task; board(); for (const d of lab.dials) dial(d, d.start); }
  function judge(r) {
    if (!r.broken) { sound.step(.2); task.tries++; const { solve } = task.m; if (solve.length === 1 && solve[0] === r.harm) hint(true, CLOSE); else if (task.tries === 3) hint(true); return; } const { i, m } = task, next = lab.missions.findIndex((_, k) => k !== i && !solved()[k]), book = keep.get('lab-missions', {}), mine = book[slug] || []; tell(); task.over = true; mine[i] = true; book[slug] = mine; keep.set('lab-missions', book); sound.win(); board(); ticks();
    say(`<b>${esc(lab.found(r))}. You found it.</b> ${esc(m.lesson.split('. ')[0])}.`, 'won'); act(...(next >= 0 ? [['Next mission', () => start(next)]] : [['Next lab', () => $('nextLab').click()]]));
    root.querySelector(`.task[data-of="${i}"] .why`).scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
  }
  function hint(yes, words = task.m.hint) { const t = root.querySelector(`.task[data-of="${task.i}"] .tip`), p = t.querySelector('p'); p.textContent = yes ? words : ''; t.querySelector('button').setAttribute('aria-expanded', String(yes)); }

  /* ---------- tabs ---------- */
  const TABS = ['Code', 'Break', 'Mission', 'Short'];
  function tab(name) {
    for (const n of TABS) { const t = $('tab' + n); t.setAttribute('aria-selected', String(n === name)); t.tabIndex = n === name ? 0 : -1; $('pane' + n).hidden = n !== name; } root.dataset.tab = name.toLowerCase(); const was = open; open = name; if (name === 'Short') { play(false); return; } if (name === was) return;
    const before = mode; mode = name === 'Code' ? 'follow' : 'break'; root.dataset.mode = mode; $('deckFollow').hidden = mode !== 'follow'; $('deckBreak').hidden = mode === 'follow'; $('made').textContent = $('made').dataset[mode]; if (task && name !== 'Mission') { leave(); if (name === 'Break') run(); }
    if (mode === 'break') { play(false); ask = null; $('now').textContent = ''; if (before !== 'break') { run(); up(); } if (name === 'Mission' && !task) { const first = lab.missions.findIndex((_, k) => !solved()[k]); start(Math.max(0, first)); } }
    else if (before !== 'follow') { sound.quiet(); machine = null; show(v); }
  }
  TABS.forEach((n) => on($('tab' + n), 'click', () => tab(n)));
  on($('tabs'), 'keydown', (e) => { const i = TABS.findIndex((n) => $('tab' + n) === document.activeElement); if (i < 0 || !/Arrow(Left|Right)/.test(e.key)) return; const n = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]; tab(n); $('tab' + n).focus(); e.stopPropagation(); });

  /* ---------- wiring ---------- */
  on($('play'), 'click', () => play(!playing)); on($('prev'), 'click', () => { play(false); go(step - 1); }); on($('next'), 'click', () => { if (ask) { ask.was = false; pass(); } else { play(false); onward(); } });
  on($('jump'), 'click', () => { play(false); if (ask) { ask.was = false; return pass(); } const k = steps().findIndex((s, i) => i > step && s.key); if (k < 0) go(steps().length - 1); else if (!stop(k)) go(k, { hush: false }); });
  on($('speed'), 'click', () => { speed = speed === 1 ? 2 : speed === 2 ? .5 : 1; $('speed').textContent = 'Speed: ' + (speed === .5 ? 'slow' : speed === 1 ? 'normal' : 'fast'); }); on($('scrub'), 'input', (e) => { play(false); go(+e.target.value); });
  all('[data-v]').forEach((b) => on(b, 'click', () => { const n = +b.dataset.v; if (mode === 'break') { if (n !== v) to(n); } else { show(n); play(!calm); } }));
  on($('guess'), 'click', () => { setGuess(!guessing); if (mode === 'follow' && ask && !guessing) pass(); }); setGuess(guessing, false);
  on($('sound'), 'click', () => $('sound').setAttribute('aria-pressed', String(sound.toggle()))); $('sound').setAttribute('aria-pressed', String(sound.on));
  for (const d of lab.dials) {
    dial(d, d.start); const box = root.querySelector(`[data-dial="${d.id}"]`); let later = 0;
    if (d.type === 'choice') all('button', box).forEach((b) => on(b, 'click', () => { dial(d, b.value); sound.step(.4); if (machine) tell(); }));
    else if (d.type === 'text') on(box.querySelector('input'), 'input', (e) => { clearTimeout(later); later = setTimeout(() => { dial(d, e.target.value); sound.step(.3, 'soft'); if (machine) tell(); }, 250); });
    else on(box.querySelector('input'), 'input', (e) => { dial(d, valueOf(d, +e.target.value)); sound.step(e.target.value / 100, 'soft'); });
  }
  on($('reset'), 'click', () => { if (task) return start(task.i); for (const d of lab.dials) dial(d, d.start); run(); }); all('[data-harm]').forEach((b) => on(b, 'click', () => harm(b.dataset.harm))); all('[data-start]').forEach((b) => on(b, 'click', () => start(+b.dataset.start))); all('[data-hint]').forEach((b) => on(b, 'click', () => hint(b.getAttribute('aria-expanded') !== 'true')));
  on(document, 'keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, textarea, select, summary') || root.getBoundingClientRect().bottom < innerHeight * .4) return; const n = /^[1-9]$/.test(e.key) && $('sayDo').children[e.key - 1]; if (n && n.querySelector('i')) return n.click(); if (mode !== 'follow') return;
    if (e.key === ' ' && !e.target.closest('button, a')) { e.preventDefault(); play(!playing); } else if (e.key === 'ArrowRight') $('next').click(); else if (e.key === 'ArrowLeft') $('prev').click();
  });
  /* on a small phone the lower part of the picture hides behind the controls: whoever uses them gets to see all of it */
  on(root, 'click', (e) => { if (!phone() || !e.target.closest('.deck, .vers')) return; const pic = root.querySelector('.view').getBoundingClientRect(); if (pic.top > 0 && pic.bottom > root.querySelector('.deck').getBoundingClientRect().top + 4) up(); });
  on($('readOn'), 'click', (e) => { const a = $('main-content'); if (!a) return; e.preventDefault(); scrollTo({ top: a.getBoundingClientRect().top + scrollY - 12, behavior: calm ? 'auto' : 'smooth' }); });
  /* "In short" is the text's own summary */
  const short = document.querySelector('[data-tldr] ul'); if (short) $('short').replaceChildren(short.cloneNode(true)); else $('tabShort').hidden = true;

  /* ---------- the clock ---------- */
  let slow = 0;
  stage.each((dt) => {
    const seen = root.getBoundingClientRect().bottom > 120;
    if (mode === 'follow') { if (playing && !ask && seen && stage.still && (wait -= dt * 1000 * speed) < 0) onward(); return; } if (!machine || !seen) return;
    /* with less motion the picture changes once a second, in one go */
    machine.tick(dt); if (!calm) stage.set(machine.view(stage.room)); else if ((slow += dt) > 1 || machine.busy !== told.busy) { slow = 0; told.busy = machine.busy; stage.set(machine.view(stage.room), { instant: true }); }
    heard(); if ((lately -= dt) < 0) { lately = .22; tell(); }
  });
  table(); ticks(); board(); await Promise.race([document.fonts.load('700 15px Archivo'), new Promise((r) => setTimeout(r, 1200))]);
  stage.start(); show(0); if (!calm) play(true); window.__lab = { stage, sound, tab, go, play, show, start, harm, answer, get machine() { return machine; }, get step() { return step; }, get v() { return v; }, get ask() { return ask; }, get task() { return task; }, get mode() { return mode; } }; window.__ready = true;
}
