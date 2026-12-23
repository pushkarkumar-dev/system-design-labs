/* The B+ tree as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The tree is in pages.js, its picture in book.js, the four episodes in story.js, the traffic and the disasters in live.js. */
import { createBook } from './book.js';
import { stories } from './story.js';
import { READ, SLOW, WRITE, cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A page that shows the way to the next page. That is how a database finds one row among a million.',
  versions: [
    { name: 'in memory', say: 'Pages that show the way, and a full page that cracks in two.' },
    { name: 'a file', say: 'Every page has its own place in a file.' },
    { name: 'a log first', say: 'All pages of one change go into a log before they go to their places.' },
    { name: 'free places', say: 'Pages with few records move together, and their places are used again.' },
  ],
  code: CODE, pieces: PIECES, stage: createBook, stories,
  picture: 'The book of a hotel as a tree: one page with signposts on top, the pages with the guests below it, and under them the file with one place for each page.',

  live: createLive, cell,
  made: `Reading a page takes ${READ} ms here and writing one ${WRITE} ms, shown ${SLOW} times slower.`,
  dials: [
    { id: 'rate', name: 'people a second', from: 10, to: 400, start: 70, log: true, show: (v) => String(v) },
    { id: 'lines', name: 'Lines on a page', from: 4, to: 8, start: 4, pane: true, show: (v) => String(v), hint: 'With more lines the tree gets lower, and a search reads fewer pages. But every change writes a whole page.' },
  ],
  meters: ['waiting', 'written per change', 'places in the file'],
  harm: [
    { id: 'kill', name: 'Stop the program', sub: 'Its memory is gone.' },
    { id: 'plug', name: 'Power cut in a crack', sub: 'After the first page of three.' },
    { id: 'tear', name: 'Power cut in mid-page', sub: 'Half of it is new, half is old.' },
    { id: 'floor', name: 'Close rooms 30 to 59', sub: 'Do their pages stay empty?' },
  ],
  found: (r) => (r.harm === 'floor' ? `${r.broken} forgotten guest${r.broken === 1 ? '' : 's'}` : `${r.broken} lost guest${r.broken === 1 ? '' : 's'}`),
  harmHead: 'What is lost',
  harmHint: 'Guests who have a card and are not in the book any more. In the last row, pages that stay empty.',

  missions: [
    {
      name: 'The fast one', version: 2, how: { sync: false }, rate: 70,
      story: 'Somebody took one line out of v2. A check-in is faster now, and the log is still there. What is wrong with it?',
      cut: ['v2-commit', 'self.file.sync()?;'], near: 2, solve: ['plug'],
      hint: 'Watch the file while the log is empty already. Which pages are still glass at that moment?',
      lesson: 'The log was emptied before the pages were on the disk. For a moment they were in no safe place at all. A log can only go when nobody needs it any more.',
    },
    {
      name: 'The short list', version: 2, how: { link: false }, rate: 70,
      story: 'Since yesterday one line is missing in the crack. Every guest is found at the desk, and still people were forgotten in their rooms.',
      cut: ['split', 'self.next = new;'], near: 2, solve: ['floor'],
      hint: 'The desk goes down from the first page. A list goes another way. Follow the thread at the feet of the pages.',
      lesson: 'The old page still says that the page after the new one comes next. A search from the top finds everybody, but a list walks past the new page. A test has to try both ways.',
    },
  ],
  missionHarm: ['kill', 'plug', 'tear', 'floor'],
  lead: 'One line is missing in the code, and it looks fine. Show that it is not: make the hotel lose or forget a guest.',
  next: { slug: 'mini-sql-db', name: 'Mini SQL Database', say: 'A tree finds one key. Who turns a whole question into such steps?' },
};
