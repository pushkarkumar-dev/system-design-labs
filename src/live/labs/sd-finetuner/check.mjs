/* Does the model in the browser do what the lab's code does? This writes down where the dots land here.
   labs/sd-finetuner/tests/test_page.py trains the same with the Python code. After a change:
   node tools/labs_check.mjs sd-finetuner --write */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, CATS, RUN, YOURS, breedsLeft, draw, lessonsOf, ordinary, share, teach, training, PHOTOS } from './model.js';

const STEPS = 100, round = (v) => +v.toFixed(3);
const read = (m) => {
  const d = draw(m, 'a dog', 32), k = draw(m, 'a sks dog', 32), c = draw(m, 'a cat', 32);
  return { dots: [...d].slice(0, 16).map(round), yours: round(share(k, YOURS)), dog_yours: round(share(d, YOURS)), breeds: breedsLeft(d), cats: breedsLeft(c, CATS) };
};
function cases() {
  const lesson = (name, run, extra = {}) => { run.step(STEPS); return { name, ...extra, ...read(run.model) }; };
  const wrong = () => { const o = ordinary(BASE); return training(BASE, [lessonsOf(2, PHOTOS)[0], { caption: 'a sks dog', pictures: o }]); };
  const loud = training(BASE, lessonsOf(3, PHOTOS, ordinary(BASE)), { strips: true, random: true });
  return {
    made: 'node tools/labs_check.mjs sd-finetuner --write', steps: STEPS, base: { name: 'base', ...read(BASE) },
    lessons: [0, 1, 2, 3].map((v) => lesson(`v${v}`, teach(v), { version: v })),
    wrong_caption: lesson('v2, ordinary dogs captioned "a sks dog"', wrong()), random_strips: { name: 'strips start random', ...read(loud.model) },
  };
}
export default function check({ fail, write: save, root }) {
  const file = join(root, 'labs/sd-finetuner/tests/page_cases.json');
  if (save) writeFileSync(file, JSON.stringify(cases()) + '\n'); else if (!existsSync(file)) fail('cases', 'labs/sd-finetuner/tests/page_cases.json is missing: run with --write');
  else if (Math.abs(JSON.parse(readFileSync(file, 'utf8')).base.dots[0] - read(BASE).dots[0]) > .002) fail('cases', 'page_cases.json is not what the page does now: run it with --write, then python -m pytest');
  if (!/M1/.test(RUN.machine)) fail('run', 'run.json is not a real run of the lab');
}
