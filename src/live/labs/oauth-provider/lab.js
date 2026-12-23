/* The login server as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The login server, the apps and the photo API are in provider.js, the picture is in scene.js and cards.js, the four episodes
   in story.js, the logins and the thief in live.js. */
import { createStage } from './scene.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Alice lets an app print her photos, and never gives it her password. The answer crosses a street where a thief looks on.',
  versions: [
    { name: 'the open street', say: 'The token itself travels in the address of the browser.' },
    { name: 'only a code', say: 'A code travels on the street. The app swaps it for the token in a closed line.' },
    { name: 'a secret behind it', say: 'The app shows a hash first and the secret later. A copied code is worth nothing.' },
    { name: 'the door reads', say: 'The photo API reads for whom a token is, and what it allows.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: "Alice's browser as an open street between a print app and the login server, and a closed pipe below it. A thief watches the street. The codes, secrets and hashes are real.",

  live: createLive, cell,
  made: 'One second here is one minute there. Every token and every hash is worked out.',
  dials: [
    { id: 'life', name: 'a token ends after', from: 5, to: 240, start: 60, log: true, show: (v) => `${v} min` },
    { id: 'back', name: 'Where should the answer go?', type: 'text', start: '', pane: true, hint: 'Type a return address, and the login server compares it with the one it knows. Try to come close.' },
  ],
  meters: ['photos printed', 'in the pocket', 'albums in reach'],
  harm: [
    { id: 'race', name: 'Copy it and be faster', sub: 'The thief grabs what passes on the street.' },
    { id: 'later', name: 'Use the old address', sub: 'It still stands in the history of the browser.' },
    { id: 'quiz', name: "Use the quiz's token", sub: 'A real token, but not for the photos.' },
    { id: 'delete', name: 'Delete a photo', sub: 'With a token that may only read.' },
    { id: 'link', name: 'Send a wrong link', sub: 'The answer should go to the thief.' },
  ],
  found: (r) => (r.harm === 'delete' ? 'A photo is gone' : 'The album is open'),
  harmHead: 'What the thief gets',
  harmHint: 'Does the thief get into an album, and for how long? Try every version, and fill the table.',

  missions: [
    {
      name: 'The good beginning', version: 3, how: { whole: false },
      story: 'Somebody changed how v3 compares the return address. Every normal login works as before.',
      cut: ['address', 'if address == known {'], near: 2, solve: ['link'],
      hint: 'The login server is content when the beginning is right. What could stand behind it?',
      lesson: 'The code goes where the address says. A thief can own a name that begins like the real one, so only the whole address counts, letter by letter.',
    },
    {
      name: 'The polite server', version: 2, how: { missing: true },
      story: 'Somebody made v2 friendlier to old apps. A wrong secret is still refused, each time.',
      cut: ['v2-swap', 'if !same(hash(swap.Verifier), challenge) {'], near: 2, solve: ['race'],
      hint: 'A wrong secret is refused. What does the server do when there is no secret at all?',
      lesson: 'A check that is skipped when something is missing is no check. The thief decides what to send, and also what to leave out.',
    },
  ],
  missionHarm: ['race', 'later', 'link'],
  lead: 'One line in the code is wrong, and all normal logins still work. Get into an album that is not yours.',
  next: { slug: 'mcp-server', name: 'MCP Server', say: 'An app may act for you now. What if that app is a language model?' },
};
