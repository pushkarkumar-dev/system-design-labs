/* Building an agent, as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The agent is in agent.js, the paper in paper.js, where things stand in picture.js, the four episodes in story.js, the shop
   with its customers and its accidents in live.js. */
import { createPaper } from './paper.js';
import { stories } from './story.js';
import { cell, createLive, found } from './live.js';
import { CODE, PIECES } from './code.js';

const fmt = (v) => v.toLocaleString('en-US');
export const lab = {
  one: 'A language model can only write text. An agent is the program around it: it reads the text, does what stands there, and asks again.',
  versions: [
    { name: 'words', say: 'The program looks for the word Action in the text of the model.' },
    { name: 'tickets', say: 'A call is JSON between two tags. What does not fit goes back to the model.' },
    { name: 'own process', say: 'Every tool runs in a process of its own, with a time limit, side by side.' },
    { name: 'folded steps', say: 'When the window is full, the old steps become a short note.' },
  ],
  code: CODE, pieces: PIECES, stage: createPaper, stories,
  picture: 'From left to right: the customers, your program with its tools and the prompt on a sheet of paper, and the model with one strip for every copy that it has read.',

  live: createLive, cell,
  made: 'The model is a script here. The prompts and tokens are real, the times are settings.',
  dials: [
    { id: 'things', name: 'things asked about', from: 1, to: 3, start: 2, show: (v) => `${v} of 3` },
    { id: 'budget', name: 'Most tokens for one answer', from: 500, to: 8000, start: 8000, log: true, pane: true, show: (v) => (v >= 8000 ? 'no limit' : fmt(v)), hint: 'The program counts before every call. A call that does not fit any more is not made.' },
    { id: 'window', name: 'Window', from: 400, to: 1500, start: 600, versions: [3], pane: true, show: (v) => `${fmt(v)} tokens`, hint: 'Above this, old steps are folded. A small window saves more, and throws more away.' },
  ],
  meters: ['in this prompt', 'for one answer', 'waiting'],
  harm: [
    { id: 'slip', name: 'A slip in a call', sub: 'One blank or one bracket is wrong.' },
    { id: 'dream', name: 'It makes up a result', sub: 'The model does not wait for the tool.' },
    { id: 'hang', name: 'A tool never ends', sub: 'It starts, and does not come back.' },
    { id: 'crash', name: 'A tool crashes', sub: 'In a way that Python cannot catch.' },
    { id: 'order', name: 'A note gives an order', sub: 'It stands in the result of a tool.' },
  ],
  found,
  harmHead: 'Gone wrong',
  harmHint: 'Customers without a right answer, or refunds that nobody wanted. Try every version, and fill the table.',

  missions: [
    {
      name: 'Who wrote this line?', version: 1, how: { all: true }, things: 1,
      story: 'Somebody tidied up the loop of v1. The reply is there already, so only the calls are taken from the function. The lamps still last 8 weeks.',
      cut: ['v1-run', 'reply, calls = find_calls(reply)'], near: 2, put: '_, calls = find_calls(reply)', solve: ['dream'], harm: ['slip', 'dream'],
      hint: 'What does a model write behind its call when it does not want to wait?',
      lesson: 'The function also cuts off what stands behind the last call, and that was lost here. A model may write a result by itself. If it stays in the prompt, nobody can tell it from a real one.',
    },
    {
      name: 'The lost question', version: 3, how: { head: 1 }, things: 1,
      story: 'Somebody tidied up v3: only the rules are fixed now, and everything after them may be folded. The lamps still last 8 weeks.',
      cut: ['v3-prompt', 'head, steps = messages[:2]'], near: 1, put: 'head, steps = messages[:1], messages[1:]', solve: [{ dial: ['things', 3] }, 12],
      hint: 'One thing to look up never fills the window. Give the agent more to do.',
      lesson: 'The question is as old as the first step. When old steps are folded, it goes with them, and the agent works on without a goal. What must never be lost has to stand outside.',
    },
  ],
  missionHarm: ['slip', 'dream', 'hang'],
  lead: 'One line of the code was changed, and it looks fine. Show that it is not: make a customer hear something wrong.',
  next: { slug: 'rag', name: 'RAG System', say: 'The agent only knows what it was trained on. How does it read your documents?' },
};
