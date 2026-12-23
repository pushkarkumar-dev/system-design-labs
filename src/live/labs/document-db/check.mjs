/* Does the store on the page answer like the real one? This writes down what happens to the club: the questions of the
   story in each version, a move, a new member with all four fields, a restart, half a document and the save after it.
   labs/document-db/tests/page.rs does the same with the Rust code. node tools/labs_check.mjs document-db --write makes
   the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { club, createStore, encode, member, recordBytes } from './docs.js';

const CLUB = club();
const long = { ...member(1002), hobbies: ['chess', 'bikes', 'bread', 'jazz', 'maps', 'kites', 'tennis', 'singing', 'clay', 'stars'] };
const json = (v) => JSON.stringify(v), hex = (b) => b.map((x) => x.toString(16).padStart(2, '0')).join('');
const FIND = [{ city: 'Lima' }, { active: true, city: 'Lima' }, { active: true }, { city: 'Oslo' }, { city: 'Rome' }, { name: 'Eva' }, { _id: 388 }];

function life(version) {
  const store = createStore(version), out = [`version ${version}`];
  for (const doc of CLUB) store.save(doc);
  const ask = () => { for (const filter of FIND) { const r = filter._id ? store.fetch(filter._id) : store.find(filter); out.push(`find ${json(filter)} | ${r.read.length} | ${r.found.length} ${r.found.reduce((s, id) => s + id, 0)} | ${r.index ?? '-'}`); } };
  const index = (field) => { store.createIndex(field); out.push(`index ${field}`); }, save = (doc) => { store.save(doc); out.push(`save ${json(doc)}`); }, restart = () => { store.restart(); out.push('restart'); out.push(`size ${store.size}`); };
  ask(); index('city'); ask(); index('active'); ask();
  save({ ...CLUB[0], city: 'Rome' }); ask();
  index('age'); index('name'); save({ _id: 1001, name: 'Eva', city: 'Rome', active: true, age: 29 }); ask();
  restart(); ask();
  if (version) {
    const keep = Math.max(8, Math.floor(recordBytes(long) * .4));
    store.tear(long, .4); out.push(`tear ${recordBytes(long) - keep} ${json(long)}`); restart();
    save({ _id: store.nextId(), name: 'Rosa', city: 'Quito', active: true }); restart(); ask();
  }
  return out;
}
const cases = () => '# Made by: node tools/labs_check.mjs document-db --write\n# What the store on the page answered. tests/page.rs asks the real one.\n# find: filter | documents read | found, and the sum of their numbers | the index that was used\n\n'
  + CLUB.map((d) => `doc ${json(d)}`).join('\n') + '\n\n' + [1, 2, 1000].map((id) => `bytes ${hex(encode(CLUB[id - 1]))} ${json(CLUB[id - 1])}`).join('\n') + '\n\n'
  + [0, 1, 2, 3].map((v) => life(v).join('\n')).join('\n\n') + '\n';

export default function check({ fail, write, root }) {
  const file = join(root, 'labs/document-db/tests/page_cases.txt'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/document-db/tests/page_cases.txt is not what the page does now: run it with --write, then cargo test');
}
