/* The login server, an app and the photo API, small enough for a page. The rules are those of labs/oauth-provider/pkg/oauth.
   The hashes are real SHA-256. The seal under a token is the subject of the JWT lab: here a token is what it says, and only
   the login server makes one. check.mjs writes down what happens here, and the Go code has to answer the same. */
import { b64, sha256 } from '../jwt-library/token.js';

export const LOGIN = 'https://login.example', PHOTOS = 'https://photos.example', QUIZ = 'https://quiz.example', CODE_LIFE = 600;
export const APPS = {
  'print-app': { back: ['https://print.example'], may: ['openid', 'email', 'profile', 'photos:read'] },
  'quiz-app': { back: ['https://quiz.example/back'], may: ['openid', 'quiz:play'] },
};
const APIS = { [PHOTOS]: ['photos:read', 'photos:delete'], [QUIZ]: ['quiz:play'] }, ABOUT = ['openid', 'email', 'profile'], words = (s) => s.split(' ').filter(Boolean);
export const hash = (secret) => b64(sha256(secret));
/* 32 bytes that nobody can guess, as 43 signs */
export const maker = (random) => () => b64(Uint8Array.from({ length: 32 }, () => Math.floor(random() * 256)));

/* how: which line a mission took out. whole: false compares only the beginning of the return address, missing: true lets a login without a verifier through */
export function createProvider(version, { random = Math.random, life = 3600, how = {} } = {}) {
  const secret = maker(random), codes = new Map(), cancelled = new Set(), p = { version, life, codes, cancelled };
  const returnsTo = (known, address) => known.some((k) => (how.whole === false ? address.startsWith(k) : address === k));
  function wrong(ask) {
    const app = APPS[ask.client]; if (!app) return 'client'; if (!returnsTo(app.back, ask.redirect)) return 'redirect'; const scopes = APIS[ask.resource]; if (!scopes && ask.resource) return 'resource';
    for (const s of words(ask.scope)) if (![...ABOUT, ...(scopes || [])].includes(s) || !app.may.includes(s)) return 'scope'; return '';
  }
  const token = (id, user, ask, now) => ({ jti: id, iss: LOGIN, aud: ask.resource || LOGIN, sub: user, client_id: ask.client, scope: ask.scope, iat: now, exp: now + p.life });
  /* the user has said yes. Out comes what the browser carries back: a token in v0, a code in the others */
  p.authorize = (user, ask, now) => {
    if (version >= 2 && (!ask.challenge || ask.method !== 'S256')) return { why: 'challenge' }; const why = wrong(ask); if (why) return { why };
    if (version === 0) return { token: token(secret(), user, ask, now), state: ask.state }; const code = secret(); codes.set(code, { user, ask, end: now + CODE_LIFE, id: secret(), used: false }); return { code, state: ask.state };
  };
  p.exchange = (swap, now) => {
    const g = codes.get(swap.code); if (version >= 2 && !(how.missing && !swap.verifier) && hash(swap.verifier) !== (g?.ask.challenge ?? '')) return { why: 'verifier' };
    if (!g || now >= g.end || swap.client !== g.ask.client || swap.redirect !== g.ask.redirect) return { why: 'code' }; if (g.used) { cancelled.add(g.id); return { why: 'used' }; } g.used = true; return { token: token(g.id, g.user, g.ask, now) };
  };
  return p;
}
/* an app makes up new secrets for every login, and keeps them to itself */
export function createApp(client, { random = Math.random, redirect = APPS[client].back[0] } = {}) {
  const secret = maker(random), a = { client, redirect, state: '', verifier: '' };
  a.start = (resource, scope) => { a.state = secret(); a.verifier = secret(); return { client, redirect, resource, scope, state: a.state, challenge: hash(a.verifier), method: 'S256' }; };
  a.back = (answer) => { if (!a.state || answer.state !== a.state) return { why: 'state' }; a.state = ''; return { swap: { code: answer.code, client, redirect, verifier: a.verifier } }; };
  return a;
}
/* what the photo API looks at, in the order of the code. trail: every question with its answer */
export function look(version, token, need, now, name = PHOTOS) {
  const trail = [['seal', true]], ask = (id, ok) => { trail.push([id, ok]); return ok; };
  if (!ask('time', now < token.exp)) return { ok: false, why: 'expired', trail }; if (version < 3) return { ok: true, trail };
  if (!ask('for', token.aud === name)) return { ok: false, why: 'audience', trail }; if (!ask('may', words(token.scope).includes(need))) return { ok: false, why: 'not allowed', trail }; return { ok: true, trail };
}
