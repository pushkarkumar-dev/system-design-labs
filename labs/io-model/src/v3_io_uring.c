/* v3: two trays. Linux only (5.6 or newer), with the system calls themselves and no library.

   The worker does not read or write any more. It puts orders into one tray (the submission queue) and takes finished
   work out of another (the completion queue). Both trays are memory that the program shares with the kernel. One walk,
   io_uring_enter, hands in all new orders and sleeps until something is finished.

   This file has not been run: it was written on a system without Linux. */
#include <linux/io_uring.h>
#include <stdint.h>
#include <sys/mman.h>
#include <sys/syscall.h>
#include "common.h"

#define DOORS 1024
#define TRAY 256

enum { ACCEPT, READ, WRITE };

static struct door { struct talk t; size_t sent; char part[PART]; } doors[DOORS];

static struct {
    int fd;
    unsigned *sq_head, *sq_tail, *sq_mask, *sq_array, *cq_head, *cq_tail, *cq_mask;
    struct io_uring_sqe *orders;
    struct io_uring_cqe *finished;
} ring;

/* the two trays are shared with the kernel: read and write their ends in order */
static unsigned load(const unsigned *end) { return __atomic_load_n(end, __ATOMIC_ACQUIRE); }
static void store(unsigned *end, unsigned value) { __atomic_store_n(end, value, __ATOMIC_RELEASE); }

static void ring_open(void) {
    struct io_uring_params p = {0};
    ring.fd = (int)syscall(__NR_io_uring_setup, TRAY, &p);
    if (ring.fd < 0) { perror("io_uring_setup"); exit(1); }
    size_t sq_len = p.sq_off.array + p.sq_entries * sizeof(unsigned);
    size_t cq_len = p.cq_off.cqes + p.cq_entries * sizeof(struct io_uring_cqe);
    char *sq = mmap(NULL, sq_len, PROT_READ | PROT_WRITE, MAP_SHARED, ring.fd, IORING_OFF_SQ_RING);
    char *cq = mmap(NULL, cq_len, PROT_READ | PROT_WRITE, MAP_SHARED, ring.fd, IORING_OFF_CQ_RING);
    ring.orders = mmap(NULL, p.sq_entries * sizeof(struct io_uring_sqe), PROT_READ | PROT_WRITE,
                       MAP_SHARED, ring.fd, IORING_OFF_SQES);
    if (sq == MAP_FAILED || cq == MAP_FAILED || ring.orders == MAP_FAILED) { perror("mmap"); exit(1); }
    ring.sq_head = (unsigned *)(sq + p.sq_off.head);
    ring.sq_tail = (unsigned *)(sq + p.sq_off.tail);
    ring.sq_mask = (unsigned *)(sq + p.sq_off.ring_mask);
    ring.sq_array = (unsigned *)(sq + p.sq_off.array);
    ring.cq_head = (unsigned *)(cq + p.cq_off.head);
    ring.cq_tail = (unsigned *)(cq + p.cq_off.tail);
    ring.cq_mask = (unsigned *)(cq + p.cq_off.ring_mask);
    ring.finished = (struct io_uring_cqe *)(cq + p.cq_off.cqes);
}

/* hands in every order in the tray, and sleeps until at least one is finished */
static void walk_enter(void) {
    unsigned waiting = *ring.sq_tail - load(ring.sq_head);
    walks.waits++;
    syscall(__NR_io_uring_enter, ring.fd, waiting,
            1, IORING_ENTER_GETEVENTS, NULL, 0);
}

/* writes one order into the tray. No walk to the kernel, unless the tray is full */
static void order(int kind, int door, const void *buffer, size_t len) {
    unsigned tail = *ring.sq_tail;
    if (tail - load(ring.sq_head) > *ring.sq_mask)
        walk_enter();
    unsigned i = tail & *ring.sq_mask;
    struct io_uring_sqe *e = &ring.orders[i];
    memset(e, 0, sizeof *e);
    e->opcode = kind == ACCEPT ? IORING_OP_ACCEPT : kind == READ ? IORING_OP_RECV : IORING_OP_SEND;
    e->fd = door;
    e->addr = (uintptr_t)buffer;
    e->len = (unsigned)len;
    e->user_data = (uint64_t)door << 8 | (uint64_t)kind;
    ring.sq_array[i] = i;
    store(ring.sq_tail, tail + 1);
}

static void order_read(int door) { order(READ, door, doors[door].part, PART); }

static void order_write(int door) {
    struct door *d = &doors[door];
    size_t len;
    const char *out = answer_for(&d->t, &len);
    order(WRITE, door, out + d->sent, len - d->sent);
}

/* one piece of finished work: what comes next for this door */
static void finished(int kind, int door, int result, int front) {
    if (kind == ACCEPT) {
        order(ACCEPT, front, NULL, 0);
        if (result < 0) return;
        if (result >= DOORS) { close(result); return; }
        doors[result] = (struct door){0};
        order_read(result);
    } else if (result <= 0) {
        close(door);
    } else if (kind == READ) {
        hear(&doors[door].t, doors[door].part, result);
        if (doors[door].t.done) order_write(door);
        else order_read(door);
    } else {
        struct door *d = &doors[door];
        size_t len;
        answer_for(&d->t, &len);
        d->sent += (size_t)result;
        if (d->sent < len) order_write(door);
        else { walks.answered++; close(door); }
    }
}

int main(int argc, char **argv) {
    int front = serve_open(argc, argv, "v3, two trays");
    ring_open();
    order(ACCEPT, front, NULL, 0);
    for (;;) {
        walk_enter();
        unsigned head = *ring.cq_head;
        while (head != load(ring.cq_tail)) {
            struct io_uring_cqe *c = &ring.finished[head & *ring.cq_mask];
            finished((int)(c->user_data & 255), (int)(c->user_data >> 8), c->res, front);
            store(ring.cq_head, ++head);
        }
    }
}
