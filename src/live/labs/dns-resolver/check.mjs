/* Does the resolver on the page do what the Go code does? Here the page's own resolver plays a few events in each
   version and writes down what came out. labs/dns-resolver/pkg/dns/page_test.go plays the same events against the real
   code. node tools/labs_check.mjs dns-resolver --write makes the list again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createResolver, createWorld, NEW } from './names.js';

const SERVERS = { '198.51.100.1': '.', '203.0.113.53': 'bank.test.' };
const CODES = { ok: 0, fail: 2, nx: 3 };
const WWW = 'www.example.com.', MAIL = 'mail.example.com.', TYPO = 'wwww.example.com.', SHOP = 'www.shop.test.', BANK = 'www.bank.test.';
const EVENTS = [
  [['ask', WWW], ['ask', WWW], ['ask', MAIL], ['ask', TYPO], ['ask', TYPO], ['wait', 61], ['ask', TYPO], ['ask', WWW]],
  [['ask', SHOP], ['ask', 'example.com.'], ['ask', 'a.shop.test.'], ['ask', 'www.nowhere.'], ['ask', BANK], ['wait', 61], ['ask', BANK], ['ask', 'x.org.']],
  [['ask', WWW], ['wait', 30], ['move', WWW], ['ask', WWW], ['wait', 269], ['ask', WWW], ['wait', 2], ['ask', WWW]],
  [['ask', WWW], ['down', '198.51.100.1'], ['ask', WWW], ['ask', MAIL], ['ask', BANK], ['wait', 86400], ['ask', WWW]],
  [['liar', BANK], ['liar', WWW], ['ask', BANK]],
];
function play(version, events) {
  const world = createWorld(), r = createResolver(version, world, { random: () => .5 }), lines = [`case v${version}`]; let t = 0;
  for (const [what, which] of events) {
    if (what === 'wait') { t += which; lines.push(`wait ${which}`); } else if (what === 'move') { world.move(which, NEW); lines.push(`move ${which} ${NEW}`); } else if (what === 'down') { world.down.add(SERVERS[which]); lines.push(`down ${which}`); }
    else {
      const a = r.ask(which, t, { lie: what === 'liar' }), ips = a.trace.filter((e) => e.t === 'lost').length;
      lines.push(`${what} ${which} code=${CODES[a.code]} sent=${a.sent} left=${a.seconds} address=${a.address ?? 'none'}`);
      t += 2 * ips;   /* the Go code waits 2 seconds for a server that does not answer */
    }
  }
  return lines.join('\n');
}
function cases() {
  return `# Made by: node tools/labs_check.mjs dns-resolver --write
# What happens, and for a question: the code of the reply, how many name servers were asked, for how many seconds the
# address may be used, and the first address. page_test.go asks the real resolver the same.

` + [0, 1, 2].flatMap((v) => EVENTS.map((e) => play(v, e))).join('\n\n') + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/dns-resolver/pkg/dns/testdata/page_cases.txt'), now = cases(); if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'testdata/page_cases.txt is not what the page does now: run it with --write, then go test');
}
