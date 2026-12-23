/* The same events for every version that runs on this system. v0 is expected to leave people waiting behind a silent
   client: that is its lesson, and the test says so. */
#include "drive.h"

static int failed;

static void expect(int ok, int version, const char *what) {
    printf("%s  v%d  %s\n", ok ? "ok  " : "FAIL", version, what);
    if (!ok) failed = 1;
}

static void silent_first(int v, int port) {
    struct server s = start(v, port);
    int quiet = knock(s);
    nap(30);
    int door[40], answered = 0;
    for (int i = 0; i < 40; i++) { door[i] = knock(s); ask(door[i]); }
    for (int i = 0; i < 40; i++) answered += hear_answer(door[i], 6, i == 0 || v > 0 ? 400 : 0) == 6;
    if (v == 0) {
        expect(answered == 0, v, "a silent client first: the 40 others wait (that is v0)");
        ask(quiet);
        answered = 0;
        for (int i = 0; i < 40; i++) answered += hear_answer(door[i], 6, 1000) == 6;
        expect(answered == 40, v, "after the silent client speaks, all 40 are answered");
    } else {
        expect(answered == 40, v, "a silent client first: 40 others are answered");
    }
    for (int i = 0; i < 40; i++) close(door[i]);
    close(quiet);
    stop(s);
}

static void half_a_request(int v, int port) {
    struct server s = start(v, port);
    int door = knock(s);
    ask_half(door);
    long early = hear_answer(door, 6, 80);
    ask_rest(door);
    expect(early == 0 && hear_answer(door, 6, 1000) == 6, v, "half a request waits for its rest");
    close(door);
    stop(s);
}

static void long_request(int v, int port) {
    struct server s = start(v, port);
    int door = knock(s);
    nap(30);
    ask_long(door);
    expect(hear_answer(door, 6, 1000) == 6, v, "a request of 8 KB, read in two parts, is answered");
    close(door);
    stop(s);
}

static void big_answer(int v, int port) {
    struct server s = start(v, port);
    int door = knock(s);
    ask_big(door);
    nap(100);                  /* the client is slow, so the way to it fills up */
    expect(hear_answer(door, BIG, 1500) == BIG, v, "an answer of 4 MiB arrives whole");
    close(door);
    stop(s);
}

int main(void) {
    int versions = 3, port = port_base();
#ifdef __linux__
    versions = 4;
#else
    printf("skip  v3  io_uring exists only on Linux\n");
#endif
    for (int v = 0; v < versions; v++) {
        silent_first(v, port);
        half_a_request(v, port + 1);
        long_request(v, port + 2);
        big_answer(v, port + 3);
    }
    puts(failed ? "FAILED" : "all server tests passed");
    return failed;
}
