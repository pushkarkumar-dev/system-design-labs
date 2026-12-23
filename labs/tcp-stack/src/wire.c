#include <string.h>
#include "wire.h"

static uint32_t dice(struct pair *p, uint32_t n)
{
    p->seed ^= p->seed << 13;
    p->seed ^= p->seed >> 17;
    p->seed ^= p->seed << 5;
    return n ? p->seed % n : 0;
}

void pair_init(struct pair *p, int version, uint32_t first0, uint32_t first1)
{
    memset(p, 0, sizeof *p);
    tcpl_init(&p->end[0], version, first0, 8 * TCPL_MSS);
    tcpl_init(&p->end[1], version, first1, 8 * TCPL_MSS);
    p->seed = 1;
    p->reads = 1;
}

static void put(struct pair *p, int to, const struct tcpl_seg *s, uint64_t after)
{
    if (p->ways < (int)(sizeof p->way / sizeof p->way[0]))
        p->way[p->ways++] = (struct packet){ p->now + after, to, *s };
}

void pair_send(struct pair *p, int from, struct tcpl_out *out)
{
    for (int i = 0; i < out->n; i++) {
        const struct tcpl_seg *s = &out->seg[i];
        int nth = ++p->sent[from];
        enum fate fate = ARRIVES;
        for (int f = 0; f < p->faults; f++)
            if (p->fault[f].from == from && p->fault[f].nth == nth)
                fate = p->fault[f].fate;
        if (p->loss && dice(p, 100) < (uint32_t)p->loss)
            fate = LOST;
        if (p->seen)
            p->seen(p, from, s, fate, p->arg);
        if (fate == LOST)
            continue;
        uint64_t after = WIRE_DELAY + (p->jitter ? dice(p, (uint32_t)p->jitter) / 10 * 10 : 0);
        put(p, 1 - from, s, fate == LATE ? after + 150 : after);
        if (fate == COPIED || (p->copies && dice(p, 100) < (uint32_t)p->copies))
            put(p, 1 - from, s, after + 40);
    }
    out->n = 0;
}

void pair_open(struct pair *p)
{
    struct tcpl_out out = { .n = 0 };
    tcpl_listen(&p->end[1]);
    if (tcpl_connect(&p->end[0], p->now, &out) == 0)
        pair_send(p, 0, &out);
}

void pair_write(struct pair *p, const void *bytes, int len)
{
    struct tcpl_out out = { .n = 0 };
    tcpl_write(&p->end[0], bytes, len, p->now, &out);
    pair_send(p, 0, &out);
}

void pair_close(struct pair *p, int end)
{
    struct tcpl_out out = { .n = 0 };
    tcpl_close(&p->end[end], p->now, &out);
    pair_send(p, end, &out);
}

static void read_all(struct pair *p)
{
    if (p->reads)
        p->ngot += tcpl_read(&p->end[1], p->got + p->ngot, (int)sizeof p->got - p->ngot);
}

void pair_step(struct pair *p)
{
    struct tcpl_out out = { .n = 0 };
    p->now += WIRE_STEP;
    for (;;) {                          /* what is due arrives, in the order of its time */
        int next = -1;
        for (int i = 0; i < p->ways; i++)
            if (p->way[i].at <= p->now && (next < 0 || p->way[i].at < p->way[next].at))
                next = i;
        if (next < 0)
            break;
        struct packet a = p->way[next];
        memmove(&p->way[next], &p->way[next + 1], (size_t)(--p->ways - next) * sizeof a);
        tcpl_input(&p->end[a.to], &a.seg, p->now, &out);
        pair_send(p, a.to, &out);
        read_all(p);
    }
    for (int e = 0; e < 2; e++) {
        tcpl_tick(&p->end[e], p->now, &out);
        pair_send(p, e, &out);
    }
    read_all(p);
}
