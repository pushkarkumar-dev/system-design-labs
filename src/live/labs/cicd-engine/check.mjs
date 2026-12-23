/* Does the page do what the engine does? Here the pushes of the page are planned by shop.js, and written down: what ran,
   in which order, what came off the shelf, what failed. labs/cicd-engine/pkg/cicd/page_test.go pushes the same changes
   through the real engine. node tools/labs_check.mjs cicd-engine --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createLive } from './live.js';
import { IDS, plan, push, start, warm } from './shop.js';

const PUSHES = [{ kind: 'none' }, { kind: 'page' }, { kind: 'fn', step: 'utils' }, { kind: 'comment' }, { kind: 'env' }, { kind: 'check' }, { kind: 'round' }, { kind: 'wrong' }, { kind: 'fn', step: 'prices' }, { kind: 'comment' }];
function serve([version, workers]) {
  let repo = start(); const store = version === 2 ? warm(repo).store : new Map();
  const pushes = PUSHES.map((p, n) => {
    const next = push(repo, p, n), run = plan({ version, repo: next, store: p.kind === 'none' ? new Map() : store, workers }), release = [], started = []; let begun = 0;
    for (const e of run.events) { const s = run.spans[e.id]; if (s.cached) continue; if (e.what === 'start') begun++; else { release.push(e.id); started.push(begun); } }
    for (const [k, out] of run.saved) store.set(k, out); if (run.passed) repo = next;
    return { kind: p.kind, step: p.step ?? '', n, release, started, status: Object.fromEntries(IDS.map((id) => [id, run.spans[id].status])) };
  });
  return { version, workers, pushes };
}
/* the table on the page. Whoever changes the machine sees here what it does to the answers */
const TABLE = { comment: '35 19 4', round: '32 16 16', check: '32 16 5', env: '35 19 3', wrong: '12 7 3' };
function answer(version, harm) {
  const live = createLive({ version, random: () => 0 }); let got = null;
  for (let i = 0; i < 6; i++) live.tick(1 / 30); live[harm](); for (let i = 0; i < 600 && !got; i++) { live.tick(1 / 30); for (const [what, r] of live.events()) if (what === 'result') got = r; } return got?.time;
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/cicd-engine/tests/page.json'), all = [[0, 1], [1, 3], [2, 3], [1, 2], [2, 10]].map(serve);
  const now = JSON.stringify({ about: 'Made by: node tools/labs_check.mjs cicd-engine --write. What the engine on the page does with these pushes. pkg/cicd/page_test.go asks the real one.', cases: all }).replace(/\{"kind"/g, '\n{"kind"') + '\n';
  if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'tests/page.json is not what the page does now: run it with --write, then go test ./...');
  for (const harm in TABLE) { const got = [0, 1, 2].map((v) => answer(v, harm)).join(' '); if (got !== TABLE[harm]) fail('table', `${harm} gives "${got}", and the texts say "${TABLE[harm]}"`); }
}
