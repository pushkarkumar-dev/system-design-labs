/* The rate limiter as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The doors are in limits.js, the picture in picture.js, the four episodes in story.js, the traffic in live.js. */
import { createStage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A bot guesses passwords. The door lets ten tries a minute in, so it has to remember the last minute.',
  versions: [
    { name: 'the wall', say: 'It counts, and at every full minute it forgets everything.' },
    { name: 'the glass', say: 'Time drips into a glass, and every try drinks some of it.' },
    { name: 'the long light', say: 'It always looks back at the last 60 seconds.' },
    { name: 'one belt for all', say: 'Many doors count together, in Redis.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A belt of time runs away from a door. Every try that gets in lands on it as a stone and travels into the past. A light shows how far back the door can see.',

  live: createLive, cell,
  made: 'A minute takes 12 seconds here. A door waits 50 ms for Redis.',
  dials: [
    { id: 'rate', name: 'tries a minute', from: 0, to: 60, start: 20, show: String },
    { id: 'silent', name: 'When Redis does not answer', type: 'choice', start: 'in', options: [['in', 'Everybody gets in'], ['out', 'Nobody gets in']], versions: [3], pane: true, hint: 'A shop window stays open then. A login would rather stay closed.' },
  ],
  meters: ['last 60 seconds', 'refused', 'the next place'],
  harm: [
    { id: 'wait', name: 'A patient bot', sub: 'It comes in the worst moment.' },
    { id: 'doors', name: 'Open four doors', sub: 'The bot tries all of them.' },
    { id: 'restart', name: 'Restart the door', sub: 'Its own memory is gone.' },
    { id: 'redis', name: 'Take Redis away', sub: 'Nobody answers any more.' },
  ],
  found: (r) => (r.broken === 1 ? 'One try too many' : `${r.broken} tries too many`),
  harmHead: 'Most in 60 seconds',
  harmHint: 'The rule says ten. Try every version, and fill the table.',

  missions: [
    {
      name: 'The glass without a rim', version: 1, how: { lid: false },
      story: 'Somebody took one line out of v1. A full glass is full, they said, so why say it again?',
      cut: ['v1-allow', 'b.level = min(b.level, t.full)'], near: 2, solve: [{ dial: ['rate', 0] }, 17, { press: 'bot' }, 3],
      hint: 'The glass fills while nobody drinks. Give this bot a long rest, and watch the water.',
      lesson: 'Nothing stops the glass from filling. A bot that stays away for eight hours has saved up 4,800 tries, and the door lets all of them in at once.',
    },
    {
      name: 'One word less', version: 2, how: { lock: false }, rate: 5,
      story: 'Somebody took one word out of v2, because the lock was held for so long. One try after the other still works.',
      cut: ['v2-allow', 'defer s.mu.Unlock()'], near: 2, put: 's.mu.Unlock()', solve: [{ press: 'bot' }, 15, { press: 'bot' }, 15, { press: 'bot' }, 15, { press: 'bot' }, 15, { press: 'bot' }, 3],
      hint: 'One try after the other is fine. What if many of them look at the lamps in the same moment?',
      lesson: 'The lock is open again before the door has looked. Two tries read nine in the same moment, and both get in. An older version of this lab had such a gap, and one of its tests failed now and then.',
    },
  ],
  missionHarm: ['wait', 'restart'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not: get more tries in than the door allows.',
  next: { slug: 'websocket-gateway', name: 'WebSocket Gateway', say: 'You can say no to a client. How do you tell it something it did not ask for?' },
};
