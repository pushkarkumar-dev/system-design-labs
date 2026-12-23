/* Does the page do what the real server does? This writes down every message that reaches a server in the four episodes and
   under traffic, with the jobs that ran at that moment, and what came back. labs/mcp-server/tests/test_page.py sends the same
   messages through the Python servers. node tools/labs_check.mjs mcp-server --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './lab.js';
import { Copy } from './mcp.js';
import { stories } from './story.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const jobs = (c) => Object.entries(c.running).map(([name, j]) => [name, j.run, j.hours]);

/* runs something while every message that a server gets is written down */
function recorded(run) {
  const open = Copy.prototype.open, all = [];
  Copy.prototype.open = function (message) {
    const work = open.call(this, message), note = { copy: this, message, work, before: null, after: null }, { go, stop } = work;
    work.go = () => { note.before ??= jobs(this.c); go(); if (work.over) note.after ??= jobs(this.c); return work; };
    work.stop = () => { note.before ??= jobs(this.c); stop(); note.after ??= jobs(this.c); return work; };
    all.push(note); return work;
  };
  try { run(); } finally { Copy.prototype.open = open; }
  return all.filter((n) => n.work.over).map(({ copy, message, work, before, after }) => ({ version: copy.version, secret: copy.secret, message, before, after, answer: work.answer ?? null, news: work.news, printed: work.printed }));
}
function traffic(set, harm, seed, press) {
  const live = lab.live({ ...set, random: dice(seed) }), go = (s) => { for (let t = 0; t < s; t += 1 / 30) live.tick(1 / 30); }; go(1.5 + seed); if (harm) live[harm](); for (let i = 0; i < 40; i++) { go(.3); if (press) live.press(press); }
}
function cases() {
  const runs = recorded(() => {
    for (const tell of stories) tell();
    for (const version of [0, 1, 2, 3]) for (const copies of [1, 2]) for (const [i, { id }] of lab.harm.entries()) traffic({ version, copies }, id, i % 3, id === 'wrong' ? (copies > 1 ? 'yes' : 'no') : null);
  });
  const seen = new Set(), once = runs.filter((r) => { const k = JSON.stringify(r).replace(/"(id|progressToken)":\d+/g, ''); return !seen.has(k) && seen.add(k); });
  const missions = lab.missions.map((m) => ({ name: m.name, file: lab.code[m.cut[0]].file, line: m.cut[1], put: m.put ?? null }));
  return `{"made_by": "node tools/labs_check.mjs mcp-server --write",\n"runs": [\n${once.map((c) => JSON.stringify(c)).join(',\n')}\n],\n"missions": [\n${missions.map((m) => JSON.stringify(m)).join(',\n')}\n]}\n`;
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/mcp-server/tests/page_cases.json'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/mcp-server/tests/page_cases.json is not what the page does now: run it with --write, then pytest');
}
