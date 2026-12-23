/* Does the model on the page paint the same pictures as the lab's? This writes down pictures that the browser's model
   paints. labs/controlnet/tests/test_page.py paints the same ones with PyTorch and compares. After a change of the page:
   node tools/labs_check.mjs controlnet --write */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DRAWN, RUN, changed, colourIn, floorAt, floorDrawing, onLines, sample } from './model.js';

const HIGH = 9;
/* name, which controls, what Mira drew, the noise, and what was changed in the code */
const CASES = [
  ['v0', [], 'box', 0], ['v1, random joins', ['random'], 'box', 0], ['v2 before the training', ['zero'], 'box', 0],
  ...Object.keys(RUN.snapshots).map((n) => [`v2 after ${n} steps`, [`outline@${n}`], 'box', 0]),
  ['v2, box', ['outline'], 'box', 0], ['v2, tent', ['outline'], 'tent', 1], ['v2, ball, blue', ['outline'], 'ball', 3, {}, 2],
  ['mission 1, the copy set to zero', ['dead'], 'tent', 0], ['v3, both', ['outline', 'depth'], 'box', 0],
  ['v3, Ravi at zero', ['outline', 'depth'], 'box', 0, {}, 0, [1, 0]], ['mission 2, averaged', ['outline', 'depth'], 'box', 3, { average: true }],
];

function cases() {
  return CASES.map(([name, which, drawing, seed, how = {}, word = 0, scales = [1, 1]]) => {
    const parts = which.map((w, i) => ({ which: w, scale: scales[i], drawing: w === 'depth' ? floorDrawing(HIGH) : DRAWN[drawing].bits }));
    const p = sample({ word, seed, parts, how }).picture;
    return { name, which, drawing, seed, word, floor: HIGH, scales: scales.slice(0, which.length), average: !!how.average,
      on_lines: onLines(p, DRAWN[drawing], word), floor_right: floorAt(p, HIGH), colour: colourIn(p), picture: Array.from(p, (v) => +v.toFixed(3)) };
  });
}
/* the last digits depend on the machine and on the arithmetic */
const same = (a, b) => a.length === b.length && a.every((c, i) => c.name === b[i].name && c.on_lines === b[i].on_lines && c.colour === b[i].colour && changed(c.picture, b[i].picture) === 0);

export default function check({ fail, write, root }) {
  const file = join(root, 'labs/controlnet/tests/page_cases.json'), now = cases();
  if (write) writeFileSync(file, JSON.stringify({ made: 'node tools/labs_check.mjs controlnet --write', cases: now }) + '\n');
  else if (!existsSync(file) || !same(JSON.parse(readFileSync(file, 'utf8')).cases, now)) fail('cases', 'labs/controlnet/tests/page_cases.json is not what the page does now: run it with --write, then python -m pytest');
  if (/STAND-IN/.test(RUN.machine)) fail('run', 'run.json is not a real run of the lab');
}
