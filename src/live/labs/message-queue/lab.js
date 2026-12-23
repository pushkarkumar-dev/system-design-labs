/* The message queue as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The queue is in queue.js, what
   it looks like in picture.js, the four episodes in story.js, the traffic and the disasters in live.js. */
import { stage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive, found } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A worker takes a job and crashes. Is the job lost? A queue keeps it until somebody says that it is done.',
  versions: [
    { name: 'taken is gone', say: 'A list. Whoever takes a job takes it off the list.' },
    { name: 'hidden for a while', say: 'A job that is out is only hidden. Without a "done" it comes back.' },
    { name: 'counted tries', say: 'After three tries a job goes to the dead letters.' },
    { name: 'one of each colour', say: 'Jobs of one person keep their order, and a double click is one job.' },
  ],
  code: CODE, pieces: PIECES, stage, stories,
  picture: 'On top a belt with parcels: the jobs that wait. Below it three robots, each with the parcel that it works on over its head. On the right a wall of mailboxes shows the mails that arrived.',

  live: createLive, cell, found,
  made: 'Settings: 1 second here is 10 in the queue. A mail takes 10 to 14 seconds.',
  dials: [
    { id: 'rate', name: 'orders a minute', from: 3, to: 24, start: 10, show: String },
    { id: 'hide', name: 'Seconds that a job is hidden', from: 10, to: 60, start: 30, versions: [1, 2, 3], pane: true, show: String, hint: 'Too short, and two workers do the same job. Too long, and a job waits long after a crash.' },
    { id: 'more', name: 'When a job takes long', type: 'choice', start: 'wait', options: [['wait', 'The worker says nothing'], ['ask', 'It asks for more time']], versions: [1, 2, 3], pane: true, hint: 'Try it with the slow mail server.' },
  ],
  meters: ['jobs waiting', 'mails too many', 'orders lost'],
  harm: [
    { id: 'kill', name: 'Crash a worker', sub: 'With a job in its hands.' },
    { id: 'slow', name: 'Slow mail server', sub: 'Every mail takes 40 seconds.' },
    { id: 'poison', name: 'Order without address', sub: 'Every worker crashes on it.' },
    { id: 'double', name: 'Click twice', sub: 'The same order is sent two times.' },
    { id: 'cancel', name: 'Order, then cancel', sub: 'And the first worker crashes.' },
  ],
  harmHead: 'Lost, double, mixed up',
  harmHint: 'Orders that were lost, done twice, or in the wrong order. Try every version, and fill the table.',

  missions: [
    {
      name: 'The impatient clock', version: 3, how: { once: true },
      story: 'A job that came back should not wait so long again. So somebody lets the clock start only at the first try.',
      cut: ['v1-hand', 'm.hiddenUntil = now.Add(q.hide)'], near: 3, put: 'if m.Receives == 1 { m.hiddenUntil = now.Add(q.hide) }', solve: ['kill'],
      hint: 'When does a job have a second try? Make one, and count the mails.',
      lesson: 'Without a new clock the second try is not hidden from anybody. Every free worker takes the same job, and all of them send the mail. Each try needs its own clock.',
    },
    {
      name: 'The short cut', version: 3, how: { hiddenFirst: true },
      story: 'Most jobs at the front of the belt are hidden. Somebody moved the check for that to the top of the loop. It saves work.',
      cut: ['v3-receive', 'if m.hiddenUntil.After(now) {'], near: 5, solve: ['cancel'],
      hint: 'A hidden job is skipped now before anybody has looked at its colour.',
      lesson: 'A hidden job is not finished, and its group is busy. Whoever skips it before it is noted gives the next one of the group away, and a crash turns the two around.',
    },
  ],
  missionHarm: ['kill', 'cancel', 'double'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not: make a customer get two mails, or the wrong one first.',
  next: { slug: 'kafka-lite', name: 'Kafka-lite', say: 'A finished message is gone. What if somebody wants to read it again?' },
};
