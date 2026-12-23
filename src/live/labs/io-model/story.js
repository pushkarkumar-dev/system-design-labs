/* The four episodes of the page, one for each version. The server of doors.js runs them, so that who is answered and how
   many walks it takes is what the rules of the code give. How long a walk takes is a setting. */
import { CROWD, DOORS, createDoors } from './doors.js';
import { look, photo } from './scene.js';

const DAN = 12, ANN = 5, BOB = 27, CAT = 33, EVE = 38, GUS = 8, HAL = 36;
const OTHERS = Array.from({ length: DOORS }, (_, i) => i).filter((i) => ![DAN, ANN, BOB, CAT].includes(i));

/* one episode: step() writes down a sentence, a line of code and the picture after it */
function episode(version, settings = {}) {
  const w = createDoors({ version, walk: .25, ...settings }), steps = [], door = {};
  w.tick(1); w.take();
  let walks0 = w.total;
  const knock = (i, name = '') => (door[i] = w.knock(i, name));
  const step = (say, at, { ask, sound = 'step', key = false, ...more } = {}) => {
    const shot = photo(w), base = walks0; steps.push({ say, at, view: (room) => look(shot, room, { walks0: base, ...more }), ask, sound, key });
  };
  const reset = () => (walks0 = w.total);
  return { w, steps, step, knock, door, reset, answered: () => w.conns.filter((c) => c.state === 'done').length };
}

function v0() {
  const { w, steps, step, knock, door, answered } = episode(0), M = 'v0-main', S = 'v0-serve';
  knock(DAN, 'Dan'); step('Dan connects first and will say nothing for a long time. The server has one worker.', [M, 'int door = walk_accept(front);', 'walk_accept'], { sound: 'soft' });
  w.tick(1.2); step('The worker lets Dan in and calls **read**. read comes back only when Dan has sent something.', [S, 'while (!t.done', 'walk_read'], { key: true });
  knock(ANN, 'Ann'); w.ask(door[ANN]); w.tick(3); step('Ann sends a request. Her bytes lie behind her door, and her bell rings.', [S, 'while (!t.done', 'walk_read'], { sound: 'ride', key: true });
  knock(BOB, 'Bob'); knock(CAT, 'Cat'); for (const i of OTHERS) knock(i); for (const c of w.conns) if (c.door !== DAN && !c.sent) w.ask(c);
  w.tick(4); const sent = w.conns.length - 1;
  step(`Bob, Cat and many more send too. ${sent} bells are ringing.`, [S, 'while (!t.done', 'walk_read'], { sound: 'ride' });
  step('Every request has arrived. The worker is still at the door of Dan.', [S, 'while (!t.done', 'walk_read'], {
    sound: 'no', key: true, ask: { text: `Dan still says nothing. **How many of the other ${sent} get an answer?**`, options: [[`All ${sent}`, sent], ['About half', Math.round(sent / 2)], ['Nobody', 0]], truth: answered() } });
  w.tick(50); step('Not one. A minute passes. The worker waits inside read and cannot hear a single bell.', [S, 'while (!t.done', 'walk_read'], { sound: 'no' });
  w.ask(door[DAN]); w.until(() => answered() >= 1, 10); w.tick(.05); step('At last Dan sends. The worker reads, answers and hangs up.', [S, 'walk_write', 'walk_write'], { sound: 'yes', key: true });
  w.until(() => answered() >= 8, 20); step('Only now come Ann, Bob and the others, one door after the other.', [M, 'serve(door);', 'serve'], { sound: 'ride' });
  w.until(() => !w.waiting().length, 60); w.sweep(0); w.tick(1);
  knock(EVE, 'Eve'); w.half(door[EVE]); w.tick(2); knock(GUS, 'Gus'); w.ask(door[GUS]); knock(HAL, 'Hal'); w.ask(door[HAL]); w.tick(3);
  step('Eve sends half a request. The worker reads it and waits for the rest. Gus and Hal ring behind her.', [S, 'hear(&t, part, n);', 'hear'], { sound: 'no', key: true });
  return { steps, end: { bad: true, say: '<b>The worker waits at one door, and all other doors wait with it.</b> Give each door a worker.', go: 'Next: v1, a worker each' } };
}

