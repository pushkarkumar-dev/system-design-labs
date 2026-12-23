/* The CDN edge as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The machines are in edge.js, the globe in globe.js and picture.js, the three episodes in story.js, the traffic in live.js. */
import { createStage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A server far away knows the score. Cities nearby keep copies, so that a million fans do not ask it.',
  versions: [
    { name: 'a copy nearby', say: 'Every city keeps the page for as long as the server allows.' },
    { name: 'one question', say: 'Everybody who waits for a page shares one question, and the old copy helps out.' },
    { name: 'a region', say: 'All cities ask one shared copy in Rome, and only Rome asks the server.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A globe. Questions fly from cities to a server in Lisbon, and pages come back as small cards with the score. A bar under each card burns down.',

  live: createLive, cell,
  made: 'To Lisbon and back takes 1 s, a copy is fresh for 10 s. Those are settings.',
  dials: [{ id: 'rate', name: 'fans a second', from: 0, to: 40, start: 8, show: String }],
  meters: ['last wait', 'error pages', 'asked Lisbon'],
  harm: [
    { id: 'old', name: 'The copy runs out', sub: '100 fans reload a second later.' },
    { id: 'goal', name: 'A goal is scored', sub: '100 fans reload in each of ten cities.' },
    { id: 'dead', name: 'Lisbon goes down', sub: 'And the copy gets old.' },
    { id: 'wake', name: 'A city wakes up', sub: 'The first fan in Lagos.' },
  ],
  found: (r) => (r.harm === 'goal' ? `${r.stale.toLocaleString('en-US')} old scores` : `${r.broken} error pages`),
  harmHead: 'What it cost',
  harmHint: 'Questions to Lisbon, error pages, or seconds of waiting. Try every version.',

  missions: [
    {
      name: 'The fan who gave up', version: 1, how: { alone: false },
      story: 'Somebody changed one line of v1. A question should end when its visitor leaves, they said. Three tests turn red.',
      cut: ['v1-off', 'context.WithoutCancel'], near: 2, put: 'r = r.Clone(r.Context())', solve: [{ press: 'fans' }, { press: 'first' }, 4],
      hint: 'Send 100 new fans. While they wait, press the first one.',
      lesson: 'The question belonged to the first fan. They closed the page, Go cancelled everything of theirs, and 99 others got an error for a page that was almost there.',
    },
    {
      name: 'The city that forgot first', version: 2, how: { regionLast: true },
      story: 'Somebody wrote one word in front of the first purge, so that the cities are cleared without waiting for Rome.',
      cut: ['v2-purge', 'n.Region.Purge(url)'], near: 1, put: 'defer n.Region.Purge(url)', solve: ['goal'], harm: ['goal', 'old'],
      hint: 'The page has to change. Score a goal, and look at the cards.',
      lesson: 'defer runs last. So each city was empty while Rome still had the old page, fetched it again, and kept it. Forget from the inside out: first the shared copy.',
    },
  ],
  missionHarm: ['old', 'dead'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not: get fans a wrong page or none.',
  next: { slug: 'rate-limiter', name: 'Rate Limiter', say: 'A cache answers most requests. What about a visitor who sends thousands that it can not answer?' },
};
