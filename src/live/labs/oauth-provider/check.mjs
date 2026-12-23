/* Does the page do what the real login server does? This writes down what the page's server answers: to requests of an app,
   to tries to swap a code, to tokens at the door of the photo API, and to every attack of "Break it" in every version.
   labs/oauth-provider/tests/page_test.go asks the real Go code the same things. After a change:
   node tools/labs_check.mjs oauth-provider --write */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { KNOWN, LINKS, createLive } from './live.js';
import { PHOTOS, QUIZ, createApp, createProvider, look } from './provider.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const NOW = 1798797600, VERSIONS = [0, 1, 2, 3];

/* what an app may ask for */
function asks() {
  const good = { client: 'print-app', redirect: KNOWN, resource: PHOTOS, scope: 'photos:read' };
  const list = [{}, ...[...LINKS, `${KNOWN}/`, 'http://print.example', 'https://PRINT.example', 'https://print.exampl', `${KNOWN}?next=1`, ''].map((redirect) => ({ redirect })),
    { client: 'nobody' }, { resource: 'https://mail.example' }, { scope: 'photos:read photos:delete' }, { scope: 'quiz:play' }, { scope: 'openid email photos:read' }, { resource: QUIZ, scope: 'quiz:play' }, { resource: '', scope: 'openid' },
    { client: 'quiz-app', redirect: 'https://quiz.example/back', resource: QUIZ, scope: 'quiz:play' }, { client: 'quiz-app', redirect: 'https://quiz.example/back' }, { hash: false }];
  return VERSIONS.flatMap((version) => list.map((change) => {
    const { hash = true, ...ask } = { ...good, ...change }, random = dice(1), app = createApp('print-app', { random }), made = app.start(ask.resource, ask.scope);
    const got = createProvider(version, { random }).authorize('alice', { ...made, ...ask, challenge: hash ? made.challenge : '' }, NOW);
    return { version, ...ask, hash, want: got.why || 'yes' };
  }));
}
/* one code, several tries to swap it */
const TRIES = { 'the app, twice': [['right', 0], ['right', 1]], 'no secret first': [['none', 1], ['right', 2]], 'the hash first': [['hash', 1], ['right', 2]], 'a made-up secret first': [['made up', 1], ['right', 2]], 'the last second': [['right', 599]], 'too late': [['right', 600]] };
function swaps() {
  return [1, 2, 3].flatMap((version) => Object.entries(TRIES).map(([name, tries]) => {
    const random = dice(2), server = createProvider(version, { random }), app = createApp('print-app', { random }), made = app.start(PHOTOS, 'photos:read'), { swap } = app.back(server.authorize('alice', made, NOW));
    const shown = { right: swap.verifier, none: '', hash: made.challenge, 'made up': 'x'.repeat(43) };
    return { version, name, tries: tries.map(([verifier, after]) => { const got = server.exchange({ ...swap, verifier: shown[verifier] }, NOW + after); return { verifier, after, want: got.token ? 'token' : got.why }; }) };
  }));
}
/* a token at the door of the photo API. The version that nobody may forget: v3 reads two more lines */
function doors() {
  const tokens = [['print-app', PHOTOS, 'photos:read'], ['quiz-app', QUIZ, 'quiz:play'], ['print-app', '', 'openid']];
  return VERSIONS.flatMap((version) => tokens.flatMap(([client, resource, scope]) => [['photos:read', 60], ['photos:delete', 60], ['photos:read', 3599], ['photos:read', 3600]].map(([need, after]) => {
    const random = dice(3), server = createProvider(version, { random }), app = createApp(client, { random }), answer = server.authorize('alice', app.start(resource, scope), NOW), token = answer.token || server.exchange(app.back(answer).swap, NOW).token;
    return { version, client, resource, scope, need, after, want: look(version, token, need, NOW + after).why || 'in' };
  })));
}
/* every attack of "Break it", with every button the visitor can choose in it */
function attack(version, harm, choice, how = {}, seed = 5) {
  const live = createLive({ version, how, random: dice(seed) }); let result = null;
  for (let i = 0; i < 60; i++) live.tick(1 / 30);
  live[harm]();
  for (let i = 0; i < 900 && !result; i++) {
    live.tick(1 / 30); for (const [what, r] of live.events()) if (what === 'result') result = r;
    const mode = live.mode; if (!result && mode?.choices && !mode.half) { const { acts } = live.tell({ guessing: false }); if (acts.length) acts[choice][1](); }
  }
  if (!result) throw new Error(`v${version} ${harm}: no result`);
  return result;
}
function events() {
  return VERSIONS.flatMap((version) => ['race', 'later', 'quiz', 'delete', 'link'].flatMap((harm) => {
    const choices = harm === 'link' ? [0, 1, 2] : harm === 'race' && version > 1 ? [0, 1, 2] : [0];
    return choices.map((choice) => { const r = attack(version, harm, choice); return { version, harm, choice, in: r.ok, minutes: r.minutes }; });
  }));
}
const cases = () => JSON.stringify({ made: 'node tools/labs_check.mjs oauth-provider --write', asks: asks(), swaps: swaps(), doors: doors(), events: events() }, null, 1).replace(/\{\n\s+([^{}\[\]]*?)\n\s+\}/g, (all, inside) => `{ ${inside.replace(/\n\s+/g, ' ')} }`) + '\n';

export default function check({ fail, write, root }) {
  const file = join(root, 'labs/oauth-provider/tests/page_cases.json'), now = cases();
  if (write) writeFileSync(file, now);
  else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/oauth-provider/tests/page_cases.json is not what the page does now: run it with --write, then go test ./tests/');
  /* each mission has to do damage with its line changed, and none without */
  for (const [version, harm, how] of [[3, 'link', { whole: false }], [2, 'race', { missing: true }]]) {
    if (!attack(version, harm, 0, how).broken) fail('cases', `the changed line in v${version} does no damage`);
    if (attack(version, harm, 0).broken) fail('cases', `v${version} without the change is broken too`);
  }
}
