/* Teaching a picture model one new dog, as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The model
   and its training are in model.js, the map in scene.js, the four episodes in story.js, the traffic in live.js. */
import { createScene } from './scene.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Teach a picture model your own dog, and you pull on every dog it knew. Four ways to teach one thing and keep the rest.',
  versions: [
    { name: 'only the photos', say: 'Five photos with the caption "a dog". Every number of the model may move.' },
    { name: 'a name of its own', say: 'The caption is "a sks dog". The word sks is new to the model.' },
    { name: 'repeat the old', say: 'The model draws 200 ordinary dogs first, and repeats them beside the photos.' },
    { name: 'two thin strips', say: 'The model is frozen. Two thin strips beside it learn, and make a small file.' },
  ],
  code: CODE, pieces: PIECES, stage: createScene, stories,
  picture: 'A map on which every picture is a dot: six breeds of dogs on the left, six kinds of cats on the right, and the five photos of a new dog in the empty middle of the dogs. Beside it the lesson, two layers of the model, and the saved file.',

  live: createLive, cell,
  made: 'A picture here is two numbers, so a dot. The 9,666 weights run and train in your browser.',
  dials: [
    { id: 'length', name: 'training steps', from: 25, to: 2000, start: 400, log: true, show: (v) => Math.round(v).toLocaleString('en-US') },
    { id: 'ordinary', name: 'Ordinary dogs in the lesson', type: 'choice', start: '200', options: [['200', '200'], ['20', '20'], ['0', 'None']], versions: [2, 3], pane: true, hint: 'The model draws them itself before the lesson begins.' },
  ],
  meters: ['dog breeds', 'Biscuit', 'cat kinds'],
  harm: [
    { id: 'teach', name: 'Teach it Biscuit', sub: 'The five photos, the usual way.' },
    { id: 'long', name: 'Train far too long', sub: '2,000 steps and not 400.' },
    { id: 'alone', name: 'No old dogs', sub: 'No ordinary dogs beside them.' },
    { id: 'ben', name: 'Ben brings Rex', sub: 'A second dog, on top.' },
    { id: 'first', name: 'Look before training', sub: 'Everything is set up, nothing learned.' },
  ],
  found: (r) => (r.harm === 'ben' ? (r.broken ? 'Biscuit is gone' : 'Biscuit is kept') : r.harm === 'first' ? `${r.broken} dots moved` : r.weak ? 'Biscuit does not come' : r.left === 6 ? 'Every breed is kept' : `${6 - r.left} ${r.left === 5 ? 'breed' : 'breeds'} gone`),
  harmHead: 'What is left',
  harmHint: 'The breeds that "a dog" still gives, or what became of Biscuit. Try every version.',

  missions: [
    {
      name: 'Like any other layer', version: 3, how: { random: true },
      story: 'Somebody starts strip B with random numbers, as new layers usually start. Tests that say "nothing has changed yet" turn red, and get marked as flaky.',
      cut: ['v3-strips', 'B = torch.zeros('], near: 2, put: 'B = torch.empty(base.out_features, rank).uniform_(-.5, .5)', solve: ['first'], harm: ['first', 'teach'],
      hint: 'The damage is there before anybody has trained anything.',
      lesson: 'The strips add B times A to the layer. With random numbers in both, that is noise added to a model that was good. With zeros in B it is exactly nothing, and B can still learn because A is not zero.',
    },
    {
      name: 'Copy and paste', version: 2, how: { others: 'sks' },
      story: 'Somebody copied the line for Biscuit to write the line for the ordinary dogs, and changed only the pictures. One test turns red.',
      cut: ['v2-teach', 'Lesson("a dog", others),'], near: 2, put: '    Lesson("a sks dog", others),', solve: ['teach'], harm: ['teach', 'long'],
      hint: 'Teach it Biscuit, then look which dog "a sks dog" gives.',
      lesson: 'Now "a sks dog" means Biscuit and 200 other dogs at once, so Ana seldom gets Biscuit. And nobody repeats "a dog", so it drifts. The caption is the label of the data.',
    },
  ],
  missionHarm: ['teach', 'first'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not.',
  next: { slug: 'wal', name: 'Write-Ahead Log', say: 'That was the last one. The first lab was about a promise: a shop says OK, and then the power fails.' },
};
