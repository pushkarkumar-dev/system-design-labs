/* Checks every lab page that has a running machine, without a browser: node tools/labs_check.mjs [slug ...] [--write] [--prove]
     the words      plain, short, no dashes, arrows or half promises
     the code       every line that is shown, marked or taken out stands in the lab's own source
     the stories    every step draws at the size of seven screens: nothing cut off, no words on other words, no NaN;
                    the right answer of a question is what the simulation did
     the traffic    each version under random visitors: no exception, and what it says is readable
     the guesses    the same with "Guess first" on: a question comes once, and every answer leads to a result
     the missions   the changed line breaks a promise when the steps in `solve` are taken, and the untouched code never does.
                    No button wins a mission by breaking the untouched code as well
     the text       at most 300 words in a row without code, a table, a picture or a question; no number without a machine and a date
     the idea       the first chapter explains it from zero: tools/labs/idea.mjs
     its own        src/live/labs/<slug>/check.mjs, for example cases that the lab's real code has to agree with (--write renews them)
   --prove breaks every lab on purpose in memory and fails when nobody notices. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import yaml from 'js-yaml';
import { fakeBrowser, fakeCanvas } from './labs/canvas.mjs';
import { idea } from './labs/idea.mjs';
import { readCode } from '../src/lib/live/code.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv.slice(2), write = args.includes('--write'), prove = args.includes('--prove'), wanted = args.filter((a) => !a.startsWith('--'));
const turn = fakeBrowser(), content = join(root, 'src/content/labs'), labsDir = join(root, 'src/live/labs'), slugs = readdirSync(labsDir).filter((s) => existsSync(join(labsDir, s, 'lab.js')) && (!wanted.length || wanted.includes(s)));
/* the canvas on seven screens: 1440x900, 1920x970, 2549x1350, 1280x720, 390x664, 375x553, 820x1180 */
const ROOMS = [[931, 477], [1245, 530], [1688, 870], [827, 301], [356, 236], [341, 220], [782, 560]], SIZE = ['1440x900', '1920x970', '2549x1350', '1280x720', 'phone 390x664', 'phone 375x553', 'tablet'];
/* which lab follows which: every lab once, in a circle */
const PATH = Object.fromEntries([...readFileSync(join(root, 'docs/live-labs/PATH.md'), 'utf8').matchAll(/^\| ([a-z0-9-]+) \| ([a-z0-9-]+) \|/gm)].map((m) => [m[1], m[2]]));
const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const count = (s) => s.split(/\s+/).filter((w) => /\w/.test(w)).length;

