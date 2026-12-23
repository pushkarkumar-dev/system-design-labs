/* Does the page do what this code does? page_cases.txt is written by the page's own simulation
   (node tools/labs_check.mjs tcp-stack --write). Each line: a network with some faults, then "=>", then what
   happened. This program runs the same network and has to get the same line. */
#include <stdio.h>
#include <string.h>
#include "../src/wire.h"

static struct pair p;
static char asks[2000];
static int data_sent;

static void seen(struct pair *q, int from, const struct tcpl_seg *s, enum fate fate, void *arg)
{
    (void)q, (void)fate, (void)arg;
    if (from == 0 && s->len)
        data_sent++;
    if (from == 1 && (s->flags & TCPL_ACK) && !(s->flags & TCPL_SYN) && strlen(asks) < sizeof asks - 16)
        snprintf(asks + strlen(asks), 16, "%s%u", *asks ? "," : "", (unsigned)s->ack);
}

/* case: "v2 blocks=8 lose:c5 late:s2" */
static void play(const char *head, char *line, size_t size)
{
    int version = 0, blocks = 0, at = 0;
    if (sscanf(head, "v%d blocks=%d%n", &version, &blocks, &at) != 2)
        return;
    pair_init(&p, version, 99, 499);
    p.seen = seen;
    char what[8], who;
    int nth, used;
    for (const char *f = head + at; sscanf(f, " %4[a-z]:%c%d%n", what, &who, &nth, &used) == 3; f += used) {
        enum fate fate = !strcmp(what, "lose") ? LOST : !strcmp(what, "late") ? LATE : COPIED;
        p.fault[p.faults++] = (struct fault){ who == 's', nth, fate };
    }
    static uint8_t text[4096];
    for (int i = 0; i < blocks * TCPL_MSS; i++)
        text[i] = (uint8_t)('a' + i / TCPL_MSS);
    *asks = 0;
    data_sent = 0;
    pair_open(&p);
    pair_write(&p, text, blocks * TCPL_MSS);
    int done = 0;
    while (p.now < 5000) {
        pair_step(&p);
        if (!done && p.ngot >= blocks * TCPL_MSS)
            done = (int)p.now;
    }
    char got[64] = "", when[16] = "never";
    for (int i = 0; i * TCPL_MSS < p.ngot && i < 40; i++)
        got[i] = (char)p.got[i * TCPL_MSS];
    if (done)
        snprintf(when, sizeof when, "%d", done);
    snprintf(line, size, "%s => sent=%d done=%s got=%s asks=%s", head, data_sent, when, *got ? got : "-", *asks ? asks : "-");
}

int main(int argc, char **argv)
{
    FILE *f = fopen(argc > 1 ? argv[1] : "tests/page_cases.txt", "r");
    if (!f) {
        puts("FAIL the page: no page_cases.txt");
        return 1;
    }
    char want[3000], head[200], now[3000];
    int cases = 0, wrong = 0;
    while (fgets(want, sizeof want, f)) {
        want[strcspn(want, "\n")] = 0;
        char *arrow = strstr(want, " => ");
        if (*want == '#' || !arrow || arrow - want >= (int)sizeof head)
            continue;
        snprintf(head, sizeof head, "%.*s", (int)(arrow - want), want);
        *now = 0;
        play(head, now, sizeof now);
        cases++;
        if (strcmp(now, want)) {
            wrong++;
            printf("  page: %s\n  code: %s\n", want, now);
        }
    }
    fclose(f);
    printf("%s the page and the code agree in %d of %d cases\n", wrong || !cases ? "FAIL" : "ok  ", cases - wrong, cases);
    return wrong || !cases;
}
