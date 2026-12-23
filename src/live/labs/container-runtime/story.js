/* The same program on Ada's computer, once for each version. What it sees, how many of its programs run, where its memory
   goes and which files are gone come out of the small Linux in linux.js. */
import { createWorld } from './linux.js';
import { scene } from './picture.js';

function episode(version) {
  const w = createWorld({ version }), steps = [];
  const step = (say, at, { sound = 'step', key = false, ask, ...x } = {}) => { const s = { say, at, sound, key, ask, view: scene(w, x) }; steps.push(s); return s; };
  /* the programs end, the memory is free again */
  const calm = () => { w.copies = 0; w.hostMB = 0; w.ownMB = 0; w.dead = false; };
  return { w, steps, step, calm, end: (say, go, bad = true) => ({ steps, end: { say, go, bad } }) };
}
const asks = (w) => ({ text: 'It deletes every file it can find. **Is Ada’s letter still there afterwards?**', options: [['Still there', true], ['Gone', false]], truth: w.letter() });

/* v0: no wall */
function v0() {
  const { w, step, calm, end } = episode(0);
  step('Ada wants to try a program from the internet. **Her letter is on the same computer.**', null, { door: true });
  step('She starts it. **It is a process like all the others,** and it gets the number 4312.', ['init', 'k.Exec(c.Command)', 'k.Exec'], { focus: 'figure' });
  step('It looks at the list of processes. **It sees all of them:** the database, the web server, Ada’s shell.', null, { term: 'ps', sight: true, sound: 'soft' });
  w.rename('hacked');
  step('It gives the computer a new name. **The plate on the wall says hacked.**', null, { term: 'rename', focus: 'name', sound: 'no', key: true });
  w.fork();
  step('Then it starts 1,000 programs. **They fill the whole room.**', null, { term: 'fork', sound: 'ride', key: true });
  calm(); w.take(1000);
  step('Those end. Now it takes 1,000 MB of memory, **and the computer gives it all of it.**', null, { term: 'eat', focus: 'tank', sound: 'no' });
  w.wipe();
  step('It deletes every file it can find. **Ada’s letter is gone.** Nothing stood in its way.', null, { term: 'wipe', focus: 'files', sound: 'off', key: true, ask: asks(w) });
  return end('<b>No wall: it sees everything and may do everything.</b> First, limit what it sees.', 'Next: v1, the first wall');
}

/* v1: namespaces. What it sees */
function v1() {
  const { w, step, calm, end } = episode(1);
  step('Ada tries again. **First, Linux puts a wall around what the program can see.**', ['hide', 'k.MakePrivate("/")', 'MakePrivate'], { term: 'name', focus: 'wall0', sound: 'hit', key: true });
  step('Then the folder /proc is mounted anew. **That folder is where the command ps reads.**', ['hide', 'k.MountProc("/proc")', 'MountProc'], { term: 'name' });
  step('It looks at the list. **It is alone in the world, and it has the number 1.**', ['hide', 'k.MountProc("/proc")', 'MountProc'], { term: 'ps', sight: true, focus: 'figure', sound: 'yes', key: true });
  const outside = w.hostPs().at(-1)[0];
  step(`Ada runs the same command outside. **Her computer calls it ${outside}.** Nothing is hidden from her.`, null, { term: 'ps', focus: 'host', sound: 'soft', ask: { text: 'Inside, the program has the number 1. **What number does Ada’s computer give it?**', options: [['1', 1], ['4312', 4312], ['No number', 0]], truth: outside } });
  w.rename('hacked');
  step('It changes the name. **Only the name inside changes.** Ada’s computer is still my-computer.', ['hide', 'k.SetHostname(c.ID)', 'SetHostname'], { term: 'rename', focus: 'name', sound: 'yes' });
  w.fork();
  step('It starts 1,000 programs. **All of them run on Ada’s computer,** right through the wall.', null, { term: 'fork', sound: 'no', key: true });
  calm(); w.take(1000);
  step('It takes 1,000 MB, and gets it. **A wall for the eyes holds nothing else back.**', null, { term: 'eat', focus: 'tank', sound: 'no' });
  w.wipe();
  step('It deletes every file. **Ada’s letter is gone again.** These are still her files.', null, { term: 'wipe', focus: 'files', sound: 'off', key: true });
  return end('<b>It sees only itself, but it can still use up the whole computer.</b>', 'Next: v2, how much');
}

