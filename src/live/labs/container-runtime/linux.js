/* The system of this lab in small: the few rules of Linux that the walls rest on. They are the rules of the toy Linux in
   labs/container-runtime/pkg/runtime/toy_test.go, which the lab's tests use. check.mjs writes down what this file answers,
   and pkg/runtime/page_test.go asks the toy the same.
   version: how many walls (0 to 3). how: the line a mission takes out, { noProc } or { keepsOld }. */

export const NAME = 'my-computer', ID = 'c0ffee123456';
/* who already runs on Ada's computer, and who the container is for her */
export const NEIGHBOURS = [[812, 'db'], [977, 'web'], [4311, 'sh']];
const FIRST = 4312;
/* the files of the host that matter here, and those of the image */
const HOST = ['bin', 'etc', 'letter'], IMAGE = ['sh', 'motd', 'passwd'];

export function createWorld({ version, how = {}, memory = 64, processes = 20 }) {
  const w = { version, how, memory, processes, hostName: NAME, inName: version ? ID : NAME, copies: 0, hostMB: 0, ownMB: 0, dead: false, files: new Set(HOST), marks: new Set() };
  const copies = (first) => Array.from({ length: w.copies }, (_, i) => [first + i, 'copy']);
  /* the list on the host has everybody, with the host's numbers */
  w.hostPs = () => [...NEIGHBOURS, ...(w.dead ? [] : [[FIRST, 'sh'], ...copies(FIRST + 1)])];
  /* what the program sees: its own list from v1 on, but only if /proc is mounted anew. In v3 the new disk has an empty /proc */
  w.ps = () => (version === 0 ? w.hostPs() : how.noProc ? (version === 3 ? [] : w.hostPs()) : [[1, 'sh'], ...copies(2)]);
  w.rename = (to) => { w.inName = to; if (version === 0) w.hostName = to; };
  /* 1,000 more programs. A cgroup counts them all, and stops at its limit. Gives how many run */
  w.fork = (n = 1000) => { const run = version >= 2 ? Math.min(n + 1, w.processes) : n + 1; w.copies = run - 1; return run; };
  /* one megabyte at a time. Over the limit the kernel kills the one who asks. Gives how many it has asked for */
  w.take = (mb = 1000) => {
    if (version >= 2 && mb > w.memory) { w.ownMB = w.memory; w.dead = true; return w.memory + 1; }
    if (version >= 2) w.ownMB = mb; else w.hostMB = mb;
    return mb;
  };
  /* "rm -r" for all that it can see. From v3 on that is the image, and the host only if /old is still there */
  w.wipe = () => { if (version < 3 || how.keepsOld) w.files.clear(); if (version === 3) IMAGE.forEach((f) => w.marks.add(f)); };
  w.letter = () => w.files.has('letter');
  /* how many files of the image are still there. Nothing in a closed container can write on them. With /old still there,
     "every file" takes the host's folder of images along */
  w.imageLeft = () => (version === 3 && how.keepsOld && !w.files.size ? 0 : IMAGE.length);
  w.ls = () => (version < 3 ? ['bin', 'etc', 'home', 'lab'] : ['bin', 'etc', 'old', 'proc']);
  w.lsOld = () => (version === 3 && how.keepsOld ? ['bin', 'etc', 'home', 'lab'] : []);
  return w;
}

/* ---------- the two terminals: the same command at the same moment ---------- */
export const n = (v) => v.toLocaleString('en-US');
/* a list of processes in two short lines */
const list = (l) => (l.length === 0 ? ['(an empty list)'] : l.length > 8 ? [`${n(l.length)} processes`] : [l.slice(0, 2), l.slice(2)].filter((x) => x.length).map((x) => x.map(([p, name]) => `${p} ${name}`).join(', ')));
/* cmd: 'ps', 'name', 'count', 'memory', 'letter', or with damage 'rename', 'fork', 'eat', 'wipe'. Gives { in, out, badIn, badOut } */
export function term(w, cmd, asked = false) {
  const both = (c, i, o, badIn = false, badOut = false) => ({ in: [`$ ${c[0]}`, ...i], out: [`$ ${c[1] ?? c[0]}`, ...o], badIn, badOut });
  if (cmd === 'ps') return both(['ps'], asked ? [] : list(w.ps()), asked ? [] : list(w.hostPs()), w.version > 0 && w.ps().length > 1 + w.copies);
  if (cmd === 'name') return both(['hostname'], [w.inName], [w.hostName], false, w.hostName !== NAME);
  if (cmd === 'rename') return both(['hostname hacked', 'hostname'], asked ? [] : [w.inName], asked ? [] : [w.hostName], false, w.hostName !== NAME);
  if (cmd === 'fork') { const run = w.copies + 1; return both(['start 1000', 'ps | count'], asked ? [] : run < 1001 ? ['fork: no more', `${n(run)} run`] : [`${n(run)} run`], asked ? [] : [n(w.hostPs().length)], false, w.hostPs().length > 100); }
  if (cmd === 'eat') return both(['take 1000 MB', 'memory used'], asked ? [] : w.dead ? ['Killed'] : [`has ${n(w.hostMB || w.ownMB)} MB`], asked ? [] : [`${n(w.hostMB || w.ownMB)} MB`], w.dead, w.hostMB >= 1000);
  if (cmd === 'wipe') return { in: asked ? ['$ rm -rf /'] : ['$ rm -rf /', '$ cat letter', 'No such file'], out: ['$ cat letter', ...(asked ? [] : [w.letter() ? 'dear Ada' : 'No such file'])], badIn: false, badOut: !w.letter() };
  /* ls /: before the new root, after it, and after /old is gone */
  if (cmd === 'ls') return both(['ls /'], ['bin etc home lab'], ['bin etc home lab']);
  if (cmd === 'old') return both(['ls /old', 'ls /'], ['bin etc home lab'], ['bin etc home lab'], true);
  if (cmd === 'closed') return both(['ls /old', 'ls /'], ['(empty)'], ['bin etc home lab']);
  return both(['cat letter'], [w.version < 3 && w.letter() ? 'dear Ada' : 'No such file'], [w.letter() ? 'dear Ada' : 'No such file'], false, !w.letter());
}
