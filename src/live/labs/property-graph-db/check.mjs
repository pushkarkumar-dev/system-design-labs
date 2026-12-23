/* Does the page answer like the real graph? This writes down questions about the town and the roads, with every change the
   page can make, and what graph.js answered. labs/property-graph-db/tests/page.rs asks the Rust code the same.
   node tools/labs_check.mjs property-graph-db --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NAMES, NET, OLD_ROADS, ROADS, STRANGERS, ask, cheapest, createTown } from './graph.js';

const TOWNS = { start: () => {}, circle: (t) => t.add(3, 0), cut: (t) => t.cut(1), strangers: (t) => { t.strangers = STRANGERS; }, 'all friends': (t) => { for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) if (a !== b && !t.find(a, b)) t.add(a, b); } };

function cases() {
  const out = [];
  for (const [name, change] of Object.entries(TOWNS)) {
    const town = createTown(); change(town);
    out.push(`town ${town.strangers} ${[...town.edges.values()].map((e) => `${e.from}-${e.to}`).join(',')}  # ${name}`);
    for (let v = 0; v < 4; v++) for (const hops of [1, 2, 3]) for (const start of name === 'start' ? [0, 1, 2, 3, 4] : [0, 3]) {
      const a = ask(town, v, { start, hops });
      out.push(`ask ${v} ${hops} ${start} ${a.looked.nodes} ${a.looked.edges} ${a.rows.map((p) => NAMES[p]).join(',') || 'nobody'}`);
    }
  }
  for (const [name, roads, cities, pairs] of [['before the new road', OLD_ROADS, 5, null], ['with the new road', ROADS, 5, null], ['eight cities', NET, 8, [[0, 7], [3, 0]]]]) {
    out.push(`map ${cities} ${roads.map((r) => r.join('-')).join(',')}  # ${name}`);
    const all = pairs || Array.from({ length: cities * cities }, (_, i) => [Math.floor(i / cities), i % cities]);
    for (let v = 0; v < 4; v++) for (const [from, to] of all) {
      const a = cheapest(roads, v, from, to);
      out.push(`way ${v} ${from} ${to} ${a.looked.nodes} ${a.looked.edges} ${a.way ? `${a.way.cost} ${a.way.nodes.join(',')}` : 'none'}`);
    }
  }
  return '# Made by: node tools/labs_check.mjs property-graph-db --write\n# What the graph on the page answered. tests/page.rs asks the real one.\n'
    + '# town: strangers, friendships. ask: version, hops, start, nodes and edges looked at, the rows. map: cities, roads with km.\n# way: version, from, to, nodes and edges looked at, then the cost and the cities\n\n' + out.join('\n') + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/property-graph-db/tests/page_cases.txt'), now = cases();
  if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/property-graph-db/tests/page_cases.txt is not what the page does now: run it with --write, then cargo test');
}
