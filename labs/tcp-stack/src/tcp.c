/* One end of a connection: what the program calls, and which version does what with a segment. */
#include <string.h>
#include "tcp.h"

/* what I can still take: my offer, or less when my program does not read */
uint32_t tcpl_room(const struct tcpl *c)
{
    uint32_t free = TCPL_BUF - (c->rcv - c->fin_in - c->read);
    return free < c->window ? free : c->window;
}

/* a new segment in the box. Every one says what I need next and how much I take */
struct tcpl_seg *tcpl_add(const struct tcpl *c, struct tcpl_out *out, uint8_t flags)
{
    static struct tcpl_seg full;                /* a full box: like a lost one */
    int max = (int)(sizeof out->seg / sizeof out->seg[0]);
    struct tcpl_seg *s = out->n < max ? &out->seg[out->n++] : &full;
    memset(s, 0, sizeof *s);
    s->flags = flags;
    s->ack = c->rcv;
    s->window = (uint16_t)tcpl_room(c);
    return s;
}

/* the bytes that belong to the numbers from seq on, one segment of them at most */
void tcpl_fill(const struct tcpl *c, uint32_t seq, struct tcpl_seg *s)
{
    uint32_t len = c->end - seq < TCPL_MSS ? c->end - seq : TCPL_MSS;
    for (uint32_t i = 0; i < len; i++)
        s->data[i] = c->sbuf[(seq + i) % TCPL_BUF];
    s->len = (uint16_t)len;
}

/* an answer without bytes: "next I need ..." */
void tcpl_ack(const struct tcpl *c, struct tcpl_out *out)
{
    struct tcpl_seg *s = tcpl_add(c, out, TCPL_ACK);
    s->seq = c->nxt;
}

/* everything below ack has arrived. 1: that was news */
int tcpl_confirm(struct tcpl *c, uint32_t ack)
{
    if (!before(c->una, ack) || before(c->nxt, ack))
        return 0;
    c->una = ack;
    c->timer = 0;                               /* it starts again for the rest */
    return 1;
}

void tcpl_init(struct tcpl *c, int version, uint32_t iss, uint32_t window)
{
    memset(c, 0, sizeof *c);
    c->version = version;
    c->iss = c->una = c->nxt = iss;
    c->end = iss + 1;                           /* the hello takes one number */
    c->window = window;
    c->cwnd = TCPL_MSS;
    c->ssthresh = TCPL_BUF;
}

/* something is on the way: a timer runs. Nothing is: it stops */
static void arm(struct tcpl *c, uint64_t now)
{
    if (c->version < 2 || c->state == TCPL_TIME_WAIT)
        return;
    if (c->una == c->nxt)
        c->timer = 0;
    else if (!c->timer)
        c->timer = now + TCPL_RTO;
}

/* whatever may leave now */
static void flush(struct tcpl *c, struct tcpl_out *out)
{
    if (c->state < TCPL_OPEN)
        return;
    if (c->version == 0) {
        v0_send(c, out);
        return;
    }
    v1_send(c, c->version == 3 ? v3_limit(c) : c->peer_window, out);
    if (c->closing && c->nxt == c->end && (c->state == TCPL_OPEN || c->state == TCPL_CLOSE_WAIT)) {
        struct tcpl_seg *s = tcpl_add(c, out, TCPL_FIN | TCPL_ACK);
        s->seq = c->nxt++;                      /* the goodbye takes a number too */
        c->state = c->state == TCPL_OPEN ? TCPL_FIN_WAIT_1 : TCPL_LAST_ACK;
    }
}

void tcpl_listen(struct tcpl *c)
{
    c->state = c->version == 0 ? TCPL_OPEN : TCPL_LISTEN;
}

int tcpl_connect(struct tcpl *c, uint64_t now, struct tcpl_out *out)
{
    if (c->state != TCPL_CLOSED)
        return -1;                              /* open, or still waiting */
    if (c->version == 0) {
        c->state = TCPL_OPEN;
        c->una = c->nxt = c->end;
    } else {
        c->state = TCPL_SYN_SENT;
        struct tcpl_seg *s = tcpl_add(c, out, TCPL_SYN);
        s->seq = c->iss;
        c->nxt = c->iss + 1;
        arm(c, now);
    }
    return 0;
}

