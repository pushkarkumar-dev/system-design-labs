/* Ana sends Ben eight words over a network that loses one of them. Every segment is printed.
   ./build/demo [version 0..3] [which word gets lost, 1..8, or 0 for none] */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "wire.h"

static void seen(struct pair *p, int from, const struct tcpl_seg *s, enum fate fate, void *arg)
{
    (void)arg;
    char what[64];
    if (s->flags & TCPL_SYN)
        snprintf(what, sizeof what, s->flags & TCPL_ACK ? "hello back, I start at %u" : "hello, I start at %u", (unsigned)s->seq);
    else if (s->len && p->end[0].version == 0)
        snprintf(what, sizeof what, "\"%.10s\"", (const char *)s->data);
    else if (s->len)
        snprintf(what, sizeof what, "%u  \"%.10s\"", (unsigned)s->seq, (const char *)s->data);
    else
        snprintf(what, sizeof what, "next I need %u", (unsigned)s->ack);
    printf("%5u ms  %s  %-28s%s\n", (unsigned)p->now, from ? "Ben to Ana" : "Ana to Ben", what, fate == LOST ? "  (lost)" : "");
}

int main(int argc, char **argv)
{
    static struct pair p;
    static const char *word[8] = { "Ben", "do", "not", "cut", "the", "red", "wire", "now" };
    int version = argc > 1 ? atoi(argv[1]) : 2, lost = argc > 2 ? atoi(argv[2]) : 3;
    if (version < 0 || version > 3)
        version = 2;

    char text[8 * TCPL_MSS] = { 0 };
    for (int i = 0; i < 8; i++)
        snprintf(text + i * TCPL_MSS, TCPL_MSS, "%s", word[i]);

    pair_init(&p, version, 99, 499);
    p.seen = seen;
    if (lost > 0 && lost <= 8)
        p.fault[p.faults++] = (struct fault){ 0, lost + (version ? 2 : 0), LOST };
    pair_open(&p);
    pair_write(&p, text, sizeof text);
    while (p.now < 3000)
        pair_step(&p);

    printf("\nBen reads:");
    for (int i = 0; i < p.ngot; i += TCPL_MSS)
        printf(" %.10s", (const char *)p.got + i);
    printf("\n");
    return 0;
}
