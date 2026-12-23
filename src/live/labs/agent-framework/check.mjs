/* Does the page do what the real agents do? This writes down every run of the four episodes and many runs from the shop under
   traffic: the size and the fingerprint of each prompt, what the model said when it was not in the script, which results were
   odd, and what came out. labs/agent-framework/tests/test_page.py plays the same runs with the Python code, and both missions
   with the changed line. node tools/labs_check.mjs agent-framework --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './lab.js';
import { played, stories } from './story.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const end = (v) => ({ ...(v.stopped ? { stopped: v.stopped } : { answer: v.answer }), sent: v.meter.sent, fresh: v.meter.fresh, written: v.meter.written });
const told = (p) => ({ version: p.version, script: p.limits.name, tools: 'shop', budget: null, window: 600, prompts: p.turns.map((t) => [t.size, t.mark]), said: p.said, odd: p.odd, end: end(p) });
const lived = (c, version) => ({ version, script: c.name, tools: 'till', budget: c.budget, window: c.limit, prompts: c.strips.map((q, i) => [q.size, c.marks[i]]), said: c.said, odd: c.odd, end: c.x.done ? end(c.x.value) : null });

/* some seconds of traffic with one harm in it, and every customer that came */
function traffic(set, harm, seed, sec = 11) {
  const live = lab.live({ ...set, random: dice(seed) }), go = (s) => { for (let t = 0; t < s; t += 1 / 30) live.tick(1 / 30); }; go(1.5 + seed); if (harm) live[harm](); go(sec); return live.runs.filter((c) => c.strips.length).map((c) => lived(c, set.version));
}
function cases() {
  for (const tell of stories) tell(); const all = played.map(told), missions = [];
  /* a tool that never comes back: the real v0 and v1 would never come back either, so only the first prompt is compared */
  for (const c of all) if (Object.values(c.odd).includes('never')) { c.prompts = c.prompts.slice(0, 1); c.odd = {}; c.said = {}; c.end = null; }
  for (const version of [0, 1, 2, 3]) for (const things of [1, 2, 3]) for (const [i, harm] of [null, ...lab.harm.map((h) => h.id)].entries()) all.push(...traffic({ version, things }, harm, i % 3));
  for (const version of [0, 1, 2, 3]) all.push(...traffic({ version, things: 3, budget: 2500 }, null, 1)); for (const window of [400, 800]) all.push(...traffic({ version: 3, things: 3, window }, 'dream', 2, 16));
  for (const m of lab.missions) {
    const { file } = lab.code[m.cut[0]], live = lab.live({ version: m.version, things: m.things, how: m.how, random: dice(5) }), go = (s) => { for (let t = 0; t < s; t += 1 / 30) live.tick(1 / 30); }; go(4); for (const s of m.solve) { if (typeof s === 'number') go(s); else if (s.dial) { live[s.dial[0]] = s.dial[1]; live.changed(s.dial[0]); } else { live[s](); go(9); } }
    missions.push({ name: m.name, file, line: m.cut[1], put: m.put, runs: live.runs.filter((c) => c.x.done).map((c) => lived(c, m.version)) });
  }
  const seen = new Set(), once = all.filter((c) => { const k = JSON.stringify(c); return !seen.has(k) && seen.add(k); });
  return `{"made_by": "node tools/labs_check.mjs agent-framework --write",\n"runs": [\n${once.map((c) => JSON.stringify(c)).join(',\n')}\n],\n"missions": [\n${missions.map((m) => JSON.stringify(m)).join(',\n')}\n]}\n`;
}
/* whoever guesses is asked once, and then sees what happens */
function guesses(fail) {
  for (const version of [0, 1, 2, 3]) for (const { id } of lab.harm) for (const pick of [0, 1, 2]) {
    const live = lab.live({ version, things: 2, random: dice(3) }), tell = () => live.tell({ guessing: true }); let asked = 0, came = 0; const go = (s) => { for (let t = 0; t < s; t += 1 / 30) { live.tick(1 / 30); for (const [what] of live.events()) if (what === 'result') came++; } };
    go(3); tell(); live[id](); for (let i = 0; i < 100 && !came; i++) { go(.22); const t = tell(); if (t.ask) { asked++; t.acts[pick][1](); } } if (asked !== 1 || came !== 1) fail(`v${version} ${id}`, `with guessing: asked ${asked} times, ${came} results`);
  }
}
export default function check({ fail, write, root }) {
  guesses(fail);
  const file = join(root, 'labs/agent-framework/tests/page_cases.json'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/agent-framework/tests/page_cases.json is not what the page does now: run it with --write, then pytest');
}
