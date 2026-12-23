/* Do the executors on the page do what the lab's code does? This writes down the log, the keys and the picture of many
   orders, one after the other, in every version and with a big and a small GPU. labs/comfyui-executor/tests/test_page.py
   gives the same orders to the Python code. node tools/labs_check.mjs comfyui-executor --write makes the list again. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { WORKFLOW, createExecutor, numbers, order, sha256 } from './graph.js';
import { lab } from './lab.js';

const ORDERS = [{}, {}, { seed: 6 }, { name: 'cat-2' }, { text: 'a dog on a red sofa' }, { avoid: 'blur, text' }, { file: 'paint' }, {}, { seed: 7 }, { file: 'paint', seed: 7 }, { file: 'comic', text: 'Größe, 猫 🙂 "x"' }, { file: 'clay' }, { seed: 7 }, { file: 'comic', seed: 9 }];
function cases() {
  const runs = [];
  for (const version of [0, 1, 2]) for (const mb of [12000, 6937, 6000, 4000]) {
    const E = createExecutor({ version, mb }); runs.push({ version, mb, orders: ORDERS.map((o) => { const out = E.run(order(o)); return { order: o, log: E.log.map((e) => [e.what, typeof e.thing === 'string' ? e.thing : `${e.thing.file}:${e.thing.part}`]), models: E.models.map((m) => `${m.file}:${m.part}`), keys: E.keys, picture: out.image ? out.image.pixels : null }; }) });
  }
  return JSON.stringify({ made_by: 'node tools/labs_check.mjs comfyui-executor --write', workflow: WORKFLOW, numbers: [[8, 'photo.safetensors', 'a cat'], [3, 5], [4, [1, 2, 3], 1]].map((a) => [a, numbers(...a)]), sha256: ['', 'abc', 'x'.repeat(200)].map((t) => [t, sha256(t)]), runs }).replace(/\{"(version|order)"/g, '\n{"$1"') + '\n';
}
/* whoever guesses is asked once, and then sees what happens */
function guesses(fail) {
  for (const version of [0, 1, 2]) for (const { id } of lab.harm) for (const pick of [0, 1]) {
    const live = lab.live({ version, text: '', gpu: 12, random: () => .4 }), tell = () => live.tell({ guessing: true }); let asked = 0, came = 0; const go = (s) => { for (let t = 0; t < s; t += 1 / 30) { live.tick(1 / 30); for (const [what] of live.events()) if (what === 'result') came++; } };
    go(3); tell(); live[id](); for (let i = 0; i < 100 && !came; i++) { go(.22); const t = tell(); if (t.ask) { asked++; t.acts[pick][1](); } } if (asked !== 1 || came !== 1) fail(`v${version} ${id}`, `with guessing: asked ${asked} times, ${came} results`);
  }
}
export default function check({ fail, write, root }) {
  guesses(fail);
  const file = join(root, 'labs/comfyui-executor/tests/page_cases.json'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/comfyui-executor/tests/page_cases.json is not what the page does now: run it with --write, then pytest');
}
