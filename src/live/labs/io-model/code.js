/* Which lines of the lab the page shows. They are read from the C files when the site is built (src/lib/live/code.mjs).
   `after` says where to start, each entry of `lines` is a piece of exactly one line, in order. */
export const CODE = {
  'v0-main': { file: 'src/v0_blocking.c', after: 'int main(', lines: ['for (;;) {', 'int door = walk_accept(front);', 'if (door >= 0)', 'serve(door);'] },
  'v0-serve': { file: 'src/v0_blocking.c', after: 'static void serve(', lines: ['while (!t.done && (n = walk_read(', 'hear(&t, part, n);', 'walk_write(door, out + sent', 'close(door);'] },
  'v1-main': { file: 'src/v1_threaded.c', after: 'int main(', lines: ['pthread_attr_setstacksize(', 'int door = walk_accept(front);', 'pthread_create(&worker', 'pthread_detach(worker);'] },
  'v1-serve': { file: 'src/v1_threaded.c', after: 'static void *serve(', lines: ['while (!t.done && (n = walk_read(', 'hear(&t, part, n);', 'walk_write(door, out + sent', 'close(door);'] },
  'v2-main': { file: 'src/v2_ready.c', after: 'int main(', lines: ['walks.waits++;', 'int n = ready_wait(q, list, 64);', 'for (int i = 0; i < n; i++) {', 'else on_ring(q, door);'] },
  'v2-ring': { file: 'src/v2_ready.c', after: 'static void on_ring(', lines: ['while ((n = walk_read(door, part, PART)) > 0)', 'hear(&d->t, part, n);', 'if (d->t.done)', 'send_rest(q, door);'] },
  'v2-send': { file: 'src/v2_ready.c', after: 'static void send_rest(', lines: ['while (d->sent < len) {', 'walk_write(door, out + d->sent', 'if (n < 0 && errno == EAGAIN) {', 'ready_watch_write(q, door);', 'return;', 'd->sent += (size_t)n;'] },
  'v3-loop': { file: 'src/v3_io_uring.c', after: 'int main(', lines: ['walk_enter();', 'while (head != load(ring.cq_tail)) {', 'finished((int)'] },
  'v3-enter': { file: 'src/v3_io_uring.c', after: 'static void walk_enter(', lines: ['walks.waits++;', 'syscall(__NR_io_uring_enter', 'IORING_ENTER_GETEVENTS'] },
  'v3-order': { file: 'src/v3_io_uring.c', after: 'static void order(int kind', lines: ['struct io_uring_sqe *e = &ring.orders[i];', 'e->fd = door;', 'e->user_data', 'store(ring.sq_tail, tail + 1);'] },
  'v3-done': { file: 'src/v3_io_uring.c', after: 'static void finished(', lines: ['hear(&doors[door].t', 'if (doors[door].t.done) order_write(door);', 'else order_read(door);'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-main', 'Let one client in'], ['v0-serve', 'Stay until that client is done']],
  [['v1-main', 'A new worker for every door'], ['v1-serve', 'Each worker waits at its own door']],
  [['v2-main', 'Which doors have rung?'], ['v2-ring', 'Read until the door is empty'], ['v2-send', 'Send what fits, ask for the rest']],
  [['v3-loop', 'One walk, then the done tray'], ['v3-enter', 'The only walk'], ['v3-order', 'Write an order, without a walk'], ['v3-done', 'What a finished order leads to']],
];
