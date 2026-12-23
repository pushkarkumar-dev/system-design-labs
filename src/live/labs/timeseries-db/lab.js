/* The time series database as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The codes are in pack.js, the picture in stage.js, the four episodes in story.js, the traffic in live.js. */
import { createStage } from './stage.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A server reports a number every 10 seconds, for years. A time series database writes down only what changed.',
  versions: [
    { name: 'every point', say: 'Each point is 16 bytes, the time and the value in full.' },
    { name: 'the step', say: 'Only how much the time between two points has changed is written.' },
    { name: 'the change', say: 'The new value is laid on the old one, and only the bits that differ are written.' },
    { name: 'summaries', say: 'Every minute and hour keep 4 numbers, so that old points can go.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'On top the curve of a server, under it one lamp for every bit that is written, and below them a wall of bits: the disk. In v3 a chart with bars and three boxes of stored data.',

  live: createLive, cell,
  made: 'A point every 10 seconds here, shown 25 times faster. The signals are made up.',
  dials: [
    { id: 'signal', name: 'What the server reports', type: 'choice', start: 'same', options: [['same', 'Always 0.45'], ['whole', 'Whole numbers'], ['cents', 'Two decimals'], ['sine', 'A sine wave']], pane: true, hint: 'Each signal packs differently. Watch how many bits a value takes.' },
  ],
  meters: ['points', 'on the disk', 'bytes a point'],
  harm: [
    { id: 'skip', name: 'Lose one point', sub: 'The next comes after 20 seconds.' },
    { id: 'late', name: 'Be 64 ms late', sub: 'The clock of the sensor jitters.' },
    { id: 'jump', name: 'Jump below zero', sub: 'A value far from the last one.' },
    { id: 'day', name: 'Sleep for a day', sub: 'The sensor is silent for 24 hours.' },
  ],
  found: (r) => (r.version === 3 ? `${r.broken} wrong ${r.broken === 1 ? 'bar' : 'bars'}` : `${r.broken} ${r.broken === 1 ? 'point' : 'points'} read back wrong`),
  harmHead: 'Bits for the point',
  harmHint: 'How many bits the point after the accident takes. Can you find the most expensive one?',

  missions: [
    {
      name: 'Twelve bits are enough', version: 1, how: { short: true },
      story: 'Somebody saw that only the first times are huge numbers. So the long code is for them, and 12 bits do for all the rest.',
      cut: ['v1-change', '-2047..=2048 => {'], put: '_ if change.abs() < 1_000_000_000 => {', near: 2, solve: ['skip'],
      hint: 'When every point is on time, nothing is wrong. What happens to the step when one is not there?',
      lesson: 'A missed point changes the step by 10,000, and 12 bits hold 2,048. The number is cut, and every later time is wrong with no error. Five tests of the lab go red.',
    },
    {
      name: 'The wrong average', version: 3, how: { count: true },
      story: 'Somebody made one line of v3 simpler: a bar counts one for every summary that goes into it. The minute bars are all correct.',
      cut: ['v3-add', 'self.count += other.count;'], put: 'self.count += 1;', near: 2, solve: ['day'],
      hint: 'A bar of one minute is made from one summary. Which bars are made from more than one?',
      lesson: 'A bar of 10 minutes is made of 10 summaries of 6 points each. Counted as summaries, the average comes out far too high. An average has to be weighted by its points.',
    },
  ],
  missionHarm: ['skip', 'jump', 'day'],
  lead: 'One line is different in the code, and the curve looks fine. Show that it is wrong: make the database answer wrongly.',
  next: { slug: 'document-db', name: 'Document Database', say: 'Every point had the same shape. What if every record looks different?' },
};
