/* v1: three segments to say hello, so that both know the first number of the other. From then on every byte
   has a number, and the receiver can say which one it needs next. Nobody sends anything twice yet. */
#include "tcp.h"

/* 1: the segment belonged to the hello, and there is nothing more to do with it */
int v1_hello(struct tcpl *c, const struct tcpl_seg *s, struct tcpl_out *out)
{
    if (c->state == TCPL_LISTEN && s->flags == TCPL_SYN) {
        c->rcv = c->read = s->seq + 1;          /* their numbers start here */
        c->peer_window = s->window;
        c->nxt = c->iss + 1;
        c->state = TCPL_SYN_RCVD;
        struct tcpl_seg *yes = tcpl_add(c, out, TCPL_SYN | TCPL_ACK);
        yes->seq = c->iss;                      /* and mine start here */
    } else if (c->state == TCPL_SYN_SENT && s->flags == (TCPL_SYN | TCPL_ACK) && s->ack == c->nxt) {
        c->rcv = c->read = s->seq + 1;
        c->peer_window = s->window;
        c->una = s->ack;
        c->state = TCPL_OPEN;
        tcpl_ack(c, out);                       /* the third one: heard you */
        return 0;
    } else if (c->state == TCPL_SYN_RCVD && (s->flags & TCPL_ACK) && s->ack == c->nxt) {
        c->una = s->ack;
        c->state = TCPL_OPEN;
        return 0;
    }
    return 1;
}

/* only the next one counts. Everything else is thrown away */
void v1_data(struct tcpl *c, const struct tcpl_seg *s, struct tcpl_out *out)
{
    if (s->seq == c->rcv && s->len <= tcpl_room(c)) {
        for (uint32_t i = 0; i < s->len; i++)
            c->rbuf[c->rcv++ % TCPL_BUF] = s->data[i];
    }
    tcpl_ack(c, out);                           /* "next I need rcv" */
}

/* new bytes leave while no more than `limit` of them are on the way */
void v1_send(struct tcpl *c, uint32_t limit, struct tcpl_out *out)
{
    while (before(c->nxt, c->end)) {
        uint32_t flight = c->nxt - c->una;
        uint32_t len = c->end - c->nxt < TCPL_MSS ? c->end - c->nxt : TCPL_MSS;
        if (flight + len > limit && flight > 0)
            break;                              /* one may always go: it asks again */
        struct tcpl_seg *s = tcpl_add(c, out, TCPL_ACK);
        s->seq = c->nxt;                        /* the number of its first byte */
        tcpl_fill(c, c->nxt, s);
        c->nxt += s->len;
    }
}
