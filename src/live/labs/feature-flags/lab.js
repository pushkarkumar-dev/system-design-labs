/* The feature flags as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The flags are in flags.js, the picture in picture.js, the three episodes in story.js, the traffic in live.js. */
import { stage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A new checkout is in every app already. Who sees it, and how fast can you take it away again?',
  versions: [
    { name: 'one switch', say: 'On or off, for everybody. Each app asks the server every 30 seconds.' },
    { name: 'a seat for each', say: 'Everybody gets a seat from 0 to 99, and a percentage says how far the light reaches.' },
    { name: 'an open line', say: 'The server tells all apps at once. Each of them keeps a line open for that.' },
  ],
  code: CODE, pieces: PIECES, stage, stories,
  picture: 'Ana stands at a lever. Three apps throw light on an audience of 500 small people. Whoever stands in the light has the new checkout, and whoever turns red got an error.',

  live: createLive, cell,
  made: 'Time runs ten times faster here. Everybody buys once a minute, and that is a setting.',
  dials: [
    { id: 'percent', name: 'percent get it', from: 0, to: 100, start: 10, versions: [1, 2], show: (v) => String(v) },
    { id: 'guest', name: 'Your name', type: 'text', start: '', max: 14, pane: true, hint: 'You get a seat in the audience of the phone app. Then ask for the seats of another flag.' },
    { id: 'every', name: 'Seconds between questions', from: 5, to: 120, start: 30, pane: true, versions: [0, 1], show: (v) => String(v), hint: 'Asking more often makes the lever faster. Look at how many calls the server gets for that.' },
  ],
  meters: ['orders', 'failed orders', 'server calls'],
  harm: [
    { id: 'broken', name: 'The checkout breaks', sub: 'Everybody in the light gets an error.' },
    { id: 'dead', name: 'And a line is dead', sub: 'A router forgets the phone app.' },
    { id: 'two', name: 'Two new things', sub: 'Whoever has both gets an error.' },
    { id: 'server', name: 'No flag server', sub: 'It is down for half a minute.' },
  ],
  found: (r) => r.words,
  harmHead: 'Orders that fail',
  harmHint: 'Counted from your hand on the lever, or in the first minute with two new things. Everybody buys once a minute.',

  missions: [
    {
      name: 'The shorter hash', version: 1, how: { named: false },
      story: 'Somebody shortened this line. The seats are still spread evenly, and nobody ever loses a feature. Several tests fail. Can you show why they are right?',
      cut: ['seat', 'sum := sha256'], near: 2, put: 'sum := sha256.Sum256([]byte(user))', solve: ['two'],
      hint: 'One flag alone looks perfect. What happens to the people in front when there is a second one?',
      lesson: 'Without the name of the flag, everybody has one seat for all flags. The same people are the first for every new thing, and get every mistake.',
    },
    {
      name: 'More patience', version: 2, how: { patience: 86400 },
      story: 'Somebody found that quiet lines were cut too often. Now an app waits a day before it gives up. One test fails, and it looked slow.',
      cut: ['hear', 'quiet.Reset'], near: 2, put: 'quiet.Reset(24 * time.Hour)', solve: ['dead'],
      hint: 'As long as every line works, nobody sees a difference. So take one away, without telling anybody.',
      lesson: 'A dead line looks like a line without news. The only sign is that even the ping stops, and somebody has to count the silence. Without that, one app keeps the flags of yesterday.',
    },
  ],
  missionHarm: ['two', 'dead', 'server'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not.',
  next: { slug: 'cicd-engine', name: 'CI/CD Engine', say: 'And when a new version is needed: who builds it, and only the part that changed?' },
};
