/* Do the real servers do what the lab page shows? page_cases.txt is written by the page's simulation. Each line is a
   list of events for one version, who is answered, and how many walks to the kernel it takes. Here the same events go
   to the real server, with a pause after each one, so that the server is waiting again before the next one comes.

   Line: version | events | answered | accept read write wait | name
   Events: c1 client 1 connects, s1 sends a request, h1 half of one, r1 the rest, L1 a long one, B1 asks for much.
   A "-" means: nobody. A "*" means: this count depends on the system and is not compared. */
#include "drive.h"

#define CLIENTS 64

static int play(int version, char *events, const char *answered, char want[4][16], int port, int pause, int loud) {
    struct server s = start(version, port);
    int door[CLIENTS] = {0}, big[CLIENTS] = {0};
    nap(pause);
    for (char *e = strtok(events, ","); e; e = strtok(NULL, ",")) {
        int i = atoi(e + 1);
        if (e[0] == 'c') door[i] = knock(s);
        else if (e[0] == 's') ask(door[i]);
        else if (e[0] == 'h') ask_half(door[i]);
        else if (e[0] == 'r') ask_rest(door[i]);
        else if (e[0] == 'L') ask_long(door[i]);
        else if (e[0] == 'B') { ask_big(door[i]); big[i] = 1; }
        nap(pause);
    }
    /* who has the whole answer? */
    char who[256] = "";
    for (int i = 1; i < CLIENTS; i++) {
        long size = big[i] ? BIG : 6;
        if (door[i] && hear_answer(door[i], size, big[i] ? 1000 : 20) == size)
            sprintf(who + strlen(who), "%s%d", who[0] ? "," : "", i);
    }
    nap(pause);
    struct counts c = stop(s);
    for (int i = 0; i < CLIENTS; i++) if (door[i]) close(door[i]);
    long got[4] = { c.accepts, c.reads, c.writes, c.waits };
    int ok = strcmp(who[0] ? who : "-", answered) == 0;
    for (int i = 0; i < 4; i++) ok &= want[i][0] == '*' || atol(want[i]) == got[i];
    if (!ok && loud)
        printf("      page: answered %s, walks %s %s %s %s\n      real: answered %s, walks %ld %ld %ld %ld\n",
               answered, want[0], want[1], want[2], want[3], who[0] ? who : "-", got[0], got[1], got[2], got[3]);
    return ok;
}

int main(void) {
    FILE *cases = fopen("tests/page_cases.txt", "r");
    if (!cases) { puts("FAIL: tests/page_cases.txt is missing"); return 1; }
    char line[2048];
    int failed = 0, run = 0, skipped = 0, port = port_base() + 4;
    while (fgets(line, sizeof line, cases)) {
        if (line[0] == '#' || line[0] == '\n') continue;
        int version;
        char events[1024], copy[1024], answered[256], want[4][16], name[128];
        if (sscanf(line, "%d | %1023s | %255s | %15s %15s %15s %15s | %127[^\n]",
                   &version, events, answered, want[0], want[1], want[2], want[3], name) != 8) {
            printf("FAIL: cannot read the line %s", line);
            return 1;
        }
#ifndef __linux__
        if (version == 3) { skipped++; continue; }
#endif
        strcpy(copy, events);
        /* a busy computer can be slower than the pause: a second try takes its time */
        int ok = play(version, events, answered, want, port + run % 4, 25, 0)
              || play(version, copy, answered, want, port + run % 4, 200, 1);
        printf("%s  v%d  page: %s\n", ok ? "ok  " : "FAIL", version, name);
        failed |= !ok;
        run++;
    }
    fclose(cases);
    if (skipped) printf("skip  v3  %d cases of the page need Linux\n", skipped);
    printf("%s: %d cases\n", failed ? "FAILED" : "page and servers agree", run);
    return failed || !run;
}
