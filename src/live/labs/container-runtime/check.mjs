/* Does the small Linux on the page answer like the toy Linux of the lab's tests? This asks linux.js the five commands of
   the page, on a fresh container each time, in every version and with the line of each mission taken out, and writes down
   the answers. labs/container-runtime/pkg/runtime/page_test.go asks the Go code on the toy the same.
   node tools/labs_check.mjs container-runtime --write makes the list again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createWorld } from './linux.js';

const list = (l) => l.map(([p, name]) => `${p}:${name}`).join(' ') || '-';
function cases() {
  const out = [];
  const walls = [[0], [1], [2], [3], [1, 'noProc'], [2, 'noProc'], [3, 'keepsOld']];
  for (const [version, line] of walls) for (const [memory, processes] of version >= 2 ? [[64, 20], [32, 12], [512, 60]] : [[64, 20]]) {
    const how = line ? { [line]: true } : {}, fresh = () => createWorld({ version, how, memory, processes });
    let w = fresh(); const log = [`case v${version} ${line ?? '-'} ${memory} ${processes}`, `ps ${list(w.ps())}`, `hostps ${list(w.hostPs())}`, `ls ${w.ls().join(' ')}`, `lsold ${w.lsOld().join(' ') || '-'}`];
    w.rename('hacked'); log.push(`rename ${w.hostName}`);
    w = fresh(); const run = w.fork(); log.push(`fork ${run} ${w.hostPs().length}`);
    w = fresh(); log.push(`take ${w.take(1000)}`);
    w = fresh(); w.wipe(); log.push(`wipe ${w.letter() ? 'there' : 'gone'} ${version === 3 ? w.imageLeft() : '-'}`);
    out.push(log.join('\n'));
  }
  return out;
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/container-runtime/testdata/page_cases.txt');
  const now = '# Made by: node tools/labs_check.mjs container-runtime --write\n# What the small Linux on the page answers. pkg/runtime/page_test.go asks the Go code on the toy Linux of the tests.\n\n' + cases().join('\n\n') + '\n';
  if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/container-runtime/testdata/page_cases.txt is not what the page does now: run it with --write, then go test ./...');
}