function v1() {
  const { w, steps, step, knock, door } = episode(1), M = 'v1-main', S = 'v1-serve';
  knock(DAN, 'Dan'); w.tick(1.2); step('Dan connects and says nothing again. This time the server makes a new worker for this one door.', [M, 'pthread_create(&worker', 'pthread_create'], { key: true, sound: 'ride' });
  knock(ANN, 'Ann'); w.tick(1.2); step('Ann connects too, and gets a worker of her own. Both workers call read and fall asleep.', [S, 'while (!t.done', 'walk_read']);
  w.ask(door[ANN]); w.tick(1.6); step('Ann sends. Her worker wakes, reads and answers. Dan holds nobody up.', [S, 'walk_write', 'walk_write'], { sound: 'yes', key: true });
  w.sweep(0); knock(BOB, 'Bob'); knock(CAT, 'Cat'); knock(EVE, 'Eve'); for (const i of OTHERS.slice(0, 26)) if (i !== EVE) knock(i); w.tick(20); w.woken = 0;
  const workers = w.threads(), before = w.woken; step(`More clients connect. Now ${workers} workers stand at their doors, and they all sleep.`, [M, 'pthread_detach(worker);', 'pthread_detach'], { key: true, sound: 'ride' });
  for (const i of [BOB, CAT, EVE]) w.ask(door[i]); w.tick(.02);
  step('Bob, Cat and Eve send their requests. Three bells ring.', [S, 'while (!t.done', 'walk_read'], { sound: 'ride' });
  w.tick(2.5); const woke = w.woken - before;
  step(`Only ${woke} workers have woken. A worker that sleeps in read is not run until bytes come for it.`, [S, 'walk_write', 'walk_write'], {
    sound: 'yes', key: true, ask: { text: `${workers} workers, and 3 doors have rung. **How many workers does the computer wake?**`, options: [[`All ${workers}`, workers], ['Only 3', 3], ['Nobody', 0]], truth: woke } });
  step('So waiting costs no processor time. But each worker keeps a stack. This code sets aside 512 KB for it.', [M, 'pthread_attr_setstacksize(', 'STACK']);
  w.crowd = true; step('Now add 10,000 silent clients. That is 10,000 more workers, with 4.9 GB set aside for them.', [M, 'pthread_create(&worker', 'pthread_create'], { sound: 'hit', key: true });
  return { steps, end: { bad: true, say: '<b>Nobody blocks anybody, but every silent client costs a worker.</b> Can one worker know where to go?', go: 'Next: v2, a short list' } };
}

