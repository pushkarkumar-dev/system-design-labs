/* The tests: two ends and the network of wire.c. Each prints one line. The program ends with an error
   when one of them fails. */
#include <stdio.h>
#include <string.h>
#include "../src/wire.h"

static int failed, broken;
#define CHECK(x) do { if (!(x)) { printf("    line %d: %s\n", __LINE__, #x); broken = 1; } } while (0)
#define TEST(name) static void name(void)
#define RUN(name, words) do { broken = 0; name(); failed += broken; printf("%s %s\n", broken ? "FAIL" : "ok  ", words); } while (0)

static struct pair p;
static uint8_t text[20000];

static void run(int ms) { for (int t = 0; t < ms; t += WIRE_STEP) pair_step(&p); }

/* opens a connection and writes `len` bytes into it */
static void start(int version, uint32_t first0, uint32_t first1, int len)
{
    pair_init(&p, version, first0, first1);
    pair_open(&p);
    pair_write(&p, text, len);
}

static void script(int from, int nth, enum fate fate) { p.fault[p.faults++] = (struct fault){ from, nth, fate }; }

/* a connection of `version` with 800 bytes. The third data segment is the 5th one that end 0 sends */
static void third_lost(int version)
{
    pair_init(&p, version, 99, 499);
    script(0, version ? 5 : 3, LOST);
    pair_open(&p);
    pair_write(&p, text, 800);
}

/* 1: the bytes came complete and in order, in 200 bad networks */
static int survives(int version, int loss, int copies, int jitter, uint32_t first)
{
    for (uint32_t seed = 1; seed <= 200; seed++) {
        pair_init(&p, version, first, first + 7);
        p.seed = seed * 2654435761u;
        p.loss = loss, p.copies = copies, p.jitter = jitter;
        pair_open(&p);
        int written = 0, len = 3000;
        for (int t = 0; t < 200000 && p.ngot < len; t += WIRE_STEP) {
            if (written < len && written - p.ngot < 2000) {
                int n = len - written < 700 ? len - written : 700;
                pair_write(&p, text + written, n);
                written += n;
            }
            pair_step(&p);
        }
        if (p.ngot != len || memcmp(p.got, text, (size_t)len) != 0) {
            printf("    seed %u: %d of %d bytes\n", seed, p.ngot, len);
            return 0;
        }
        pair_close(&p, 0);
        run(20000);
        pair_close(&p, 1);
        run(40000);
        if (p.end[0].state != TCPL_CLOSED || p.end[1].state != TCPL_CLOSED) {
            printf("    seed %u: still open, states %d and %d\n", seed, p.end[0].state, p.end[1].state);
            return 0;
        }
    }
    return 1;
}

TEST(v0_loses)
{
    third_lost(0);
    run(2000);
    CHECK(p.ngot == 700);
    CHECK(memcmp(p.got + 200, text + 300, 500) == 0);   /* the rest moved up, and nobody can tell */
}

TEST(v0_doubles_and_mixes)
{
    pair_init(&p, 0, 99, 499);
    script(0, 2, COPIED);
    script(0, 5, LATE);
    pair_open(&p);
    pair_write(&p, text, 800);
    run(2000);
    CHECK(p.ngot == 900);                               /* 100 bytes too many */
    CHECK(memcmp(p.got, text, 800) != 0);
}

TEST(v1_both_know)
{
    pair_init(&p, 1, 99, 499);
    pair_open(&p);
    run(100);
    CHECK(p.end[1].state == TCPL_SYN_RCVD && p.end[1].rcv == 100);
    run(100);
    CHECK(p.end[0].state == TCPL_OPEN && p.end[0].rcv == 500);
    run(100);
    CHECK(p.end[1].state == TCPL_OPEN);
    CHECK(p.sent[0] == 2 && p.sent[1] == 1);
}

TEST(v1_hole_stays)
{
    third_lost(1);
    run(10000);
    CHECK(p.ngot == 200);                               /* the early ones were thrown away */
    CHECK(p.end[1].rcv == 300 && p.end[0].una == 300);
    CHECK(p.sent[0] == 2 + 8);                          /* and nothing was sent again */
}

TEST(v1_takes_nothing_twice)
{
    pair_init(&p, 1, 99, 499);
    script(0, 3, COPIED);
    script(0, 6, COPIED);
    pair_open(&p);
    pair_write(&p, text, 800);
    run(2000);
    CHECK(p.ngot == 800 && memcmp(p.got, text, 800) == 0);
}

