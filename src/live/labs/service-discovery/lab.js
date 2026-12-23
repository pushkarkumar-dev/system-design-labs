/* Service discovery as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The registry and the callers are in registry.js, what only this lab draws in stage.js, the four episodes in story.js,
   the traffic and the accidents in live.js. */
import { createStage } from './stage.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Servers start, move and crash, so their addresses keep changing. Every list of them is a little old. How old, and who notices?',
  versions: [
    { name: 'a list', say: 'A server writes itself in once. The caller asks before every request.' },
    { name: 'lines run out', say: 'A line lives 30 seconds. A heartbeat every 10 seconds fills it again.' },
    { name: 'own list', say: 'The caller keeps a copy and looks again every 30 seconds.' },
    { name: 'the board calls', say: 'The registry sends the whole list to the caller whenever it changes.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'The board of the registry and the list of the caller, side by side, with a thread between twin lines. Four servers below, their hearts filling rings. Requests fly past.',

  live: createLive, cell,
  made: 'One second here is five seconds there, and a request leaves every 2.5 of them.',
  dials: [
    { id: 'every', name: 'Seconds between heartbeats', from: 5, to: 20, start: 10, pane: true, versions: [1, 2, 3], show: (v) => `${v} s`, hint: 'Fewer heartbeats mean less work for the registry, and less room for one that gets lost.' },
    { id: 'lease', name: 'Seconds a line lasts', from: 12, to: 60, start: 30, pane: true, versions: [1, 2, 3], show: (v) => `${v} s`, hint: 'Shorter finds the dead sooner. At 12 s with a heartbeat every 10, one lost beat removes a healthy server.' },
    { id: 'look', name: 'Seconds between two looks', from: 5, to: 60, start: 30, pane: true, versions: [2], show: (v) => `${v} s`, hint: 'How often the shop fetches a new list. That is how old its card can be.' },
  ],
  meters: ['requests failed', 'after a crash, max'],
  harm: [
    { id: 'kill', name: 'Crash a server', sub: 'It can say nothing any more.' },
    { id: 'leave', name: 'Switch one off', sub: 'It says goodbye first.' },
    { id: 'back', name: 'Restart one', sub: 'Back in 5 s, at a new address.' },
    { id: 'down', name: 'Registry down', sub: 'For 40 seconds. The servers are fine.' },
    { id: 'lose', name: 'Lose a heartbeat', sub: 'Only one. The server is fine.' },
  ],
  found: (r) => (r.broken === 1 ? 'One lost request' : `${r.broken} lost requests`),
  harmHead: 'Failed requests',
  harmHint: 'Try every version, and fill the table. A plus means that the requests still fail when we stop counting.',

  missions: [
    {
      name: 'Known, so only renew', version: 1, how: { keep: true },
      story: 'Somebody made the heartbeat of v1 cheaper, and a test turns red. A server restarts, is healthy, and nobody reaches it.',
      cut: ['v1-register', 'if !known || entry.Addr != inst.Addr {'], near: 2, put: 'if !known {', solve: ['back'], harm: ['back', 'leave'],
      hint: 'A restarted server keeps its name and gets a new address. What does a heartbeat change on a line that is there?',
      lesson: 'A known name now keeps what is written there. The heartbeats of the new server renew the line of the old one, so its old address never runs out.',
    },
    {
      name: 'Never send while locked', version: 3, how: { gap: true },
      story: 'Somebody unlocked around one send in v3, so that nobody waits on a lock. Every test stays green. The card goes stale.',
      cut: ['v3-watch', 'put(mine, first)'], near: 2, put: 'r.watch.Unlock(); put(mine, first); r.watch.Lock()', solve: ['leave'], harm: ['leave', 'back'],
      hint: 'The list was read before the caller is on the list of watchers. What happens to a change that comes in between?',
      lesson: 'A change in that gap goes to all watchers, and the new caller is not one yet. It keeps the old list until something else changes.',
    },
  ],
  missionHarm: ['leave', 'back'],
  lead: 'One line of the code was changed, and it looks harmless. Make the shop lose requests that it should not lose.',
  next: { slug: 'load-balancer', name: 'Load Balancer', say: 'You have a list of healthy servers. Which one gets the next request?' },
};
