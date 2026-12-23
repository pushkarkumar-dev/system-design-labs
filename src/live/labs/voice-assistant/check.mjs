/* Does the assistant on the page do what the lab's code does? This plays fixed calls on talk.js and writes down every event
   with its time, and what is in the memory at the end. labs/voice-assistant/tests/test_page.py builds the same calls as
   real samples of sound and asks the Python code. node tools/labs_check.mjs voice-assistant --write makes the list again after
   a change. Besides, each harm is run once in each version, and the table of the page is written down here. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createTalk } from './talk.js';

const F = 'when does the library close on friday', S = 'when does the library close on saturday', B = 'when does the bus leave';
/* [name, settings, what is said: [at, text, pauses], noise of the room, how long the call is] */
const CALLS = [
  ['three questions', {}, [[0, F], [8000, 'and on saturday'], [18000, B]], 0, 30000],
  ['a pause of 350 ms', {}, [[0, S, { 5: 350 }]], 0, 12000],
  ['a pause of 700 ms', {}, [[0, S, { 5: 700 }]], 0, 14000],
  ['a wait of 200 ms only', { silence: 200 }, [[0, S, { 5: 350 }]], 0, 12000],
  ['stop in a long answer', {}, [[0, B], [4200, 'stop']], 0, 12000],
  ['a long talk', {}, [[0, 'will it rain tomorrow'], [7000, 'is the library open on sunday'], [14000, F], [21000, 'and on saturday']], 0, 29000],
  ['a loud café', {}, [[500, F]], .03, 12000],
  ['a loud café and a higher line', { loud: .05 }, [[500, F]], .03, 12000],
];
function play(version, [name, settings, said, noise, length]) {
  const T = createTalk({ version, ...settings }), events = [];
  if (noise) T.noise(0, length, noise);
  for (const [at, text, pause] of said) T.say(text, { at, pause });
  while (T.now < length) { T.tick(); for (const e of T.take()) events.push([e.at, e.type, e.text ?? e.heard]); }
  return { name, version, settings, said, noise, length, events, memory: T.memory.map((l) => `${l.who}: ${l.text}`) };
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/voice-assistant/tests/page_cases.json');
  const cases = [0, 1, 2, 3].flatMap((v) => CALLS.map((c) => play(v, c)));
  const now = JSON.stringify({ made_by: 'node tools/labs_check.mjs voice-assistant --write', cases }).replace(/\{"name"/g, '\n{"name"') + '\n';
  if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/voice-assistant/tests/page_cases.json is not what the page does now: run it with --write, then pytest');
}