TEST(v2_hole_closes)
{
    third_lost(2);
    run(500);
    CHECK(p.ngot == 200);
    CHECK(p.end[1].have[(99 + 401) % TCPL_BUF]);        /* 500 waits behind the hole */
    run(500);
    CHECK(p.ngot == 800 && memcmp(p.got, text, 800) == 0);
    CHECK(p.sent[0] == 2 + 8 + 1);                      /* only the lost one came again */
}

TEST(v2_lost_answer_changes_nothing)
{
    pair_init(&p, 2, 99, 499);
    script(1, 3, LOST);
    pair_open(&p);
    pair_write(&p, text, 800);
    run(2000);
    CHECK(p.ngot == 800 && p.sent[0] == 2 + 8);
}

TEST(v2_lost_hello)
{
    for (int n = 0; n < 3; n++) {                       /* SYN, SYN-ACK, ACK */
        pair_init(&p, 2, 99, 499);
        script(n == 1, n == 2 ? 2 : 1, LOST);
        pair_open(&p);
        pair_write(&p, text, 100);
        run(3000);
        CHECK(p.ngot == 100);
        CHECK(p.end[0].state == TCPL_OPEN && p.end[1].state == TCPL_OPEN);
    }
}

TEST(v3_three_equal_answers)
{
    pair_init(&p, 3, 99, 499);
    script(0, 10, LOST);                                /* the block at 800: four or more follow it */
    pair_open(&p);
    pair_write(&p, text, 2000);
    uint32_t widest = 0;
    int resent_at = 0, sent_at = 0;
    for (int t = 0; t < 3000; t += WIRE_STEP) {
        uint32_t before_nxt = p.end[0].nxt;
        int before_sent = p.sent[0];
        pair_step(&p);
        if (!sent_at && p.end[0].nxt >= 900) sent_at = (int)p.now;
        if (!resent_at && sent_at && p.sent[0] > before_sent && p.end[0].nxt == before_nxt) resent_at = (int)p.now;
        if (p.end[0].cwnd > widest) widest = p.end[0].cwnd;
    }
    CHECK(p.ngot == 2000 && memcmp(p.got, text, 2000) == 0);
    CHECK(resent_at > 0 && resent_at - sent_at < TCPL_RTO);     /* long before the timer */
    CHECK(widest > 300 && widest <= 800);
}

TEST(v3_window_limits)
{
    pair_init(&p, 3, 99, 499);
    pair_open(&p);
    pair_write(&p, text, 3000);
    uint32_t far = 100;
    int rounds[3] = { 0 };
    for (int t = 0; t < 2000; t += WIRE_STEP) {
        pair_step(&p);
        uint32_t cwnd = p.end[0].cwnd, flight = p.end[0].nxt - p.end[0].una;
        if (before(far, p.end[0].nxt)) {                /* something new has left */
            CHECK(flight <= cwnd || flight <= TCPL_MSS);
            far = p.end[0].nxt;
        }
        if (p.now == 210) rounds[0] = (int)cwnd;
        if (p.now == 410) rounds[1] = (int)cwnd;
        if (p.now == 610) rounds[2] = (int)cwnd;
    }
    CHECK(rounds[0] == 100 && rounds[1] == 200 && rounds[2] == 400);   /* slow start doubles */
    CHECK(p.ngot == 3000);
}

TEST(v3_halves_and_grows)
{
    pair_init(&p, 3, 99, 499);
    script(0, 20, LOST);
    pair_open(&p);
    pair_write(&p, text, 4000);
    uint32_t top = 0, low = 0, after = 0;
    for (int t = 0; t < 5000; t += WIRE_STEP) {
        pair_step(&p);
        uint32_t cwnd = p.end[0].cwnd;
        if (!low && cwnd < top) low = cwnd;
        else if (!low && cwnd > top) top = cwnd;
        if (low && cwnd > after) after = cwnd;
    }
    CHECK(top == 800 && low == 400);                    /* half of what was on the way */
    CHECK(after > low);                                 /* and it grows again */
    CHECK(p.ngot == 4000);
}

