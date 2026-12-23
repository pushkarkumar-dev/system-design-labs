/* The token library as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The tokens are made and checked in token.js, the picture is in scene.js and seal.js, the four episodes in story.js, the
   traffic and the thief in live.js. */
import { createStage } from './scene.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A shop has to know who clicks, without asking the login server each time. So people carry a sealed letter.',
  versions: [
    { name: 'one secret', say: 'The login server seals with a secret, and the shop checks with the same one.' },
    { name: 'two keys', say: 'One key seals, another one checks. How to check stands in the letter.' },
    { name: 'the shop decides', say: 'The shop takes one kind of seal, and only letters that are for the shop.' },
    { name: 'keys with names', say: 'A list of keys. A new one can come while people are logged in.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A letter with a wax seal in the middle, the login server on the left, the shop on the right. The pattern in the wax is worked out from the real bytes of the signature.',

  live: createLive, cell,
  made: 'One second here is one minute there. The login server manages 8 letters a minute.',
  dials: [
    { id: 'life', name: 'a letter ends after', from: 1, to: 60, start: 15, log: true, show: (v) => `${v} min` },
    { id: 'me', name: 'A letter for you', type: 'text', start: '', pane: true, hint: 'Type a name, one letter after the other, and watch the seal. It is made with the real key each time.' },
  ],
  meters: ['logged in', 'logins a minute', 'asked for the list'],
  harm: [
    { id: 'forge', name: 'Forge an admin letter', sub: 'The thief does whatever works best.' },
    { id: 'other', name: "Use the printer's letter", sub: 'A real seal, but not for the shop.' },
    { id: 'copy', name: 'Copy a real letter', sub: 'For how long does it work?' },
    { id: 'key', name: 'Change the key', sub: 'How many people are thrown out?' },
    { id: 'names', name: 'Send 1,000 false names', sub: 'How often is the login server asked?' },
  ],
  found: (r) => (r.harm === 'names' ? r.questions === 1 ? '1 question' : `${r.questions.toLocaleString('en-US')} questions` : r.harm === 'key' ? `${r.out} people thrown out` : 'The thief is in'),
  harmHead: 'What came out',
  harmHint: 'Does the thief get in, for how long, and who pays for it? Try every version, and fill the table.',

  missions: [
    {
      name: 'The real seal', version: 2, how: { audience: false },
      story: 'Somebody took one check out of v2. Every seal is still checked, and no forged letter gets in.',
      cut: ['v2-check', 'if !t.claims.isFor(v.audience) {'], near: 3, solve: ['other'],
      hint: 'You do not have to forge anything. Which real letter should not open this door?',
      lesson: 'A real seal only says who wrote the letter. The login server writes letters for many services, so each of them has to read whether a letter is for it.',
    },
    {
      name: 'The impatient shop', version: 3, how: { wait: false },
      story: 'Somebody took a wait out of v3. New keys arrive faster now, and nobody can see a mistake.',
      cut: ['v3-ask', 'if now.Sub(v.asked) < v.MinWait {'], near: 3, solve: ['names'],
      hint: 'When does the shop ask for the list? Who decides which name stands in a letter?',
      lesson: 'Everybody can write a name into a letter, also a thief without any key. Each new name was a question to the login server, and in the end nobody could log in.',
    },
  ],
  missionHarm: ['forge', 'other', 'copy', 'names'],
  lead: 'One line is missing in the code, and it looks fine. Show that it is not: get in, or keep the others out.',
  next: { slug: 'oauth-provider', name: 'OAuth Provider', say: 'You can trust a token. How does an app get one without seeing your password?' },
};