int tcpl_write(struct tcpl *c, const void *bytes, int len, uint64_t now, struct tcpl_out *out)
{
    int room = TCPL_BUF - (int)(c->end - c->una) - 1;
    int n = len < room ? len : (room < 0 ? 0 : room);
    for (int i = 0; i < n; i++)
        c->sbuf[c->end++ % TCPL_BUF] = ((const uint8_t *)bytes)[i];
    flush(c, out);
    arm(c, now);
    return n;
}

int tcpl_read(struct tcpl *c, void *bytes, int max)
{
    int n = (int)(c->rcv - c->fin_in - c->read);
    if (n > max)
        n = max;
    for (int i = 0; i < n; i++)
        ((uint8_t *)bytes)[i] = c->rbuf[c->read++ % TCPL_BUF];
    return n;
}

void tcpl_close(struct tcpl *c, uint64_t now, struct tcpl_out *out)
{
    if (c->version == 0) {
        c->state = TCPL_CLOSED;
        return;
    }
    c->closing = 1;
    flush(c, out);
    arm(c, now);
}

/* both goodbyes are through, and I said mine first */
static void last(struct tcpl *c, uint64_t now)
{
    if (c->version >= 2) {
        v2_wait(c, now);
    } else {
        c->state = TCPL_CLOSED;
    }
}

static void goodbye(struct tcpl *c, const struct tcpl_seg *s, uint64_t now, struct tcpl_out *out)
{
    if (c->closing && c->una == c->end + 1) {   /* they have my goodbye */
        if (c->state == TCPL_FIN_WAIT_1)
            c->state = TCPL_FIN_WAIT_2;
        else if (c->state == TCPL_CLOSING)
            last(c, now);
        else if (c->state == TCPL_LAST_ACK)
            c->state = TCPL_CLOSED, c->timer = 0;
    }
    if (!(s->flags & TCPL_FIN))
        return;
    if (c->fin_in && s->seq + s->len + 1 == c->rcv) {
        tcpl_ack(c, out);                       /* again: my answer was lost */
        if (c->state == TCPL_TIME_WAIT)
            c->timer = now + TCPL_WAIT;         /* so the waiting starts again */
        return;
    }
    if (s->seq + s->len != c->rcv)
        return;                                 /* bytes before it are missing */
    c->rcv++;
    c->fin_in = 1;
    tcpl_ack(c, out);
    if (c->state == TCPL_OPEN)
        c->state = TCPL_CLOSE_WAIT;
    else if (c->state == TCPL_FIN_WAIT_1)
        c->state = TCPL_CLOSING;
    else if (c->state == TCPL_FIN_WAIT_2)
        last(c, now);
}

void tcpl_input(struct tcpl *c, const struct tcpl_seg *s, uint64_t now, struct tcpl_out *out)
{
    if (c->state == TCPL_CLOSED)
        return;                                 /* nobody is here */
    if (c->version == 0) {
        v0_input(c, s);
        return;
    }
    if (c->state < TCPL_OPEN) {
        if (v1_hello(c, s, out)) {
            arm(c, now);
            return;
        }
    } else if (s->flags & TCPL_SYN) {           /* their hello again */
        tcpl_ack(c, out);
        return;
    }
    if (s->flags & TCPL_SYN) {                  /* open now: the first bytes may leave */
        flush(c, out);
        arm(c, now);
        return;
    }
    c->peer_window = s->window;
    if (s->flags & TCPL_ACK) {
        if (c->version == 3)
            v3_answer(c, s, out);
        else
            tcpl_confirm(c, s->ack);
    }
    if (s->len) {
        if (c->version == 1)
            v1_data(c, s, out);
        else
            v2_data(c, s, out);
    }
    goodbye(c, s, now, out);
    flush(c, out);
    arm(c, now);
}

void tcpl_tick(struct tcpl *c, uint64_t now, struct tcpl_out *out)
{
    if (c->version < 2)
        return;                                 /* no timer, nothing comes again */
    v2_tick(c, now, out);
    arm(c, now);
}
