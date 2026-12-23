/* v3: the answers themselves tell that something is lost, and the network decides how fast we send.
   cwnd is the sender's own limit: it grows with every answer, and it is halved after a loss. */
#include "tcp.h"

/* how much may be on the way: never more than the other side takes */
uint32_t v3_limit(const struct tcpl *c)
{
    return c->cwnd < c->peer_window ? c->cwnd : c->peer_window;
}

/* a loss: take it as a sign that the network is full */
static void halve(struct tcpl *c)
{
    uint32_t half = (c->nxt - c->una) / 2;
    c->ssthresh = half > 2 * TCPL_MSS ? half : 2 * TCPL_MSS;
    c->cwnd = c->ssthresh;
}

/* a confirmed segment: room for more */
static void grow(struct tcpl *c)
{
    if (c->cwnd < c->ssthresh)
        c->cwnd += TCPL_MSS;                    /* at first: double each round */
    else
        c->cwnd += TCPL_MSS * TCPL_MSS / c->cwnd;   /* later: one more a round */
    if (c->cwnd > c->peer_window)
        c->cwnd = c->peer_window;               /* no use beyond that */
}

void v3_answer(struct tcpl *c, const struct tcpl_seg *s, struct tcpl_out *out)
{
    if (s->ack == c->una && c->una != c->nxt && s->len == 0 && !(s->flags & TCPL_FIN)) {
        if (++c->same == 3) {                   /* three equal answers: lost */
            halve(c);
            v2_resend(c, out);                  /* at once, not after the timer */
            c->timer = 0;                       /* and the timer starts again */
        }
    } else if (tcpl_confirm(c, s->ack)) {
        c->same = 0;
        grow(c);
    }
}

/* not even equal answers come back: start again from one segment */
void v3_timeout(struct tcpl *c)
{
    halve(c);
    c->cwnd = TCPL_MSS;
    c->same = 0;
}
