/* Prompt optimization as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The shop, the toy model and the four versions are in shop.js (the same rules and the same dice as the Python code),
   the drawings of this lab in picture.js, the scenes in scene.js, the episodes in story.js, the traffic in live.js. */
import { createPicture } from './picture.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Try many prompts, keep the best, and its score lies to you: some of it is luck. Here is how to choose well and report the truth.',
  versions: [
    { name: 'only an order', say: 'One instruction tells the model what to do.' },
    { name: 'show examples', say: 'Five answered tickets go on the sheet, in front of the new one.' },
    { name: 'try many', say: 'Many sets of five, a few tickets to test each, keep the best.' },
    { name: 'choose honestly', say: 'More tickets for the choice, and a sealed envelope for the winner.' },
  ],
  code: CODE, pieces: PIECES, stage: createPicture, stories,
  picture: 'A sheet with five places, a pile of 20 old support tickets, lamps for the test tickets, and a field with one dot for each trial. A white line is the best score so far, a blue one is what that prompt is really worth.',

  live: createLive, cell,
  made: 'A small set of rules plays the model. With a real one, the best of many is as lucky.',
  dials: [
    { id: 'trials', name: 'trials in a search', from: 10, to: 200, start: 10, log: true, versions: [2, 3], show: String },
    { id: 'tickets', name: 'Tickets for each trial', from: 5, to: 40, start: 40, versions: [3], pane: true, show: String, hint: 'With few tickets a lucky prompt looks like a good one.' },
    { id: 'calls', name: 'Calls you may pay for', from: 100, to: 10000, start: 5000, log: true, versions: [2, 3], pane: true, show: (v) => v.toLocaleString('en-US'), hint: 'Every ticket that the model reads is one call. When they are used up, the search stops.' },
  ],
  meters: ['it promises', 'on new tickets', 'calls so far'],
  harm: [
    { id: 'search', name: 'Search 200 times', sub: '200 shops, each with its own tickets.' },
    { id: 'lucky', name: 'Ten equal prompts', sub: 'All right in 75 of 100. Keep the best.' },
    { id: 'money', name: 'The money runs out', sub: '100 trials wanted, 250 calls paid.' },
    { id: 'rule', name: 'A rule changes', sub: 'From today refunds go to account.' },
  ],
  found: (r) => (r.harm === 'money' ? 'No score comes out at all' : `${r.broken} more promised than true`),
  harmHead: 'How far off?',
  harmHint: 'Try each version. Plus means that more is promised than is true.',

  missions: [
    {
      name: 'Tickets are tickets', version: 3, how: { envelope: false },
      story: 'No fresh tickets at hand, so the envelope gets the 40 that chose the winner. Five tests turn red, and somebody calls them too strict.',
      cut: ['v3-test', 'fresh = score(llm, best.prompt, test)'], put: 'fresh = score(llm, best.prompt, validation)', near: 2, solve: ['lucky'], harm: ['search', 'lucky', 'money'],
      hint: 'Test the report where you know the truth: ten prompts that are all equally good.',
      lesson: 'A ticket that helped to choose the winner cannot judge it. Its score keeps the luck that made it win. Ten equal prompts then promise about 85, and give 75.',
    },
    {
      name: 'No call left idle', version: 3, how: { aside: false },
      story: '100 calls lie idle during the whole search, so Tom lets the search use them too. Five tests turn red. What can happen in the shop?',
      cut: ['v3-search', 'limited = Limited(llm, calls - len(test))'], put: 'limited = Limited(llm, calls)', near: 2, solve: ['money'], harm: ['search', 'lucky', 'money'],
      hint: 'With enough money nothing shows. Which button takes the money away?',
      lesson: 'The search spends every call, and none is left to test the winner, so no score comes out. Put the calls for the last test aside before the search starts.',
    },
  ],
  missionHarm: ['search', 'lucky', 'money'],
  lead: 'One line of the code is different. Find the button that shows what it costs.',
  next: { slug: 'voice-assistant', name: 'Voice Assistant', say: 'The answer is good. What if you want to hear it, and right away?' },
};
