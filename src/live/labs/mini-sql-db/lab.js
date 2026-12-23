/* The mini SQL database as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The database in small is in db.js, its picture in field.js, the four episodes in story.js, the traffic and the harms
   in live.js. */
import { createField, many } from './field.js';
import { stories } from './story.js';
import { FAST, FIRST, ROW, cell, createLive, found } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A question in SQL may need 5 rows or all 1,000. How its steps ask each other decides how much is read.',
  versions: [
    { name: 'all at once', say: 'Every step takes a whole list of rows and makes a new one.' },
    { name: 'one row at a time', say: 'The top step asks for one row, and the ask runs down.' },
    { name: 'an index', say: 'A sorted list says where a number is.' },
    { name: 'transactions', say: 'Notes say how to take every change back.' },
  ],
  code: CODE, pieces: PIECES, stage: createField, stories,
  picture: 'A table as a field of 1,000 small squares, one for each row, coloured by city. A square lights up when its row is read. Above it are the steps of a query as four gates: Scan, Filter, Sort and Limit.',

  live: createLive, cell,
  made: `A row takes ${ROW} ms here. After ${FIRST} rows each one takes ${FAST} ms.`,
  dials: [
    { id: 'limit', name: 'rows wanted', from: 1, to: 100, start: 5, log: true, show: (v) => many(v) },
    { id: 'ask', name: 'Your question', type: 'choice', start: 'rome', options: [['rome', 'By city'], ['sorted', 'Cheapest first'], ['id', 'By number']], pane: true, hint: 'Each choice is one SELECT. Watch how far the squares light up.' },
    { id: 'where', name: 'Your own WHERE', type: 'text', start: 'price < 9', max: 40, pane: true, hint: 'Type here and it runs. Try price < 9 AND city = \'Oslo\'. The columns are id, city, price.' },
    { id: 'index', name: 'The index on id', type: 'choice', start: 'on', options: [['on', 'On'], ['off', 'Off']], pane: true, versions: [2, 3], hint: 'Without it, a question for one number reads the whole table again.' },
  ],
  meters: ['rows read', 'rows given', 'read for nothing'],
  harm: [
    { id: 'five', name: 'Ask for 5 from Rome', sub: 'One lamp in ten is from Rome.' },
    { id: 'paris', name: 'Ask for Paris', sub: 'No lamp comes from there.' },
    { id: 'sorted', name: 'Ask for the cheapest', sub: 'The same 5, sorted by price.' },
    { id: 'fail', name: 'Fail the payment', sub: 'After the order is in.' },
    { id: 'kill', name: 'Stop the shop halfway', sub: 'After the order, before paying.' },
  ],
  found,
  harmHead: 'Wasted or half done',
  harmHint: 'Rows read and then thrown away, and in the last two lines orders left without a payment.',

  missions: [
    {
      name: 'The early one', version: 1, how: { early: true },
      story: 'Somebody moved a Limit down to the Scan, to save work. Now Mia sometimes sees too few lamps. Make it happen.',
      cut: ['v1-chain', 'let mut top = count(scan'], near: 2, put: 'let mut top = limit(count(scan, bottom(read)), query);', harm: ['five', 'paris', 'sorted'], solve: ['five'],
      hint: 'Which rows does the Filter still get to see, after a Limit has stopped the Scan?',
      lesson: 'Limit counted rows that the Filter had not checked yet. A limit belongs on top, where a row is sure to be part of the answer. The test that compares all versions catches it.',
    },
    {
      name: 'The ghost', version: 3, how: { forget: false },
      story: 'Somebody took one line out of ROLLBACK. Right after it the tables look clean. Make one order show up twice.',
      cut: ['v3-cut', 'index.forget_newest(&row);'], near: 2, harm: ['fail', 'kill', 'five', 'sorted'], solve: ['fail'],
      hint: 'Let a payment fail. Then look closely at the index on the left.',
      lesson: 'The row was taken back, but its index entry stayed. The next order got the same number and the same place, so one row was found twice. Undo has to undo the index too.',
    },
  ],
  missionHarm: ['five', 'paris', 'sorted', 'fail', 'kill'],
  lead: 'One line is wrong in the code, and it looks fine. Show that it is not: make the shop give a wrong answer.',
  next: { slug: 'columnar-storage', name: 'Columnar Storage (Parquet-lite)', say: 'This database reads whole rows. What if you only need one column?' },
};