/* v2: cgroups. How much it may use */
function v2() {
  const { w, step, calm, end } = episode(2);
  step('The second wall says **how much.** A cgroup is a folder: a number written in its files is a limit.', ['limit', 'k.Mkdir(mine)', 'Mkdir'], { term: 'name', focus: 'wall1', sound: 'hit', key: true });
  step(`**${w.memory} MB and ${w.processes} processes.** The program is born inside this folder, so the limits hold from the start.`, ['limit', 'k.Write(mine+"/memory.max"', 'memory.max'], { term: 'name', focus: 'tank' });
  const run = w.fork();
  step(`It asks for 1,000 programs. **At ${run} the kernel says no.**`, ['limit', 'k.Write(mine+"/pids.max"', 'pids.max'], { term: 'fork', sound: 'yes', key: true, ask: { text: 'Now there is a limit. **It asks for 1,000 programs. How many run?**', options: [['None', 0], ['20', 20], ['1,000', 1000]], truth: run } });
  calm(); w.take(w.memory);
  step('Those end. Now it takes memory, 1 MB at a time. **The small tank fills up to its lid.**', ['limit', 'k.Write(mine+"/memory.max"', 'memory.max'], { term: 'eat', focus: 'tank', sound: 'ride' });
  w.take(w.memory + 1);
  step('It asks for one more. **The kernel kills it.** Ada’s computer does not notice.', ['limit', 'k.Write(mine+"/memory.max"', 'memory.max'], { term: 'eat', focus: 'tank', sound: 'off', key: true });
  calm(); w.wipe();
  step('Started again, it deletes every file. **Ada’s letter is gone.** Limits do not guard files.', null, { term: 'wipe', focus: 'files', sound: 'no', key: true });
  return end('<b>It cannot take too much. But Ada’s files are still its files.</b>', 'Next: v3, its own files');
}

/* v3: an image, a sheet of glass, pivot_root. Which files it has */
function v3() {
  const { w, step, end } = episode(3);
  step('The third wall gives the program **files of its own:** a small Linux, called the image.', ['disk', 'k.MountOverlay', 'MountOverlay'], { term: 'ls', focus: 'wall2', sound: 'hit', key: true });
  step('The image is like stone: nobody writes on it. **Over it lies one empty sheet of glass.**', ['disk', 'k.MountOverlay', 'MountOverlay'], { term: 'ls', focus: 'files' });
  step('This disk becomes its root, its "/". **Ada’s disk now hangs in a folder called /old.**', ['disk', 'k.PivotRoot', 'PivotRoot'], { term: 'old', old: 'link', sound: 'ride', key: true });
  step('Then /old is taken away. **Now no path leads to Ada’s files.**', ['disk', 'k.Unmount("/old")', 'Unmount'], { term: 'closed', old: 'cut', sound: 'hit', key: true });
  w.wipe();
  step('It deletes every file it can find. **Only marks appear on the glass. The image keeps every file.**', null, { term: 'wipe', focus: 'files', sound: 'yes', key: true, ask: { text: 'It deletes every file it can find. **How much of the image is left?**', options: [['Nothing', 0], ['Half of it', 1], ['All of it', 3]], truth: w.imageLeft() } });
  step('Ada looks for her letter. **It is still there.** It was never inside the walls.', null, { term: 'letter', focus: 'cabinet', sound: 'yes' });
  step('A second program starts from **the same stone, with a clean sheet of its own.** It sees every file.', ['disk', 'k.MountOverlay', 'MountOverlay'], { term: 'letter', second: true, sound: 'hit', key: true });
  return end('<b>Three walls, and it is still a process that Ada’s computer can see.</b> Now try to get out.', null, false);
}

export const stories = [v0, v1, v2, v3];
