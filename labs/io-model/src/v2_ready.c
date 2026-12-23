/* v2: one worker and a short list.

   The worker never waits at a door. It asks the kernel which doors have rung (ready.h: epoll or kqueue) and goes only to
   those. A door rings once for what arrives, so the worker reads until the door is empty. The price: every read and
   every write is still a walk to the kernel of its own. */
#include "common.h"
#include "ready.h"

#define DOORS 16384

static struct door { struct talk t; size_t sent; int open; } doors[DOORS];

static void hang_up(int door) {
    doors[door].open = 0;
    close(door);
}

/* sends what is left of the answer, as much as the door takes now */
static void send_rest(int q, int door) {
    struct door *d = &doors[door];
    size_t len;
    const char *out = answer_for(&d->t, &len);
    while (d->sent < len) {
        ssize_t n = walk_write(door, out + d->sent, len - d->sent);
        if (n < 0 && errno == EAGAIN) {
            ready_watch_write(q, door);
            return;
        }
        if (n <= 0) break;
        d->sent += (size_t)n;
    }
    if (d->sent == len) walks.answered++;
    hang_up(door);
}

static void on_ring(int q, int door) {
    struct door *d = &doors[door];
    char part[PART];
    ssize_t n;
    while ((n = walk_read(door, part, PART)) > 0)
        hear(&d->t, part, n);
    if (d->t.done)
        send_rest(q, door);
    else if (n == 0 || (n < 0 && errno != EAGAIN))
        hang_up(door);
}

/* lets in everybody who is waiting at the front door */
static void let_in(int q, int front) {
    int door;
    while ((door = walk_accept(front)) >= 0) {
        if (door >= DOORS) { close(door); continue; }
        never_wait(door);
        doors[door] = (struct door){ .open = 1 };
        ready_watch(q, door);
    }
}

int main(int argc, char **argv) {
    int front = serve_open(argc, argv, "v2, a short list");
    int q = ready_new();
    never_wait(front);
    ready_watch(q, front);
    struct rung list[64];
    for (;;) {
        walks.waits++;
        int n = ready_wait(q, list, 64);
        for (int i = 0; i < n; i++) {
            int door = list[i].door;
            if (door == front) let_in(q, front);
            else if (!doors[door].open) continue;
            else if (list[i].writable) send_rest(q, door);
            else on_ring(q, door);
        }
    }
}
