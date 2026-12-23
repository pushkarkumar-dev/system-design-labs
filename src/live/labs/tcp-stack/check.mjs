/* Does the TCP on the page do what the C code does? Many small networks with faults are run here with tcp.js, and
   what happened is written down: the blocks sent, the answers, what arrived and when. labs/tcp-stack/tests/page_test.c
   runs the same networks with the C code and wants the same lines. node tools/labs_check.mjs tcp-stack --write makes
   the list again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createPair } from './tcp.js';
import { lab } from './lab.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/* one network. faults: ['lose:c5', 'late:s2', 'copy:c7']: the fifth segment that end c sends is lost, and so on */
function play(version, blocks, faults) {
  const p = createPair({ version, faults: faults.map((f) => { const [fate, who] = f.split(':'); return { from: who[0] === 's' ? 1 : 0, nth: Number(who.slice(1)), fate }; }) });
  p.open(); for (let i = 0; i < blocks; i++) p.write(String.fromCharCode(97 + i));
  let done = 0; while (p.now < 5000) { p.step(); if (!done && p.got.length >= blocks) done = p.now; }
  const sent = p.log.filter((w) => w.from === 0 && w.seg.len).length, asks = p.log.filter((w) => w.from === 1 && w.seg.flags.includes('A') && !w.seg.flags.includes('S')).map((w) => w.seg.ack);
  return `v${version} blocks=${blocks}${faults.map((f) => ` ${f}`).join('')} => sent=${sent} done=${done || 'never'} got=${p.got.slice(0, 40).map((g) => g.word).join('') || '-'} asks=${asks.join(',') || '-'}`;
}

function cases() {
  const out = [];
  for (const v of [0, 1, 2, 3]) {
    for (const faults of [[], ['lose:c5'], ['lose:s3'], ['late:c5'], ['copy:c6'], ['lose:c1'], ['lose:s1'], ['lose:c2'], ['lose:c5', 'lose:c6'], ['lose:c10']]) out.push(play(v, 8, faults));
    out.push(play(v, 24, ['lose:c12']), play(v, 24, ['lose:c5']), play(v, 30, ['lose:c20', 'lose:c21', 'lose:c22']));
    for (let seed = 1; seed <= 12; seed++) {
      const random = dice(v * 100 + seed), faults = new Map();
      for (let i = 0; i < 6; i++) { const who = (random() < .65 ? 'c' : 's') + (1 + Math.floor(random() * 24)); if (!faults.has(who)) faults.set(who, ['lose', 'lose', 'late', 'copy'][Math.floor(random() * 4)]); }
      out.push(play(v, 8 + Math.floor(random() * 16), [...faults].map(([who, fate]) => `${fate}:${who}`)));
    }
  }
  return '# Made by: node tools/labs_check.mjs tcp-stack --write\n# What the TCP on the page did. tests/page_test.c asks the C code the same.\n' + out.join('\n') + '\n';
}

/* one answer to each question is right */
function fair(fail) {
  for (const version of lab.versions.keys()) for (const { id } of lab.harm) {
    let right = 0, asked = 0;
    for (let pick = 0; pick < (asked || 1); pick++) {
      const live = lab.live({ version, loss: 0, random: dice(3) }), tell = () => live.tell({ guessing: true }), go = (s) => { for (let t = 0; t < s; t += 1 / 30) live.tick(1 / 30); };
      go(2); live[id](); go(.2); const t = tell(); if (!t.ask) break; asked = t.acts.length; t.acts[pick][1]();
      let came = false; for (let i = 0; i < 200 && !came; i++) { go(.25); came = live.events().some(([what]) => what === 'result'); }
      if (/^\*\*Right/.test(tell().text)) right++;
    }
    if (asked && right !== 1) fail(`v${version} ${id}`, `${right} of ${asked} answers are right`);
  }
}

export default function check({ fail, write, root }) {
  fair(fail);
  const file = join(root, 'labs/tcp-stack/tests/page_cases.txt'), now = cases();
  if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'page_cases.txt is not what the page does now: run it with --write, then make test');
}
