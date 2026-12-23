/* The small TCP as a lab page: what the frame needs to know. The protocol is in tcp.js, what it looks like in
   picture.js, the four episodes in story.js, the traffic and the disasters in live.js. */
import { stage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive, found } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'The network loses, doubles and mixes up packets. TCP puts a number on every byte, and the file arrives whole.',
  versions: [
    { name: 'only packets', say: 'Bytes are cut into packets and sent. That is all.' },
    { name: 'numbers', say: 'Three segments to say hello, then every byte has a number.' },
    { name: 'sent again', say: 'What is not confirmed comes again. Early ones wait.' },
    { name: 'fast and careful', say: 'Three equal answers bring it back. A window grows and shrinks.' },
  ],
  code: CODE, pieces: PIECES, stage, stories,
  picture: 'On top the blocks that Ana sends, with a frame around those that may be on the way. In the middle a tube between two computers, packets to the right and answers to the left. Below, what Ben has read, and early words waiting behind a hole.',

  live: createLive, cell, found,
  made: 'Settings: one way takes 100 ms, the timer waits 500 ms. Shown 16 times slower.',
  dials: [{ id: 'loss', name: 'packets lost, percent', from: 0, to: 20, start: 0, show: String }],
  meters: ['words Ben read', 'wrong words', 'sent again'],
  harm: [
    { id: 'block', name: 'Lose a block', sub: 'One packet in the tube is gone.' },
    { id: 'double', name: 'Copy a block', sub: 'The network delivers it twice.' },
    { id: 'late', name: 'Send one the long way', sub: 'It arrives after the ones behind it.' },
    { id: 'narrow', name: 'Narrow the tube', sub: 'Only three packets fit inside.' },
    { id: 'again', name: 'Close, connect again', sub: 'An old copy is still on its way.' },
  ],
  harmHead: 'What Ben gets',
  harmHint: 'Try every version, and fill the table. A time is how long Ben had to wait.',

  missions: [
    {
      name: 'The newest number', version: 2, how: { newest: true },
      story: 'One line of v2 was changed. The log still says that the lost block is sent again, and that looks right.',
      cut: ['v2-resend', 's->seq = c->una;'], near: 4, put: 's->seq = c->nxt;', solve: ['block'],
      hint: 'Lose a block. Then look at the number that the second try carries.',
      lesson: 'The number belongs to the bytes, not to the moment. Ben still needs the old number, so the hole stays for ever. An earlier version of this lab had this bug, and the test that loses a block turns red on it.',
    },
    {
      name: 'No waiting at the end', version: 2, how: { nowait: true },
      story: 'Waiting after the end costs time, and nothing seems to happen in it. So somebody closed at once.',
      cut: ['v2-wait', 'c->state = TCPL_TIME_WAIT;'], near: 3, put: 'c->state = TCPL_CLOSED;', solve: ['again'],
      hint: 'Make a second connection while a copy of an old packet is still out.',
      lesson: 'A late copy does not know that its connection has ended. If the next one uses the same numbers, it is taken as new data. Waiting longer than a packet can live keeps them apart.',
    },
  ],
  missionHarm: ['block', 'double', 'again'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not: leave a hole that never closes, or put an old word into a new message.',
  next: { slug: 'dns-resolver', name: 'DNS Resolver', say: 'You can talk to an address. Where does the address come from?' },
};
