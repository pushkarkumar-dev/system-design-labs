/* A container runtime as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The small Linux is in linux.js, the four tries in story.js, the commands of the visitor in live.js, the room in picture.js. */
import { createStage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A program from the internet runs on your computer. What keeps it from seeing, using and deleting everything?',
  versions: [
    { name: 'no wall', say: 'The program is a normal process. It sees everything and may do everything.' },
    { name: 'what it sees', say: 'Namespaces: its own list of processes, its own host name, its own mounts.' },
    { name: 'how much', say: 'A cgroup: a limit for its memory, its processes and its processor time.' },
    { name: 'its own files', say: 'An image that nobody can change, a sheet over it, and a new root.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A computer drawn as a room, with its processes, its name on the wall, its memory in a tank and its files in a cabinet. One process stands in the middle, and glass walls rise around it. Below are two terminals, one inside and one on the computer.',

  live: createLive, cell,
  made: 'A small Linux in your browser, like the one in the lab’s tests. A real one needs root.',
  dials: [
    { id: 'processes', name: 'Most processes', from: 12, to: 60, start: 20, pane: true, versions: [2, 3], show: (v) => `${v}`, hint: 'The number in pids.max. Every process and every thread in the container counts.' },
    { id: 'memory', name: 'Most memory', from: 16, to: 512, start: 64, log: true, pane: true, versions: [2, 3], show: (v) => `${v} MB`, hint: 'The number in memory.max. Who asks for more is killed by the kernel.' },
  ],
  meters: ['processes', 'memory taken', 'Ada’s letter'],
  harm: [
    { id: 'ps', name: 'Look around', sub: 'List every process.' },
    { id: 'rename', name: 'Rename the computer', sub: 'Set the host name to hacked.' },
    { id: 'fork', name: 'Start 1,000 programs', sub: 'One copy after the other.' },
    { id: 'eat', name: 'Take 1,000 MB', sub: 'One megabyte at a time.' },
    { id: 'wipe', name: 'Delete every file', sub: 'All that it can find.' },
  ],
  found: (r) => ({ ps: 'It saw Ada’s processes', rename: 'Ada’s computer has a new name', fork: `${r.val} programs ran on Ada’s computer`, eat: `It took ${r.val} MB from Ada`, wipe: 'Ada’s letter is gone' }[r.harm]),
  harmHead: 'What it got',
  harmHint: 'Red means that Ada’s computer felt it. Run each command in every version, and fill the table.',

  missions: [
    {
      name: 'One line short', version: 3, how: { keepsOld: true },
      story: 'Somebody took one line out of v3. Inside, ls / shows the same four folders as before. Is the container still closed?',
      cut: ['disk', 'k.Unmount("/old")'], near: 3, solve: ['wipe'],
      hint: 'pivot_root moves the old disk into a folder. Is it gone then?',
      lesson: 'The old disk is only moved. Until /old is unmounted, all of Ada’s files hang inside the container, and root in there can delete them.',
    },
    {
      name: 'Its own list already', version: 1, how: { noProc: true },
      story: 'Somebody took one line out of v1. The container has its own process numbers anyway, so why mount /proc again?',
      cut: ['hide', 'k.MountProc("/proc")'], near: 3, solve: ['ps'], harm: ['ps', 'rename'],
      hint: 'ps does not ask the kernel for a list. It reads a folder.',
      lesson: 'ps reads /proc. The old one still lists every process of the computer. A new list of numbers needs a new /proc.',
    },
  ],
  missionHarm: ['ps', 'rename', 'fork', 'eat', 'wipe'],
  lead: 'One line is missing in the code, and the room looks fine. Show that it is not.',
  next: { slug: 'container-orchestrator', name: 'Container Orchestrator', say: 'One container is easy. Who keeps three of them running while machines die?' },
};
