/* The HTTP server as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The server is in stream.js, the four episodes in story.js, the traffic and what breaks it in live.js, the picture in scene.js. */
import { createStage } from './scene.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A connection is a stream of letters. Nobody says where one request ends, so the server has to count.',
  versions: [
    { name: 'one request, hang up', say: 'Every request gets a new connection.' },
    { name: 'keep the pipe', say: 'Content-Length says where a body ends. One request at a time.' },
    { name: 'send them at once', say: 'Many requests are worked on together. Answers leave in order.' },
    { name: 'a clock and limits', say: 'Slow senders are sent away, and odd lengths are refused.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A pipe full of letters that runs into the reading head of a server. Below it the server collects the lines and counts the body. On the right the answers wait in order.',

  live: createLive, cell,
  made: 'A small picture takes 0.7 s here and a big one 6 s. v3 waits 5 s for headers.',
  dials: [
    { id: 'speed', name: 'letters read a second', from: 4, to: 200, start: 55, log: true, show: (v) => String(v) },
    { id: 'word', name: 'What Ana puts on the list', type: 'text', start: '', max: 10, pane: true, hint: 'Write a word, then make its length one too small. Watch which letter stays behind.' },
  ],
  meters: ['places taken', 'answer takes', 'hurt so far'],
  harm: [
    { id: 'short', name: 'One letter short', sub: 'The header says one less than it sends.' },
    { id: 'drip', name: 'Send letter by letter', sub: 'Four strangers, one letter every 4 s.' },
    { id: 'half', name: 'Half, then silence', sub: 'Half a request, and nothing after it.' },
    { id: 'two', name: 'Say two lengths', sub: 'One upload with two Content-Lengths.' },
    { id: 'slow', name: 'A slow picture', sub: 'Ana asks for one that takes 6 s.' },
  ],
  found: (r) => (r.broken === 1 ? 'One person is hurt' : `${r.broken} people are hurt`),
  harmHead: 'People who are hurt',
  harmHint: 'Count who gets a wrong answer, or waits for somebody else. Try every version, and fill the table.',

  missions: [
    {
      name: 'The patient clock', version: 3, how: { perRead: true },
      story: 'Somebody changed one line of v3, so that nobody who is still sending gets cut off. It sounds kind.',
      cut: ['v3-clock', 'r.conn.SetReadDeadline(r.end)'], near: 2, put: 'r.conn.SetReadDeadline(time.Now().Add(r.wait))', solve: ['drip'],
      hint: 'Which sender is still sending, and never finishes? Look for the one who is slow on purpose.',
      lesson: 'A new clock for every read never runs out while one letter comes every 4 seconds. The end has to be set once, for the whole head. A test with a header every second turns red.',
    },
    {
      name: 'The last length wins', version: 3, how: { lastWins: true },
      story: 'Somebody took one line out of v3. A header that comes twice now keeps only its last value.',
      cut: ['v3-head', 'value = joined(req.Header, name, value)'], near: 2, solve: ['two'],
      hint: 'When is it dangerous that two programs count a request in two ways?',
      lesson: 'With one length kept, v3 reads a second request out of the body, and its answer goes to whoever asks next. Two lengths must be refused. A test turns red here too.',
    },
  ],
  missionHarm: ['drip', 'half', 'two'],
  lead: 'One line of v3 is different, and it looks harmless. Find out what has to happen before somebody is hurt.',
  next: { slug: 'io-model', name: 'I/O Models', say: 'One connection is easy. What if ten thousand are open, and most of them say nothing?' },
};