TEST(busy_reader)
{
    pair_init(&p, 2, 99, 499);
    p.reads = 0;
    pair_open(&p);
    pair_write(&p, text, 3000);
    run(2000);
    pair_write(&p, text + 3000, 3000);
    run(5000);
    CHECK(p.end[1].rcv == 100 + TCPL_BUF);              /* the buffer is full */
    p.reads = 1;
    run(5000);
    CHECK(p.ngot == 6000 && memcmp(p.got, text, 6000) == 0);
}

TEST(waits_after_the_end)
{
    struct tcpl_out out = { .n = 0 };
    start(2, 99, 499, 300);
    run(600);
    pair_close(&p, 0);
    run(200);
    pair_close(&p, 1);
    run(300);
    CHECK(p.end[0].state == TCPL_TIME_WAIT && p.end[1].state == TCPL_CLOSED);
    CHECK(tcpl_connect(&p.end[0], p.now, &out) == -1);  /* not yet */
    run(TCPL_WAIT);
    CHECK(tcpl_connect(&p.end[0], p.now, &out) == 0);
}

TEST(last_answer_lost)
{
    start(2, 99, 499, 300);
    run(600);
    pair_close(&p, 0);
    run(200);
    script(0, p.sent[0] + 1, LOST);                     /* the answer to their goodbye */
    pair_close(&p, 1);
    run(3000);
    CHECK(p.end[0].state == TCPL_CLOSED && p.end[1].state == TCPL_CLOSED);
}

/* a copy of an old segment comes back after the next connection has begun, with the same first numbers */
TEST(old_segment)
{
    static struct tcpl_seg old;
    struct tcpl_out out = { .n = 0 };
    start(2, 99, 499, 300);
    run(100);
    CHECK(p.ways == 1);
    run(100);
    for (int i = 0; i < p.ways; i++)
        if (p.way[i].seg.len && p.way[i].seg.seq == 300)
            old = p.way[i].seg;
    CHECK(old.len == 100);
    run(1000);
    pair_close(&p, 0);
    run(200);
    pair_close(&p, 1);
    run(300);
    CHECK(tcpl_connect(&p.end[0], p.now, &out) == -1);  /* the waiting keeps the next one away */
    tcpl_listen(&p.end[1]);
    tcpl_input(&p.end[1], &old, p.now, &out);
    CHECK(out.n == 0 && p.end[1].state == TCPL_LISTEN); /* nobody expects it */
}

TEST(bad_networks_v2) { CHECK(survives(2, 10, 10, 150, 99)); }
TEST(bad_networks_v3) { CHECK(survives(3, 10, 10, 150, 99)); }
TEST(numbers_wrap)    { CHECK(survives(2, 5, 5, 50, 0xFFFFF900u)); CHECK(survives(3, 5, 5, 50, 0xFFFFF900u)); }

int main(void)
{
    for (int i = 0; i < (int)sizeof text; i++)
        text[i] = (uint8_t)('a' + (i / 100 * 7 + i % 100) % 26);

    RUN(v0_loses, "v0: a lost packet stays lost, and nothing shows it");
    RUN(v0_doubles_and_mixes, "v0: what arrives twice or out of order is taken as it comes");
    RUN(v1_both_know, "v1: three segments, then both know where the other one starts");
    RUN(v1_hole_stays, "v1: the receiver asks for the lost segment, and it never comes");
    RUN(v1_takes_nothing_twice, "v1: a copy is not read twice");
    RUN(v2_hole_closes, "v2: the lost segment comes again, and the early ones waited for it");
    RUN(v2_lost_answer_changes_nothing, "v2: a lost answer changes nothing, the next one says more");
    RUN(v2_lost_hello, "v2: each of the three hellos may get lost");
    RUN(v3_three_equal_answers, "v3: three equal answers bring it back before the timer");
    RUN(v3_window_limits, "v3: nothing new leaves beyond the window, and the window doubles at first");
    RUN(v3_halves_and_grows, "v3: a loss halves the window, then it grows again");
    RUN(busy_reader, "a receiver that does not read stops the sender, and nothing is lost");
    RUN(waits_after_the_end, "v2: the side that closed first waits before it connects again");
    RUN(last_answer_lost, "v2: a lost last answer is given again");
    RUN(old_segment, "v2: an old segment finds nobody who expects it");
    RUN(bad_networks_v2, "v2: 200 networks that lose, double and mix up: every byte, in order");
    RUN(bad_networks_v3, "v3: the same 200 networks");
    RUN(numbers_wrap, "the numbers start again at 0 in the middle of a transfer");

    printf("%d failed\n", failed);
    return failed != 0;
}