function v2() {
  const { w, steps, step, knock, door, reset } = episode(2), M = 'v2-main', R = 'v2-ring', S = 'v2-send';
  step('One worker again. It asks the kernel to tell it which doors have rung, and sleeps until one does.', [M, 'int n = ready_wait(', 'ready_wait'], { key: true, gold: 'walks' });
  knock(DAN, 'Dan'); knock(ANN, 'Ann'); knock(BOB, 'Bob'); knock(CAT, 'Cat'); for (const i of OTHERS.slice(0, 22)) knock(i); w.tick(30);
  step('Dan and many others connect. The worker lets them in, puts their doors on a watch list and sleeps again.', [M, 'walks.waits++;', 'waits'], { sound: 'soft' });
  reset(); w.ask(door[ANN]); w.ask(door[BOB]); w.ask(door[CAT]); w.until(() => w.batch.length === 3, 3); w.tick(.02);
  step('Ann, Bob and Cat send. The kernel hands back a short list: these three doors, and no others.', [M, 'for (int i = 0; i < n; i++) {', 'n'], { sound: 'ride', key: true });
  w.tick(.75); step('The worker goes to the door of Ann and reads until it is empty. It never waits there.', [R, 'while ((n = walk_read', 'while'], {});
  w.until(() => !w.batch.length, 10); w.tick(.6); step('All three are answered, and silent Dan held nobody up.', [R, 'send_rest(q, door);', 'send_rest'], { sound: 'yes', key: true, gold: 'walks' });
  w.sweep(0); w.crowd = true; reset(); step('Now 10,000 clients are connected. Almost all of them say nothing.', [M, 'int n = ready_wait(', 'ready_wait'], { sound: 'soft', key: true });
  const three = [[ANN, 'Ann'], [BOB, 'Bob'], [CAT, 'Cat']].map(([i, name]) => (door[i]?.state === 'in' ? door[i] : knock(i, name)));
  w.tick(8); three.forEach((c) => w.ask(c)); w.until(() => w.batch.length === 3, 3); w.tick(.02);
  step('The list has 3 doors. The other 9,997 are not even looked at.', [M, 'for (int i = 0; i < n; i++) {', 'n'], {
    sound: 'hit', key: true, ask: { text: `${CROWD.toLocaleString('en-US')} doors are open, and 3 of them have rung. **How many does the worker get on its list?**`, options: [['10,000', CROWD], ['100', 100], ['3', 3]], truth: w.batch.length } });
  w.until(() => !w.batch.length && !w.waiting().length, 10); w.sweep(0); w.crowd = false; w.tick(.5);
  knock(EVE, 'Eve'); w.tick(1.5); w.big(door[EVE]); w.until(() => door[EVE].wants, 6); w.tick(.02);
  step('Eve asks for 4 MiB. Only a part fits now, so the worker asks to be told when there is room.', [S, 'ready_watch_write(q, door);', 'ready_watch_write'], { sound: 'soft', key: true, gold: 'door:' + EVE });
  w.until(() => door[EVE].state === 'done', 20); w.tick(.6); step('Her door rings each time there is room, and the worker sends the next part. Nobody waits for Eve.', [S, 'd->sent += (size_t)n;', 'sent'], { sound: 'yes' });
  return { steps, end: { bad: true, say: '<b>No waiting at silent doors. But every read and write is still a walk of its own.</b> Can one walk carry more?', go: 'Next: v3, two trays' } };
}

function v3() {
  const { w, steps, step, knock, door, reset } = episode(3), L = 'v3-loop', E = 'v3-enter', O = 'v3-order', D = 'v3-done';
  step('Two trays lie between the worker and the kernel: one for orders, one for finished work.', [E, 'syscall(__NR_io_uring_enter', 'io_uring_enter'], { key: true });
  knock(ANN, 'Ann'); w.until(() => w.orders.length >= 2, 3); w.tick(.02);
  step('Ann connects. The worker writes two orders: let the next one in, and read this door.', [O, 'store(ring.sq_tail, tail + 1);', 'sq_tail'], { sound: 'ride', key: true });
  w.tick(3); step('One walk hands in both orders, and the worker sleeps until the kernel has finished one.', [E, 'syscall(__NR_io_uring_enter', 'io_uring_enter'], { gold: 'walks' });
  knock(BOB, 'Bob'); w.tick(3); knock(CAT, 'Cat'); w.tick(3); const before = reset();
  for (const i of [ANN, BOB, CAT]) w.ask(door[i]); w.until(() => w.done.length === 3, 3); w.tick(.02);
  step('Ann, Bob and Cat send. The kernel reads all three doors itself and fills the done tray.', [D, 'hear(&doors[door].t', 'hear'], { sound: 'ride', key: true });
  w.until(() => w.orders.length === 3, 3); w.tick(.02); step('The worker writes three answers into the order tray. That takes no walk.', [D, 'if (doors[door].t.done) order_write(door);', 'order_write'], { key: true });
  w.until(() => !w.waiting().length, 10); w.tick(2); const walks = w.total - before;
  step(`${walks} walks: one hands in all three answers, and one goes back to sleep. v2 needed 10 for this.`, [L, 'walk_enter();', 'walk_enter'], {
    sound: 'hit', key: true, gold: 'walks', ask: { text: 'Three answers lie ready as orders. **How many walks until all are sent and the worker sleeps?**', options: [['About 10', 10], ['6', 6], ['2', 2]], truth: walks } });
  step('Linux calls this **io_uring**. This lab has not run it: it was written on a system without Linux.', [E, 'IORING_ENTER_GETEVENTS', 'IORING_ENTER_GETEVENTS'], {});
  return { steps, end: { say: '<b>Nobody is waited for, and one walk carries many orders.</b> Now break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
