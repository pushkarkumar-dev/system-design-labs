/* v0: only packets. The bytes are cut into pieces and sent. No numbers, no answers, no memory of what left.
   What gets lost stays lost, and the other side takes the pieces in the order in which they come. */
#include "tcp.h"

void v0_send(struct tcpl *c, struct tcpl_out *out)
{
    while (before(c->nxt, c->end)) {
        struct tcpl_seg *s = tcpl_add(c, out, 0);
        tcpl_fill(c, c->nxt, s);
        c->nxt += s->len;
        c->una = c->nxt;                        /* gone, and forgotten */
    }
}

void v0_input(struct tcpl *c, const struct tcpl_seg *s)
{
    for (uint32_t i = 0; i < s->len && tcpl_room(c) > 0; i++)
        c->rbuf[c->rcv++ % TCPL_BUF] = s->data[i];  /* whatever comes is next */
}
