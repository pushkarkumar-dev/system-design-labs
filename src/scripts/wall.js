/* The front page: one lab plays in the band, the names choose it, and the chips, categories and words dim the rest.
   Copied from pushkar1005.github.io, system-design/src/scripts/wall.js, and changed for labs: the band tells a story step by step,
   as src/live/bench.js does, and asks before its surprise. A lab is loaded when it is its turn. */
const LABS = import.meta.glob('../live/labs/*/lab.js');
const fileOf = (slug) => LABS[`../live/labs/${slug}/lab.js`];

const THINK = 12; /* seconds to answer a question, then the story goes on without */
const words = (s) => s.toLowerCase().replace(/[^a-z0-9+ ]+/g, ' ').split(/\s+/).filter((w) => w && !/^(the|a|an|in|of|to|with|and|or|is|are|for|that|on|by|i|given|build|own|make|create|write|system|lab|like|how|do|does|want|need|their|they|it|its|at|from|my|me|we|our|some|this|one|when|if|which|who|what|can)$/.test(w)).map((w) => w.replace(/(ing|es|s|e)$/, (m, _, i) => (i > 3 ? '' : m)));
/* everyday words for what the labs call by another name */
const SAME = { db: 'database', ai: 'model', bot: 'assistant', pay: 'payment', money: 'payment', photo: 'picture', image: 'picture', signin: 'login', auth: 'login', docker: 'container', crash: 'survive' };
const plain = (q) => q.toLowerCase().split(/\s+/).map((w) => (SAME[w.replace(/s$/, '')] ? w + ' ' + SAME[w.replace(/s$/, '')] : w)).join(' ');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const TICK = '<svg class="tick" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.4l2.8 2.8L10 3.4"/></svg>';
const kept = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

/* Wall.astro uses these too, for the words of the first picture */
export const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
/* The band does not tell the whole story, only the part around its surprise: it begins right before the first question */
const surprise = (steps) => { const i = steps.findIndex((s) => s.ask), k = i < 0 ? steps.findIndex((s) => s.key) : i; return Math.max(k, 0); };
export const opening = (steps) => Math.max(0, surprise(steps) - 1);
/* the version that a lab begins with */
export const startOf = (lab, start = 0) => Math.min(start, lab.versions.length - 1);
export const factsOf = (lab, language) => [[language, 'language'], [lab.versions.length, 'versions'], [lab.missions?.length, 'missions']].filter(([n]) => n).map(([n, what]) => [String(n), what]);

