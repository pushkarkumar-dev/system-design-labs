/* A network of our own between two ends: it delays, loses, doubles and mixes up. Everything in it comes from
   a seed or from a list, so a run can be repeated. End 0 opens the connection, end 1 listens. */
#ifndef WIRE_H
#define WIRE_H

#include "tcp.h"

#define WIRE_STEP 10        /* ms between two looks at the clock */
#define WIRE_DELAY 100      /* ms one way */

enum fate { ARRIVES, LOST, LATE, COPIED };

struct packet { uint64_t at; int to; struct tcpl_seg seg; };

struct fault { int from, nth; enum fate fate; };    /* the nth segment that this end sends */

struct pair {
    struct tcpl end[2];
    struct packet way[1024];
    int ways;
    uint64_t now;
    int loss, copies, jitter;               /* percent, percent, ms */
    uint32_t seed;
    struct fault fault[8];
    int faults, sent[2];
    uint8_t got[1 << 16];                   /* what end 1 has read */
    int ngot, reads;                        /* reads = 0: its program is busy */
    void (*seen)(struct pair *p, int from, const struct tcpl_seg *s, enum fate fate, void *arg);
    void *arg;
};

void pair_init(struct pair *p, int version, uint32_t first0, uint32_t first1);
void pair_send(struct pair *p, int from, struct tcpl_out *out);
void pair_open(struct pair *p);                     /* listen, and say hello */
void pair_write(struct pair *p, const void *bytes, int len);
void pair_close(struct pair *p, int end);
void pair_step(struct pair *p);                     /* WIRE_STEP ms */

#endif
