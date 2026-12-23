/* v2: what is not confirmed comes again. The sender keeps every byte until an answer covers it, and a timer
   runs while something is on the way. The receiver keeps early segments, and reads nothing twice. */
#include "tcp.h"

/* early ones wait until the hole before them is filled */
void v2_data(struct tcpl *c, const struct tcpl_seg *s, struct tcpl_out *out)
{
    uint32_t room = tcpl_room(c);
    for (uint32_t i = 0; i < s->len; i++) {
        uint32_t n = s->seq + i;
        if (before(n, c->rcv) || n - c->rcv >= room)
            continue;                           /* had it already, or no room */
        c->rbuf[n % TCPL_BUF] = s->data[i];
        c->have[n % TCPL_BUF] = 1;
    }
    while (c->have[c->rcv % TCPL_BUF]) {        /* the hole is closed: go on */
        c->have[c->rcv % TCPL_BUF] = 0;
        c->rcv++;
    }
    tcpl_ack(c, out);
}

/* the oldest bytes that nobody confirmed leave again */
void v2_resend(struct tcpl *c, struct tcpl_out *out)
{
    struct tcpl_seg *s = tcpl_add(c, out, TCPL_ACK);
    tcpl_fill(c, c->una, s);
    s->seq = c->una;                            /* under their own number */
}

/* no answer in time: whatever is oldest is sent again */
void v2_tick(struct tcpl *c, uint64_t now, struct tcpl_out *out)
{
    if (!c->timer || now < c->timer)
        return;
    c->timer = 0;
    if (c->state == TCPL_TIME_WAIT) {
        c->state = TCPL_CLOSED;                 /* now nothing old can be left */
    } else if (c->state == TCPL_SYN_SENT || c->state == TCPL_SYN_RCVD) {
        uint8_t flags = c->state == TCPL_SYN_SENT ? TCPL_SYN : TCPL_SYN | TCPL_ACK;
        struct tcpl_seg *s = tcpl_add(c, out, flags);
        s->seq = c->iss;
    } else if (c->closing && c->una == c->end) {
        if (++c->tries > 8) {
            c->state = TCPL_CLOSED;             /* nobody is there any more: give up */
            return;
        }
        struct tcpl_seg *s = tcpl_add(c, out, TCPL_FIN | TCPL_ACK);
        s->seq = c->end;
    } else if (c->una != c->nxt) {
        if (c->version == 3)
            v3_timeout(c);
        v2_resend(c, out);
    }
}

/* the side that closed first stays a while: an old segment may still be on its way */
void v2_wait(struct tcpl *c, uint64_t now)
{
    c->state = TCPL_TIME_WAIT;
    c->timer = now + TCPL_WAIT;
}