export function startWall() {
  const root = document.getElementById('wall'); if (!root) return;
  const $ = (id) => document.getElementById(id), on = (el, type, fn) => el.addEventListener(type, fn);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, data = JSON.parse($('labData').textContent), home = !root.dataset.category;
  const links = [...root.querySelectorAll('.names a[data-slug]')], bySlug = new Map(links.map((a) => [a.dataset.slug, a])), chips = [...root.querySelectorAll('[data-set]')], input = $('q'), hitBox = $('hits');
  const band = $('band'), view = $('wallView'), text = $('wallText'), said = $('playSay'), choices = $('sayDo');
  const pick = { category: root.dataset.category || 'all', inside: 'all', language: 'all' }, guessing = kept('study-guess', 1) === 1, broken = new Set();
  let found = null, held = false, paused = calm, hover = 0;

  /* ---------- finding, scored like the search on the DSA page ---------- */
  const kindName = new Map(chips.filter((c) => c.dataset.set === 'inside').map((c) => [c.dataset.value, c.firstChild.textContent.trim()])), rare = new Map();
  const index = links.map((a) => { const d = data[a.dataset.slug]; return { a, name: words(a.dataset.title + ' ' + a.dataset.slug + ' ' + a.textContent), pat: words(a.dataset.label + ' ' + d.words), rest: words([d.one, d.inside, d.language, ...a.dataset.inside.split(' ').map((k) => kindName.get(k) || '')].join(' ')) }; });
  for (const x of index) for (const w of new Set([...x.name, ...x.pat, ...x.rest])) rare.set(w, (rare.get(w) || 0) + 1);
  function hits(q) {
    const ws = [...new Set(words(plain(q)))];
    /* a rare word counts more, and so does a lab that has more of the words */
    const score = (x) => { let n = 0; const sum = ws.reduce((s, w) => { const m = (l) => l.some((y) => y === w || (w.length > 2 && y.startsWith(w))), r = Math.log(1 + links.length / (rare.get(w) || 1)), more = (m(x.name) ? 3 * r : 0) + (m(x.pat) ? 1.6 * r : 0) + (m(x.rest) ? r : 0); if (more) n++; return s + more; }, 0); return sum * (.4 + .6 * n / ws.length); };
    return index.map((x) => [score(x), x.a]).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 8).map((x) => x[1]);
  }

  /* ---------- the band: a lab and its story ---------- */
  let now = null, turn = 0, near = false, reading = false;
  const load = async (slug) => { if (broken.has(slug) || !fileOf(slug)) return null; try { return (await fileOf(slug)()).lab; } catch (e) { fail(slug, e); return null; } };
  /* a file that does not load, or a picture that fails: this lab is left out, and the page goes on */
  function fail(slug, e) { console.warn(`${slug} does not run in the band:`, e); broken.add(slug); if (now?.slug === slug) { now.stage.stop(); next(); } }
  const attempt = (fn) => { const { slug } = now; try { fn(); } catch (e) { fail(slug, e); } };

  async function show(slug, { v = null, at = null } = {}) {
    const mine = ++turn, lab = await load(slug); if (mine !== turn) return true; if (!lab) return false; v ??= startOf(lab, data[slug].start);
    const still = calm || paused, canvas = document.createElement('canvas'), old = now, a = bySlug.get(slug); canvas.setAttribute('aria-hidden', 'true'); view.append(canvas); let stage, story, from;
    try { story = lab.stories[v](); from = at ?? opening(story.steps); stage = lab.stage(canvas, { calm: still }); stage.set(story.steps[from].view, { instant: true }); } catch (e) { stage?.destroy(); canvas.remove(); fail(slug, e); return false; }
    now = { slug, lab, v, story, stage, canvas, still, step: from, ask: null, asked: new Set(), over: false, answered: false, wait: 0 };
    attempt(() => {
      for (const l of links) l.classList.toggle('on', l === a); const [long, short] = $('playTitle').children, open = $('playOpen');
      long.textContent = a.dataset.title; short.textContent = a.firstChild.textContent; $('playOne').textContent = data[slug].one; open.href = a.href; open.setAttribute('aria-label', `Open ${a.dataset.title}`);
      $('playNumbers').innerHTML = factsOf(lab, data[slug].language).map(([n, what]) => `<div><dt>${esc(what)}</dt><dd>${esc(n)}</dd></div>`).join('');
      begin(from, { move: at === null }); stage.each(tick); stage.start();
    });
    if (!calm) canvas.animate([{ opacity: 0 }, { opacity: 1 }], 340);
    if (old) { const gone = () => { old.stage.destroy(); old.canvas.remove(); }; old.stage.each(null); if (calm) gone(); else old.canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' }).finished.then(gone, gone); }
    return true;
  }
  /* something moves at once: the picture starts at the step before */
  function begin(from, { move = true } = {}) {
    unask(); fit(); const lively = move && from > 0 && !now.still; if (lively) now.stage.set(now.story.steps[from - 1].view, { instant: true });
    go(from, { instant: !lively }); if (now.still) question(from + 1);
  }
  function version(v) { attempt(() => { const story = now.lab.stories[v](); Object.assign(now, { v, story, asked: new Set(), answered: false }); begin(opening(story.steps)); if (!calm) now.canvas.animate([{ opacity: .15 }, { opacity: 1 }], 340); }); }

  const say = (html) => { $('sayText').innerHTML = html; }, line = (p) => said.style.setProperty('--p', `${p * 100}%`);
  function go(i, { instant = false, lead = '' } = {}) {
    const { steps } = now.story, s = steps[i]; now.step = i; now.over = false; unask(); now.stage.set(s.view, { instant: instant || now.still }); say(lead + rich(s.say)); line((i + 1) / (steps.length + 1));
    now.wait = (s.sound === 'soft' ? 800 : 1400) + s.say.length * 33 + (s.key ? 500 : 0);
  }
  function onward() {
    if (now.over) return after(); if (now.step < now.story.steps.length - 1) return question(now.step + 1) || go(now.step + 1);
    now.over = true; say(now.story.end.say); line(1); now.wait = 1900 + $('sayText').textContent.length * 33;
  }
  /* the next lab. But who answered a question, or points at the name or at the band, wants to see more of this one */
  function after() { const { v, lab, slug } = now, more = v < lab.versions.length - 1; now.wait = 4000; if (!held && !near && !(now.answered && more) && playable().some((a) => a.dataset.slug !== slug)) next(); else version(more ? v + 1 : 0); }
  function tick(dt) {
    if (!now) return; const { ask } = now;
    /* the story stops at once, but the picture first ends its move */
    if (paused) { if (!now.still && (now.rest += dt) > .8 && (now.stage.still || now.rest > 3)) now.stage.stop(); return; }
    if (ask) { if (!reading && !choices.contains(document.activeElement)) ask.left -= dt; line(ask.left / THINK); if (ask.left < 0) { now.asked.add(ask.i); attempt(() => go(ask.i)); } } else if (now.stage.still && (now.wait -= dt * 1000) < 0) attempt(onward);
  }

  /* ---------- guess first: at its surprise the story stops and asks ---------- */
  const full = () => text.scrollHeight > text.clientHeight + 1;
  const put = (q) => { say(rich(q.text)); choices.innerHTML = q.options.map(([t], n) => `<button type="button"><i>${n + 1}</i>${esc(String(t))}</button>`).join(''); choices.hidden = false; };
  function question(i) {
    const q = now.story.steps[i]?.ask, right = q ? q.options.findIndex((o) => o[1] === q.truth) : -1; if (!guessing || right < 0 || now.asked.has(i)) return false; const high = text.offsetHeight;
    put(q);
    /* in a low window the facts make room for the question, then the title. When that is not enough, the story goes on without asking */
    const fits = ['all', 'words', 'alone'].some((how) => { text.dataset.ask = how; return !full() && text.offsetHeight <= high + 1; });
    if (!fits) { unask(); say(rich(now.story.steps[now.step].say)); now.asked.add(i); return false; }
    now.ask = { i, right, left: THINK }; line(1); return true;
  }
  function unask() { now.ask = null; if (choices.hidden) return; const had = choices.contains(document.activeElement); choices.hidden = true; choices.textContent = ''; text.removeAttribute('data-ask'); if (had) $('playPause').focus({ preventScroll: true }); }
  function answer(n) {
    const { i, right } = now.ask, ok = n === right; now.asked.add(i); now.answered = true; if (paused && !now.still) pause(false); said.setAttribute('aria-live', 'polite');
    attempt(() => go(i, { lead: lead(ok) })); now.wait += 1300; setTimeout(() => said.removeAttribute('aria-live'), 1000);
  }
  const lead = (ok) => `<b class="${ok ? 'ok' : 'no'}">${ok ? 'Right.' : 'Not this time.'}</b> `;
  on(choices, 'click', (e) => { const b = e.target.closest('button'); if (b && now?.ask) answer([...choices.children].indexOf(b)); });

  /* the panel keeps room for the longest sentence of the story, so that nothing jumps. What is left over is for the facts.
     On a phone (--more) a question takes the place of the title, and the panel keeps room for that too */
  function fit() {
    if (!now) return; const { steps, end } = now.story, was = $('sayText').innerHTML; let most = 0; said.style.setProperty('--most', '0px'); text.dataset.fit = 'all';
    for (const t of [...steps.map((s) => (s.ask && guessing ? lead(false) : '') + rich(s.say)), end.say]) { say(t); most = Math.max(most, said.offsetHeight); }
    const more = parseFloat(getComputedStyle(said).getPropertyValue('--more')); if (more && guessing) for (const { ask } of steps) if (ask) { put(ask); text.dataset.ask = 'all'; most = Math.max(most, said.offsetHeight - more); unask(); }
    say(was); said.style.setProperty('--most', `${most}px`); for (const f of ['all', 'words', 'say']) { text.dataset.fit = f; if (!full()) break; }
  }
  let size = ''; new ResizeObserver(() => { const s = `${text.clientWidth} ${text.clientHeight}`; if (s === size || now?.ask) return; fit(); size = `${text.clientWidth} ${text.clientHeight}`; }).observe(text);
  /* a stopped picture does not draw itself again: when its size changes, a still one takes its place */
  new ResizeObserver(() => { if (paused && now && !now.still) show(now.slug, { v: now.v, at: now.step }); }).observe(view);

  /* ---------- which lab is next ---------- */
  const playable = () => links.filter((a) => fileOf(a.dataset.slug) && !broken.has(a.dataset.slug) && !a.classList.contains('dim'));
  const best = () => { const l = playable(); return found?.find((a) => l.includes(a)) || l[0]; };
  async function next() { const l = playable(), at = links.indexOf(bySlug.get(now?.slug ?? root.dataset.first)), a = l.find((x) => links.indexOf(x) > at) || l[0]; if (a && !(await show(a.dataset.slug))) next(); }
  function pause(v) {
    paused = v; band.classList.toggle('paused', v); $('playPause').textContent = v ? 'Play' : 'Pause'; $('playPause').setAttribute('aria-label', v ? 'Play, and change labs by itself' : 'Pause, and stay on this lab'); if (!now) return;
    if (!v && now.still && !calm) show(now.slug, { v: now.v, at: now.step }); else { now.rest = 0; now.stage.start(); }
  }

  /* ---------- dimming ---------- */
  function dim() {
    let n = 0; for (const a of links) { const d = a.dataset, ok = (pick.category === 'all' || d.category === pick.category) && (pick.language === 'all' || d.language === pick.language) && (pick.inside === 'all' || d.inside.split(' ').includes(pick.inside)) && (!found || found.includes(a)); a.classList.toggle('dim', !ok); if (ok) n++; }
    for (const c of chips) { const yes = pick[c.dataset.set] === c.dataset.value; if (c.dataset.set !== 'category') c.setAttribute('aria-pressed', String(yes)); else if (home) yes ? c.setAttribute('aria-current', 'true') : c.removeAttribute('aria-current'); }
    const some = n < links.length; $('matches').innerHTML = some ? `${n} of ${links.length}<span class="of"> labs</span>` : ''; $('clear').hidden = !some;
    const u = new URLSearchParams(); for (const k in pick) if (pick[k] !== 'all' && (home || k !== 'category')) u.set(k, pick[k]); if (input.value.trim()) u.set('q', input.value.trim());
    history.replaceState(history.state, '', location.pathname + (u.size ? `?${u}` : '') + location.hash);
    if (some && now && bySlug.get(now.slug).classList.contains('dim')) { const a = best(); if (a) show(a.dataset.slug); }
  }
  for (const c of chips) on(c, 'click', (e) => { const k = c.dataset.set; if (k === 'category') { if (!home || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); } pick[k] = pick[k] === c.dataset.value ? 'all' : c.dataset.value; dim(); });
  /* on a category page "Show all" is a link to the front page */
  on($('clear'), 'click', (e) => { if (!home) return; e.preventDefault(); for (const k in pick) pick[k] = 'all'; input.value = ''; search(false); input.focus(); });

  /* ---------- the search box ---------- */
  let row = -1;
  function mark(i) { const l = [...hitBox.querySelectorAll('a')]; row = i; l.forEach((a, j) => { a.classList.toggle('on', j === i); a.setAttribute('aria-selected', String(j === i)); }); if (l[i]) { l[i].scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', l[i].id); point(l[i].dataset.slug); } else input.removeAttribute('aria-activedescendant'); }
  function open(v) { hitBox.hidden = !v; input.setAttribute('aria-expanded', String(v)); held = v; }
  function search(list = true) {
    const q = input.value.trim(), l = q ? hits(q) : []; found = l.length ? l : null; dim(); open(!!q && list); if (!q) { hitBox.innerHTML = ''; mark(-1); return; }
    hitBox.innerHTML = l.length ? l.map((a, i) => `<a href="${a.getAttribute('href')}" id="hit${i}" role="option" tabindex="-1" data-slug="${a.dataset.slug}"><b>${esc(a.dataset.title)}</b><span>${esc(a.dataset.label)}</span></a>`).join('') : '<p>Nothing here matches that. Try what it does, or a part it is made of.</p>';
    mark(l.length && list ? 0 : -1);
  }
  on(input, 'input', () => search()); on(input, 'focus', () => { if (input.value.trim() && hitBox.hidden) search(); });
  on(input, 'keydown', (e) => {
    const l = [...hitBox.querySelectorAll('a')];
    if (e.key === 'Enter' && l[row]) { e.preventDefault(); l[row].click(); } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && l.length) { e.preventDefault(); mark((row + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length); } else if (e.key === 'Escape') { e.preventDefault(); input.value = ''; search(); }
  });
  on(input, 'blur', () => setTimeout(() => { if (!hitBox.matches(':hover')) open(false); }, 120));
  on(hitBox, 'pointermove', (e) => { const a = e.target.closest('a'); if (a && !a.classList.contains('on')) mark([...hitBox.querySelectorAll('a')].indexOf(a)); });
  on(document, 'click', (e) => { if (!e.target.closest('.find')) open(false); });
  on(document, 'keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, textarea')) return;
    if (e.key === '/') { e.preventDefault(); input.focus(); } else if (/^[1-9]$/.test(e.key) && now?.ask) choices.children[e.key - 1]?.click();
  });

  /* ---------- the names ---------- */
  /* a lab without a picture yet leaves the band as it is */
  function point(slug) { if (now?.slug !== slug && fileOf(slug)) show(slug); }
  const names = root.querySelector('.names');
  on(names, 'pointerover', (e) => { const a = e.pointerType === 'mouse' && e.target.closest('a[data-slug]'); clearTimeout(hover); held = !!a && a.dataset.slug === now?.slug; if (a && fileOf(a.dataset.slug)) hover = setTimeout(() => { held = true; point(a.dataset.slug); }, 90); });
  on(names, 'pointerleave', () => { clearTimeout(hover); held = false; });
  on(names, 'focusin', (e) => { const a = e.target.closest('a[data-slug]'); if (a?.matches(':focus-visible') && fileOf(a.dataset.slug)) { held = true; point(a.dataset.slug); } });
  on(names, 'focusout', () => { held = false; });
  on(band, 'pointerenter', (e) => { near = e.pointerType === 'mouse'; }); on(band, 'pointerleave', () => { near = false; });
  on(text, 'pointerenter', (e) => { reading = e.pointerType === 'mouse'; }); on(text, 'pointerleave', () => { reading = false; });
  on(view, 'click', () => $('playOpen').click());
  on($('playPause'), 'click', () => pause(!paused));

  /* a tick for a lab with both missions solved. Read again when the visitor comes back, or solves one in another tab */
  function ticks() { const book = kept('lab-missions', {}); for (const a of links) if ((book[a.dataset.slug] || []).filter(Boolean).length > 1 && !a.querySelector('.tick')) { a.insertAdjacentHTML('beforeend', TICK); a.setAttribute('aria-label', `${a.getAttribute('aria-label')}, solved`); } }
  ticks(); on(window, 'pageshow', ticks); on(window, 'storage', ticks);

  /* ---------- start: words first, the picture after the first paint ---------- */
  const params = new URLSearchParams(location.search); for (const k in pick) { const v = params.get(k); if (v && (home || k !== 'category') && chips.some((c) => c.dataset.set === k && c.dataset.value === v)) pick[k] = v; }
  input.value = params.get('q') || ''; search(false); pause(paused);
  requestAnimationFrame(() => setTimeout(async () => {
    if (document.fonts?.load) await Promise.race([document.fonts.load('700 15px Archivo'), new Promise((r) => setTimeout(r, 800))]);
    /* back from a lab: it is still in the band */
    const back = home && document.referrer.startsWith(location.origin + location.pathname) && bySlug.get(document.referrer.split('/').at(-2)), first = back && playable().includes(back) ? back : bySlug.get(root.dataset.first), a = !found && playable().includes(first) ? first : best() || first; if (!(await show(a.dataset.slug))) next(); root.dataset.ready = '';
  }, 0));
}
