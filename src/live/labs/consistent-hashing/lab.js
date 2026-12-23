/* The consistent hash ring as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The rings are in ring.js, what stands where in scene.js, what only this lab draws in stage.js, the four episodes in
   story.js, the traffic and the accidents in live.js. */
import { createStage } from './stage.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Five servers share the carts of a shop. Then a sixth one comes, and 40 of 48 carts are in the wrong place. A ring needs to move 8.',
  versions: [
    { name: 'a clock', say: 'The number of a cart, divided by the number of servers. The rest says which one.' },
    { name: 'a ring', say: 'Servers and carts get a place on a ring. A cart belongs to the next server.' },
    { name: 'many small pieces', say: 'Every server stands on the ring 100 times.' },
    { name: 'copies', say: 'Every cart is on the next two servers.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'Left a ring with the places of the servers and of 48 carts, and in the middle of it the person who asks. Right the memory of every server, as a column of carts, and below it the slow database.',

  live: createLive, cell,
  made: 'The lights run slowly, to be seen. Every cart is counted by the same hash as in the lab.',
  dials: [
    { id: 'servers', name: 'servers', from: 3, to: 6, start: 5, show: String },
    { id: 'who', name: 'Your own cart', type: 'text', text: 'joe', start: 'joe', max: 12, pane: true, hint: 'Type your name. Your cart gets a place too. Which server has it, and does it survive?' },
    { id: 'marks', name: 'Places on the ring for each server', from: 1, to: 200, start: 100, log: true, versions: [2, 3], pane: true, show: String, hint: 'With few places, luck decides who has a lot of work. But every app has to keep the whole list.' },
    { id: 'copies', name: 'How many servers have a cart', from: 1, to: 3, start: 2, versions: [3], pane: true, show: String, hint: 'Two copies cost twice the memory. With three, two servers can die at once.' },
  ],
  meters: ['fullest server', 'carts in memory', 'asked the database'],
  harm: [
    { id: 'join', name: 'Add a server', sub: 'The shop grows.' },
    { id: 'kill', name: 'Kill the fullest server', sub: 'All of its memory is gone.' },
    { id: 'two', name: 'Kill two at once', sub: 'Nobody has time to make a new copy.' },
    { id: 'second', name: 'Start a second app', sub: 'It hears of the servers in another order.' },
  ],
  found: (r) => `${r.broken} ${r.broken === 1 ? 'cart' : 'carts'} not found`,
  harmHead: 'Carts not found',
  harmHint: 'Out of 48. Each of them is one more question for the slow database. Try every version, and fill the table.',

  missions: [
    {
      name: 'The safe copy', version: 3, how: { same: true },
      story: 'Somebody took one line out of v3. Every cart still has two copies, and a new server costs nothing. What could go wrong?',
      cut: ['v3-owners', 'continue'], near: 2, solve: ['kill'],
      hint: 'Two copies of 48 carts are 96 carts. How many are in memory? Stop a server, and see who is missing.',
      lesson: 'The next mark on the ring can belong to the same server again. Without this line it gets both copies of a cart. When it dies, both are gone, and nothing had warned you.',
    },
    {
      name: 'The faster hash', version: 3, how: { seed: true },
      story: 'Somebody put a faster hash into the lab. It is from the standard library of Go. One app finds all of its carts, and they are spread as well as before.',
      cut: ['hash', 'sum := md5.Sum'], near: 2, put: 'return uint32(maphash.String(seed, text))', solve: ['second'],
      hint: 'One app finds everything. In a real shop there are many. What do they have to agree on?',
      lesson: 'This hash starts with another secret number in every program. So each app has a ring of its own, and looks for a cart where the others never put it. A shared ring needs a hash that is the same everywhere.',
    },
  ],
  missionHarm: ['join', 'kill', 'second'],
  lead: 'One line is different in the code, and all carts are found. Show that it is wrong: make this shop lose a cart.',
  next: { slug: 'gossip', name: 'Gossip', say: 'The ring has to know which servers are alive. Who tells everybody?' },
};
