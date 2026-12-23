/* The WebSocket gateway as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The rules of the gateway are in room.js, the four episodes in story.js, the traffic and what breaks it in live.js, the
   picture in scene.js. */
import { stage } from './scene.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Four friends change their plan all the time. How does a server push each new one to every phone, also to the one in a tunnel?',
  versions: [
    { name: 'one after the other', say: 'The gateway writes to one phone, waits, and then writes to the next.' },
    { name: 'a tube for each', say: 'Every phone has a queue of its own, and somebody who empties it.' },
    { name: 'are you there?', say: 'A ping every 30 seconds, and a hang up after 40 seconds of silence.' },
    { name: 'numbers and a shelf', say: 'Messages have numbers, and who comes back asks for what was missed.' },
  ],
  code: CODE, pieces: PIECES, stage, stories,
  picture: 'The gateway as a long house, and below it the phones of Ann, Bob, Cat and Dan. Messages fly up to the house, and copies go down to each phone. At the bottom of each phone stands where its owner will go.',

  live: createLive, cell,
  made: 'Clocks run 5 times faster here. The way of a message is a setting.',
  dials: [
    { id: 'talk', name: 'new plans a minute', from: 4, to: 30, start: 12, show: (v) => String(v) },
    { id: 'tube', name: 'Places in a tube', from: 3, to: 10, start: 7, versions: [1, 2, 3], pane: true, show: (v) => String(v), hint: 'The real tube holds 256. A small one fills up, and then messages drop out.' },
    { id: 'own', name: 'Your own plan', type: 'text', start: '', max: 10, pane: true, hint: 'Write a place. Ann says it at the next chance, and it goes to every phone.' },
  ],
  meters: ['same place', 'waiting', 'in the room'],
  harm: [
    { id: 'tunnel', name: 'A short tunnel', sub: 'The train of Cat goes into a tunnel.' },
    { id: 'two', name: 'Two tunnels', sub: 'A long one, a new line, and the next one.' },
    { id: 'battery', name: 'Empty battery', sub: 'The phone of Dan goes black.' },
    { id: 'line', name: 'Wi-Fi to mobile', sub: 'Cat dials again. The old line stays open.' },
  ],
  found: (r) => (r.broken === 1 ? 'One person fooled' : `${r.broken} people fooled`),
  harmHead: 'People fooled',
  harmHint: 'People who miss something, or believe something false, and do not know it. Try every version.',

  missions: [
    {
      name: 'The clock that nobody sets', version: 3, how: { deaf: true },
      story: 'Somebody took one line out of v3. Pings still go out and pongs come back. One test went red, and they skipped it as flaky.',
      cut: ['v3-serve', 'conn.HangUpAfter('], near: 2, solve: ['battery'],
      hint: 'Which phone never says anything again, and who would notice that?',
      lesson: 'A ping asks, but nobody looks at the clock. A silent line stays open for ever, and the room shows somebody who is gone. HangUpAfter ends a line after 40 s of silence.',
    },
    {
      name: 'The generous shelf', version: 3, how: { long: true },
      story: 'Somebody wants that nobody misses anything, and raises the shelf to 500. Only the test that counts the shelf goes red.',
      cut: ['v3-const', 'History = 100'], near: 2, put: 'History = 500', solve: ['two'],
      hint: 'Who has to wait while the gateway fills a tube that nobody empties?',
      lesson: 'Who comes back gets the old messages through the tube, while the room is locked. More old messages than places, and the gateway waits for that one phone, with everybody else.',
    },
  ],
  missionHarm: ['tunnel', 'two', 'battery', 'line'],
  lead: 'One line of v3 is different, and it looks harmless. Find out what has to happen before somebody is fooled.',
  next: { slug: 'pubsub', name: 'Publish and subscribe', say: 'A message reached everybody in the room. What if one of the readers is slow?' },
};
