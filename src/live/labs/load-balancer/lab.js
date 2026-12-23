/* The load balancer as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The system is in balance.js, the picture in picture.js, the four episodes in story.js, the traffic in live.js. */
import { createStage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'One address, three servers. Somebody picks one for every request, and has to know when to stop helping.',
  versions: [
    { name: 'one after the other', say: 'A, B, C, and A again.' },
    { name: 'the shortest pile', say: 'The server with the fewest open requests.' },
    { name: 'a second try', say: 'A request that fails is sent somewhere else.' },
    { name: 'a fuse and a jar', say: 'A server that only fails gets nothing, and second tries cost coins.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'Three glass tubes, one for each server. The requests inside a server lie on top of each other in its tube. A pointer swings to the tube that gets the next one.',

  live: createLive, cell,
  made: 'A server needs 100 ms here and works on four at once, shown 2.5 times slower.',
  dials: [
    { id: 'rate', name: 'visitors a second', from: 10, to: 110, start: 70, show: String },
    { id: 'fails', name: 'Failures that blow the fuse', from: 1, to: 10, start: 5, pane: true, versions: [3], show: String, hint: 'With one, a single bad answer takes a server out.' },
    { id: 'coins', name: 'Coins that fit in the jar', from: 0, to: 30, start: 10, pane: true, versions: [3], show: String, hint: 'A second try costs one coin.' },
  ],
  meters: ['answered', 'in the tubes', 'second tries'],
  harm: [
    { id: 'slow', name: 'One gets slow', sub: 'B needs five times as long.' },
    { id: 'die', name: 'One dies', sub: 'B refuses every connection.' },
    { id: 'storm', name: 'All are slow', sub: 'For two seconds, then fine again.' },
    { id: 'errors', name: 'A busy bad hour', sub: 'More visitors, and every 2nd answer an error.' },
  ],
  found: (r) => (r.budget ? (r.broken === 1 ? 'One second try too many' : `${r.broken} second tries too many`) : `${r.broken} of 100 visitors got nothing`),
  harmHead: 'No answer, of 100',
  harmHint: 'For trouble that passes, the count is taken after it is over. Try every version, and fill the table.',

  missions: [
    {
      name: 'Any server will do', version: 2, how: { same: true },
      story: 'Somebody has made the second try of v2 shorter. Why leave a server out? The pointer picks the lowest pile anyway.',
      cut: ['v2-again', 'others := without(b.inTurn(), failed)'], near: 2, put: 'others := b.inTurn()', solve: ['die'], harm: ['die', 'slow'],
      hint: 'Which server has the lowest pile right after it has refused a request?',
      lesson: 'The dead server still has nothing open, so the second try goes straight back to it. Two tests of the lab fail then, one for second tries and one that compares this page with the code.',
    },
    {
      name: 'The jar without a lid', version: 3, how: { lid: false },
      story: 'Somebody took one word out of v3. Coins that are saved are saved, they said. Why throw any away?',
      cut: ['v3-pick', 'b.coins = min(b.coins+CoinsPerRequest, MaxCoins)'], near: 2, put: 'b.coins += CoinsPerRequest', solve: ['errors'], harm: ['errors', 'die', 'storm'],
      hint: 'Think of a long quiet night before the bad hour. Which trouble does the fuse not notice?',
      lesson: 'After a quiet night the jar holds thousands of coins, and the budget says yes to everything. The fuse does not help when errors never come five in a row. Three tests of the lab fail then.',
    },
  ],
  missionHarm: ['die', 'slow', 'errors'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not.',
  next: { slug: 'http-server', name: 'HTTP Server', say: 'The request arrives in pieces. What does a server do with half a request?' },
};