/* ---------- words ---------- */
const NEVER = [[/[–—]/, 'a dash'], [/[·•]/, 'a middle dot'], [/[→←↑↓⇒]|->|=>/, 'an arrow'], [/;/, 'a semicolon'], [/!/, 'an exclamation mark'], [/`|\[|\]\(/, 'markdown'], [/ {2,}/, 'two spaces'], [/\b(just|simply|obviously|easily|basically|of course)\b/i, 'a filler word'], [/\b(production-ready|blazing|powerful|seamless|robust|leverage|delve)\b/i, 'advertising'], [/localhost|127\.0\.0|192\.168|\/Users\//, 'something of our own machine'], [/\b\d{5,}\b/, 'a big number without commas']];
function words(fail, where, text, [min, max], bold = false) {
  if (typeof text !== 'string' || !text.trim()) return fail(where, 'there are no words'); const plain = bold ? text.replace(/\*\*(.+?)\*\*/g, '$1') : text; if (plain.length < min || plain.length > max) fail(where, `${plain.length} letters, wanted ${min} to ${max}: "${text}"`);
  for (const [re, what] of NEVER) if (re.test(plain)) fail(where, `${what} in "${text}"`); if (/\*[\w*]|[\w*]\*/.test(plain)) fail(where, `a star is left in "${text}"`); if (/undefined|NaN|null|\[object/.test(plain)) fail(where, `a hole in "${text}"`);
}

/* ---------- pictures ---------- */
/* a stage of the lab on a fake canvas; look() draws one frame and gives the words on it */
function painter(lab, [W, H]) {
  const canvas = fakeCanvas(W, H), stage = lab.stage(canvas, { calm: true }); stage.resize?.(); stage.start(); let t = 0;
  return { stage, look(view, how = { instant: true }) { canvas.ctx.words = []; canvas.ctx.bad = null; canvas.ctx.stack = []; stage.set(view, how); turn.fn?.(t += 16); return { words: canvas.ctx.words, bad: canvas.ctx.bad }; } };
}
function picture(fail, where, { words: list, bad }, [W, H], strict = true) {
  if (bad) fail(where, `drawing with ${bad}`); const seen = list.filter((q) => q.a > .3 && q.t.trim());
  for (const q of seen) {
    if (q.size < 10.4) fail(where, `"${q.t}" is ${q.size.toFixed(1)} pixels small`); if (!strict) continue; const cx = q.x + q.w / 2, cy = q.y + q.h / 2; if (cx < 0 || cx > W || cy < 0 || cy > H) { if (cx > -W * .2 && cx < W * 1.2 && (cy < 0 || cy > H)) fail(where, `"${q.t}" is outside of the picture`); continue; }
    const out = Math.max(-q.x, q.x + q.w - W, -q.y, q.y + q.h - H); if (out > 2.5) fail(where, `"${q.t}" is cut off by ${Math.round(out)} pixels`);
  }
  if (strict) for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length; j++) { const p = seen[i], q = seen[j], w = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x), h = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y); if (w > 2 && h > 2 && w * h > .16 * Math.min(p.w * p.h, q.w * q.h)) fail(where, `"${p.t}" and "${q.t}" lie on each other`); }
}

/* ---------- one lab ---------- */
function shape(fail, lab, slug) {
  const has = (o, keys, where) => keys.filter((k) => o?.[k] === undefined).forEach((k) => fail(where, `${k} is missing`)); has(lab, ['one', 'versions', 'code', 'pieces', 'stage', 'stories', 'picture', 'live', 'cell', 'made', 'dials', 'meters', 'found', 'harm', 'harmHead', 'harmHint', 'missions', 'missionHarm', 'lead', 'next'], 'lab.js'); const n = lab.versions?.length || 0;
  if (n < 2 || n > 5) fail('versions', `${n} of them`); if (lab.pieces?.length !== n || lab.stories?.length !== n) fail('lab.js', 'versions, pieces and stories have different lengths'); if (lab.missions?.length !== 2) fail('missions', 'there have to be two'); if (lab.harm?.length < 2 || lab.harm?.length > 5) fail('harm', 'between two and five rows');
  words(fail, 'one', lab.one, [40, 135]); lab.versions.forEach((v, i) => { words(fail, `v${i} name`, v.name, [3, 22]); words(fail, `v${i} say`, v.say, [20, 110]); }); words(fail, 'picture', lab.picture, [40, 260]); words(fail, 'made', lab.made, [15, 90]); words(fail, 'harmHead', lab.harmHead, [4, 24]); words(fail, 'harmHint', lab.harmHint, [20, 130]); words(fail, 'lead', lab.lead, [30, 150]);
  for (const h of lab.harm) { words(fail, `harm ${h.id}`, h.name, [4, 26]); words(fail, `harm ${h.id}`, h.sub, [8, 48]); } lab.meters.forEach((m) => words(fail, 'meters', m, [3, 18])); if (lab.meters.length < 2 || lab.meters.length > 3) fail('meters', 'two or three'); if (lab.dials.filter((d) => !d.pane).length > 1) fail('dials', 'only one control under the picture, the others need pane: true');
  /* a mission can set a control: the frame looks for a field with its id. So `name` as an id would get the title of the mission */
  const TAKEN = ['name', 'version', 'how', 'story', 'cut', 'near', 'put', 'solve', 'harm', 'hint', 'lesson'];
  for (const d of lab.dials) { has(d, ['id', 'name', 'start'], `dial ${d.id}`); if (TAKEN.includes(d.id)) fail(`dial ${d.id}`, 'a mission has a field with this name, so the control needs another id'); words(fail, `dial ${d.id}`, d.name, [3, 36]); if (d.pane) words(fail, `dial ${d.id}`, d.hint, [15, 130]); if (d.type === 'choice') { if (!d.options.some(([v]) => v === d.start)) fail(`dial ${d.id}`, 'start is not one of the options'); } else if (d.type !== 'text') { has(d, ['from', 'to', 'show'], `dial ${d.id}`); if (!(d.from < d.to && d.start >= d.from && d.start <= d.to)) fail(`dial ${d.id}`, 'from, start and to are not in order'); if (d.log && d.from <= 0) fail(`dial ${d.id}`, 'log needs a start above 0'); } }
  for (const m of lab.missions) { words(fail, `mission ${m.name}`, m.name, [6, 34]); words(fail, `mission ${m.name}`, m.story, [50, 170]); words(fail, `mission ${m.name}`, m.hint, [30, 150]); words(fail, `mission ${m.name}`, m.lesson, [60, 220]); has(m, ['version', 'how', 'cut', 'near', 'solve'], `mission ${m.name}`); }
  for (const id of [...lab.missionHarm, ...lab.missions.flatMap((m) => m.harm ?? [])]) if (!lab.harm.some((h) => h.id === id)) fail('missionHarm', `${id} is not in harm`); if (!existsSync(join(content, lab.next.slug + '.mdx'))) fail('next', `there is no lab ${lab.next.slug}`); if (PATH[slug] && lab.next.slug !== PATH[slug]) fail('next', `the path through the labs goes on to ${PATH[slug]} (docs/live-labs/PATH.md)`); words(fail, 'next', lab.next.name, [4, 40]); words(fail, 'next', lab.next.say, [30, 130]);
}
function source(fail, lab, slug) {
  let code; try { code = readCode(slug, lab.code, root); } catch (e) { fail('code', e.message); return; }
  lab.pieces.forEach((l, v) => l.forEach(([id, head]) => { if (!code[id]) fail(`v${v} code`, `there is no piece ${id}`); words(fail, `piece ${id}`, head, [6, 48]); })); for (const id in code) { if (!lab.pieces.some((l) => l.some(([p]) => p === id))) fail('code', `piece ${id} is on no version`); for (const l of code[id].lines) if (l.text.length > 96) fail(`piece ${id}`, `a line of ${l.text.length} letters is too long for the panel: ${l.text}`); }
  const line = (id, want, k) => (k === undefined ? code[id]?.lines.find((l) => l.text.includes(want)) : code[id]?.lines[k]);
  lab.stories.forEach((s, v) => s().steps.forEach((x, i) => { if (!x.at) return; const [id, want, bit, k] = x.at, l = line(id, want, k), where = `v${v} step ${i + 1}`; if (!lab.pieces[v].some(([p]) => p === id)) fail(where, `piece ${id} does not belong to v${v}`); if (!l) return fail(where, `"${want}" is not in ${id}`); if (bit && !l.text.includes(bit)) fail(where, `"${bit}" is not in the line "${l.text}"`); }));
  for (const m of lab.missions) if (!line(m.cut[0], m.cut[1])) fail(`mission ${m.name}`, `"${m.cut[1]}" is not in ${m.cut[0]}`);
}
function stories(fail, lab, rooms = ROOMS) {
  let asked = 0; const painters = rooms.map((r) => painter(lab, r)); lab.stories.forEach((make, v) => {
    const { steps, end } = make(); if (steps.length < 5 || steps.length > 24) fail(`v${v}`, `${steps.length} steps, wanted 5 to 24`); words(fail, `v${v} end`, end?.say?.replace(/<\/?b>/g, ''), [30, 150]); if (v < lab.stories.length - 1) words(fail, `v${v} end`, end.go, [8, 34]); if (steps[0].ask) fail(`v${v}`, 'a question before anything has happened');
    if (steps.length && !steps.some((s) => s.key)) fail(`v${v}`, 'no step is marked as a change (key)');
    steps.forEach((s, i) => { const where = `v${v} step ${i + 1}`; words(fail, where, s.say, [12, 130], true);
      if (s.ask) { asked++; const { text, options, truth } = s.ask; words(fail, where, text, [20, 150], true); if (!/\?\**$/.test(text.trim())) fail(where, 'the question does not end with a question mark'); if (options.length < 2 || options.length > 4) fail(where, `${options.length} answers`); options.forEach(([t]) => words(fail, where, String(t), [1, 30])); const right = options.filter((o) => o[1] === truth).length; if (right !== 1) fail(where, `the machine says ${JSON.stringify(truth)}, and ${right} of the answers say so`); }
      painters.forEach((p, k) => { try { picture(fail, `${where} on ${SIZE[ROOMS.indexOf(rooms[k])]}`, p.look(s.view), rooms[k]); } catch (e) { fail(`${where} on ${SIZE[ROOMS.indexOf(rooms[k])]}`, e.stack.split('\n').slice(0, 2).join(' ')); } }); });
  }); if (!asked) fail('stories', 'nobody is asked anything');
}
const starts = (lab, m = {}) => Object.fromEntries(lab.dials.map((d) => [d.id, m[d.id] ?? d.start]));
const DT = 1 / 30;
/* the time this program worked, not the time it waited for a busy computer. The computers of GitHub are slower, so they get more of it */
const spent = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1000; };
function traffic(fail, lab) {
  let ms = 0, ticks = 0; const rooms = [ROOMS[0], ROOMS[4]].map((r) => [r, painter(lab, r)]); lab.versions.forEach((_, v) => { for (const seed of [11, 12]) {
    const random = dice(seed * 97 + v), where = `v${v} under traffic`, live = lab.live({ version: v, ...starts(lab), random }); try {
      for (let i = 0; i < 26 / DT; i++) { const t0 = spent(); live.tick(DT); ms += spent() - t0; ticks++; if (i % 9 === 0) { const [r, p] = rooms[(i / 9) % 2]; picture(fail, where, p.look(live.view(p.stage.room), {}), r, false); } if (i % 15 === 0) { const t = live.tell({ guessing: seed === 12, to() {}, task: false }); words(fail, where, t.text, [10, 215], true); if (t.acts.length > 4) fail(where, 'more than four buttons'); t.acts.forEach(([w]) => words(fail, where, w, [2, 30])); const m = live.meters(); if (m.length !== lab.meters.length) fail(where, 'meters do not fit lab.meters'); m.forEach(([s]) => { if (typeof s !== 'string' || !s || s.length > 14 || /NaN|undefined|Infinity/.test(s)) fail(where, `a meter says "${s}"`); });
          if (t.acts.length && random() < .5) t.acts[Math.floor(random() * t.acts.length)][1](); else if (!live.busy && random() < .16) live[lab.harm[Math.floor(random() * lab.harm.length)].id](); }
        for (const [what, r] of live.events()) if (what === 'result') { const c = lab.cell(r); if (c && (typeof c[0] !== 'string' || c[0].length > 7 || typeof c[1] !== 'boolean' || typeof c[2] !== 'string')) fail(where, `a field of the table is ${JSON.stringify(c)}`); if (typeof r.broken !== 'number' && !r.none) fail(where, 'a result without a number of broken promises'); if (r.broken) words(fail, where, lab.found(r), [8, 40]); } else if (typeof what !== 'string') fail(where, 'an event without a name'); }
    } catch (e) { fail(where, e.stack.split('\n').slice(0, 3).join(' ')); }
  } lab.harm.forEach((h) => { const live = lab.live({ version: v, ...starts(lab), random: dice(5) }); if (typeof live[h.id] !== 'function') fail(`v${v}`, `the machine has no ${h.id}()`); }); }); const each = ms / ticks, most = process.env.CI ? 16 : 4; if (each > most) fail('traffic', `one tick takes ${each.toFixed(1)} ms, wanted under ${most}`);
}
/* "Guess first" is on when a visitor comes: each harm in each version, once with each answer. Nobody is asked the same thing twice, and everybody sees how it ended */
function guesses(fail, lab) {
  lab.versions.forEach((_, v) => { for (const h of lab.harm) for (const pick of [0, 1, 2]) {
    const live = lab.live({ version: v, ...starts(lab), random: dice(31 + pick) }), tell = () => live.tell({ guessing: true, to() {}, task: false }), where = `v${v}, ${h.name}, with guessing`, asked = []; let came = 0, after = 0;
    const run = (sec) => { for (let i = 0; i < sec / DT; i++) { live.tick(DT); for (const [what] of live.events()) if (what === 'result') came++; } };
    try { run(3); tell(); live[h.id](); for (let i = 0; i < 260 && after < 20; i++) { run(.2); const t = tell(); if (came) after++; if (t.ask) { if (t.acts.length < 2) { fail(where, 'a question without answers'); break; } if (asked.includes(t.text)) { fail(where, `the same question again after the answer: "${t.text.replace(/<[^>]*>/g, '').slice(0, 60)}"`); break; } asked.push(t.text); t.acts[pick % t.acts.length][1](); } else if (t.acts.length && !came) t.acts[0][1](); }
      if (!came) fail(where, 'nothing comes out of it'); else if (came > 1 && asked.length) fail(where, `${came} results for one harm`); if (!asked.length) break; } catch (e) { fail(where, e.stack.split('\n').slice(0, 2).join(' ')); }
  } });
}
/* takes the steps of `solve`: a harm, a number of seconds to wait, { press }, { dial: [id, value] }. Gives how many promises broke */
export function solve(lab, m, how, seed) {
  const live = lab.live({ version: m.version, ...starts(lab, m), how, random: dice(seed) }); let broken = 0; const run = (sec, until = () => false) => { for (let i = 0; i < sec / DT; i++) { live.tick(DT); for (const [what, r] of live.events()) if (what === 'result') { broken = Math.max(broken, r.broken || 0); if (until()) return true; } } return false; };
  run(1 + (seed * 2.7) % 17); for (const s of m.solve) { if (typeof s === 'number') { run(s); continue; } if (s.press !== undefined) { live.press(s.press); run(.5); continue; } if (s.dial) { live[s.dial[0]] = s.dial[1]; live.changed?.(s.dial[0]); run(1); continue; } for (let i = 0; i < 90 && live.busy; i++) run(.1); live[s](); let came = false; for (let i = 0; i < 140 && !came; i++) { came = run(.1, () => true); if (!came && live.busy) { const { acts } = live.tell({ task: true, to() {} }); if (acts.length) acts[0][1](); } } run(2.5); } return broken;
}
function missions(fail, lab) { for (const m of lab.missions) { const N = 10, hit = [], clean = []; try { for (let s = 1; s <= N; s++) { hit.push(solve(lab, m, m.how, s)); clean.push(solve(lab, m, {}, s)); } } catch (e) { fail(`mission ${m.name}`, e.stack.split('\n').slice(0, 3).join(' ')); continue; } const n = hit.filter(Boolean).length; if (n < N * .8) fail(`mission ${m.name}`, `the changed code broke a promise in ${n} of ${N} tries, wanted 8`); if (clean.some(Boolean)) fail(`mission ${m.name}`, `the untouched code breaks a promise too (${clean.join(', ')})`);
  /* a button that breaks the untouched code as well would say "You found it" to somebody who has not seen the mistake */
  for (const id of m.harm ?? lab.missionHarm) try { let both = 0; for (let s = 1; s <= 4; s++) if (solve(lab, { ...m, solve: [id] }, m.how, s) && solve(lab, { ...m, solve: [id] }, {}, s)) both++; if (both) fail(`mission ${m.name}`, `"${lab.harm.find((h) => h.id === id)?.name ?? id}" breaks v${m.version} without the change too, so the mission can be won without seeing the mistake: take the button out (a mission may have its own list, harm: [...]), or put the mission into another version`); } catch (e) { fail(`mission ${m.name}`, e.stack.split('\n').slice(0, 3).join(' ')); } } }

/* ---------- the text below ---------- */
function text(fail, lab, slug) {
  const file = join(content, slug + '.mdx'), all = readFileSync(file, 'utf8'), [, head, body] = all.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/), data = yaml.load(head); if (data.slug !== slug) fail('text', 'the slug is another one'); for (const b of data.benchmarks || []) if (!b.measuredOn) fail('benchmarks', `"${b.metric}" has no machine and date: measure it or take it out`);
  const results = join(root, 'labs', slug, 'bench-results.json'); if (existsSync(results)) { let j; try { j = JSON.parse(readFileSync(results, 'utf8')); } catch { fail('bench-results.json', 'cannot be read'); } if (j && (j.benchmarks || []).length && !j.hardware) fail('bench-results.json', 'numbers without a machine'); }
  const lines = body.split('\n'); let run = 0, start = '', code = false, total = 0; const cut = () => { run = 0; start = ''; };
  for (const l of lines) { if (/^\s*```/.test(l)) { code = !code; cut(); continue; } if (code) continue; if (/^\s*(\||!\[|<(?!\/?(Tldr|p|b|i|em|strong|code|a|li|ul|ol|br|sub|sup)\b)|<\/(details|Curveball|Pitfall))/.test(l)) { cut(); continue; } if (/^#/.test(l)) { continue; } const n = count(l.replace(/\]\([^)]*\)/g, ']')); total += n; run += n; start ||= l.slice(0, 60); if (run > 300) { fail('text', `more than 300 words in a row without code, a table, a picture or a question, from "${start}"`); cut(); } }
  const gap = body.match(/```\w*\n\s*(?:[A-Z][A-Z_]{2,}|\.{3}|@@.*)\s*\n```/) || body.match(/@@\w+/); if (gap) fail('text', `a placeholder where real output belongs: "${gap[0].replace(/\s+/g, ' ').slice(0, 40)}"`);
  const words2 = body.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, ''); for (const [re, what] of [[/[—–]/, 'a long dash'], [/\b(simply|obviously|just)\b/i, 'a filler word'], [/production-ready|blazing|real benchmarks/i, 'advertising'], [/\/Users\/|192\.168|10\.0\.0\./, 'something of our own machine'], [/<WhatSurprisedMe|TODO|FIXME|lorem/i, 'something unfinished'], [/\b[A-Z]{2,}_[A-Z_]{2,}\b/, 'a placeholder'], [/@@/, 'a placeholder']]) { const m = words2.match(re); if (m) fail('text', `${what}: "${words2.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\n/g, ' ').trim()}"`); }
  if (!/<Tldr>/.test(body)) fail('text', 'no <Tldr>, so "In short" is empty'); if ((body.match(/<Curveball/g) || []).length < 2) fail('text', 'fewer than two questions (<Curveball>)'); if (total > 4200) fail('text', `${total} words, wanted at most 4,200: what the machine shows, the text does not say`); return total;
}

/* ---------- all labs ---------- */
async function check(slug, change = null, only = null) {
  const errors = [], seen = new Set(), fail = (where, what) => { const key = where.replace(/ on .*/, '') + what; if (!seen.has(key)) { seen.add(key); errors.push(`${where}: ${what}`); } }; let { lab } = await import(pathToFileURL(join(labsDir, slug, 'lab.js'))); if (change) lab = change(lab); let total = 0;
  for (const [name, run] of Object.entries({ shape: () => shape(fail, lab, slug), source: () => source(fail, lab, slug), stories: () => stories(fail, lab, change ? [ROOMS[0]] : ROOMS), traffic: () => traffic(fail, lab), guesses: () => guesses(fail, lab), missions: () => missions(fail, lab), text: () => { total = text(fail, lab, slug); }, idea: () => { const body = readFileSync(join(content, slug + '.mdx'), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, ''); idea(fail, lab, body, { painter, picture }); } })) if (!only || only === name) try { run(); } catch (e) { fail(name, e.stack.split('\n').slice(0, 3).join(' ')); }
  const own = join(labsDir, slug, 'check.mjs'); if (!change && existsSync(own)) try { await (await import(pathToFileURL(own))).default({ lab, fail, write, root }); } catch (e) { fail('check.mjs', e.stack.split('\n').slice(0, 3).join(' ')); } return { errors, total };
}
/* what a careless hand could do to a lab. Each of them has to be noticed */
const step = (lab, fn) => ({ ...lab, stories: lab.stories.map((make, v) => () => { const s = make(); return { ...s, steps: s.steps.map((x, i) => fn(x, i, v) || x) }; }) });
const HANDS = [
  ['the answers do not fit the machine', 'stories', (lab) => step(lab, (x) => x.ask && { ...x, ask: { ...x.ask, options: x.ask.options.map(([t, v]) => [t, typeof v === 'number' ? v + .5 : v + '?']) } })],
  ['a marked line that is not in the code', 'source', (lab) => step(lab, (x, i, v) => v === 1 && i === 1 && { ...x, at: [lab.pieces[1][0][0], 'this line does not exist'] })],
  ['a control that takes its value from the title of a mission', 'shape', (lab) => ({ ...lab, dials: [{ ...(lab.dials[0] ?? { name: 'a control', start: 1 }), id: 'name' }, ...lab.dials.slice(1)] })],
  ['a mission without its change', 'missions', (lab) => ({ ...lab, missions: lab.missions.map((m) => ({ ...m, how: {} })) })],
  ['the change is in the untouched code too', 'missions', (lab) => ({ ...lab, live: (o) => lab.live({ ...o, how: o.how && Object.keys(o.how).length ? o.how : lab.missions[0].how }) })],
  ['a button that wins a mission without the mistake', 'missions', (lab) => { const [m, ...rest] = lab.missions, id = lab.harm.map((h) => h.id).find((x) => !m.solve.includes(x)); return { ...lab, missions: [{ ...m, harm: [...(m.harm ?? lab.missionHarm), id] }, ...rest], live: (o) => { const x = lab.live(o), press = x[id], events = x.events; let hurt = false; x[id] = (...a) => { hurt = true; return press.apply(x, a); }; x.events = () => { const e = events.call(x); if (!hurt) return e; hurt = false; return [...e, ['result', { broken: 1 }]]; }; return x; } }; }],
  ['a sentence that is too long, with an arrow', 'stories', (lab) => step(lab, (x, i) => i === 1 && { ...x, say: x.say + ' → ' + 'and so on '.repeat(14) })],
  ['a machine that stops with an error', 'traffic', (lab) => ({ ...lab, live: (o) => { const m = lab.live(o), tick = m.tick; let t = 0; m.tick = (dt) => { if ((t += dt) > 3) throw new Error('on purpose'); tick(dt); }; return m; } })],
  ['a question that comes back after every answer', 'guesses', (lab) => ({ ...lab, live: (o) => { const m = lab.live(o), tell = m.tell; let hurt = false; for (const h of lab.harm) { const f = m[h.id]; m[h.id] = (...a) => { hurt = true; return f.apply(m, a); }; } m.tell = (c) => { const t = tell.call(m, c); return hurt && c.guessing ? { ...t, text: 'What will happen now?', ask: true, acts: [['Yes', () => {}], ['No', () => {}]] } : t; }; return m; } })],
  ['a picture in the text whose steps are gone', 'idea', (lab) => step(lab, (x) => ({ ...x, say: 'Now ' + x.say }))],
  ['words that hang out of the picture', 'stories', (lab) => ({ ...lab, stage: (c, o) => { const s = lab.stage(c, o), get = c.getContext('2d'), set = s.set; s.set = (...a) => { set(...a); get.words = []; }; const fill = get.fillText.bind(get); let n = 0; get.fillText = (t, x, y) => fill(t, x + c.width * [.3, .45, .6][n++ % 3], y); return s; } })],
];

const t0 = performance.now(); let wrong = 0;
for (const slug of slugs) {
  if (prove) { for (const [what, part, change] of HANDS) { const { errors } = await check(slug, change, part); if (!errors.length) { wrong++; console.log(`${slug}: nobody noticed ${what}`); } } console.log(`${slug}: broken on purpose in ${HANDS.length} ways`); continue; }
  const { errors, total } = await check(slug); wrong += errors.length; console.log(errors.length ? `${slug}: ${errors.length} to fix\n${errors.slice(0, 40).map((e) => '  ' + e).join('\n')}${errors.length > 40 ? `\n  and ${errors.length - 40} more` : ''}` : `${slug}: good (${total} words below)`);
}
console.log(`${slugs.length} labs in ${((performance.now() - t0) / 1000).toFixed(1)} s${wrong ? `, ${wrong} things to fix` : ', all good'}`); process.exit(wrong ? 1 : 0);
