/* A container orchestrator as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The cluster and the robots are in cluster.js, the four episodes in story.js, the traffic and the harms in live.js,
   the shelves, the stencil and the robot in picture.js. */
import { createStage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Somebody wants three copies of a program running. Machines die and messages get lost. Who keeps it true?',
  versions: [
    { name: 'wait for news', say: 'A robot with no eye. It does what each message says, one after the other.' },
    { name: 'compare and repair', say: 'The robot gets an eye. It compares what is wanted with what runs.' },
    { name: 'step by step', say: 'The same comparing, in steps that stay between two lines.' },
    { name: 'look where told', say: 'A message says where something changed. The robot compares only there.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'On the left a card with what is wanted, as outlines. On three shelves the pods that run, and a small robot with one eye between.',

  live: createLive, cell,
  made: 'A pod needs 2 s to start, v1 and v2 look every 5 s. All shown 2.5 times faster.',
  dials: [
    { id: 'wanted', name: 'shop pods wanted', from: 2, to: 10, start: 10, show: (v) => `${v}` },
    { id: 'surge', name: 'How many more may exist', from: 0, to: 4, start: 3, pane: true, versions: [2, 3], show: (v) => `${v}`, hint: 'During an update there are at most that many pods more than wanted.' },
    { id: 'unavail', name: 'How many may be missing', from: 0, to: 4, start: 2, pane: true, versions: [2, 3], show: (v) => `${v}`, hint: 'During an update at most that many of the wanted pods may stop answering.' },
  ],
  meters: ['answering', 'turned away', 'looks a minute'],
  harm: [
    { id: 'kill', name: 'A pod dies', sub: 'Or press any pod in the picture.' },
    { id: 'node', name: 'A node dies', sub: 'With every pod on it.' },
    { id: 'cut', name: 'The wire is cut', sub: 'Two pods die, then it comes back.' },
    { id: 'image', name: 'A new image', sub: 'Every pod has to change.' },
    { id: 'bad', name: 'A broken image', sub: 'It starts, but never answers.' },
  ],
  found: (r) => (r.broken === 1 ? 'One pod too few' : `${r.broken} pods too few`),
  harmHead: 'Pods too few',
  harmHint: 'Too few means fewer answered than was promised. Try every version, and fill the table.',

  missions: [
    {
      name: 'The messages say everything', version: 3, how: { noList: true }, wanted: 3, surge: 1, unavail: 1,
      story: 'Somebody took one line out of v3: the list of every name, right after it starts to listen. Every message still arrives.',
      cut: ['v3-listen', 'r.queue.Add(r.cluster.Names()...)'], near: 3, solve: ['cut'],
      hint: 'A message tells what changed while somebody listens. What about the time when nobody could?',
      lesson: 'A lost message is not sent again. So after every start and every broken wire, list everything once, and compare.',
    },
    {
      name: 'Every pod counts', version: 2, how: { countsAll: true }, wanted: 3, surge: 1, unavail: 1,
      story: 'Somebody changed one line of v2. It counts all pods as spare, not only those that answer. A good update looks perfect.',
      cut: ['v2-stop', 'spare := countReady(have) - needed'], near: 3, put: 'spare := len(have) - needed', solve: ['bad'], harm: ['kill', 'node', 'image', 'bad'],
      hint: 'A pod can exist without answering. Which image would keep it that way for ever?',
      lesson: 'A pod that is starting is not a pod that answers. Count those that answer, or a broken image takes the old pods with it.',
    },
  ],
  missionHarm: ['kill', 'node', 'cut', 'image', 'bad'],
  lead: 'One line is wrong in the code, and the shop looks fine. Show that it is not: leave it with too few pods.',
  next: { slug: 'faas-runtime', name: 'FaaS Runtime', say: 'These copies run all day. What if nobody calls them for an hour?' },
};
