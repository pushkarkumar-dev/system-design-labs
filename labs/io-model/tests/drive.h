/* What both tests use: start a server, be its clients, stop it and read its counts. */
#ifndef DRIVE_H
#define DRIVE_H

#include <arpa/inet.h>
#include <netinet/in.h>
#include <poll.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <unistd.h>

#define BIG (4 << 20)
#define LONG 8192          /* the long request, the empty line included */

struct server { pid_t pid; FILE *out; int port; };
struct counts { long accepts, reads, writes, waits, answered; };

static void nap(int ms) { usleep((useconds_t)ms * 1000); }

static int port_base(void) {
    const char *p = getenv("PORT");
    return p ? atoi(p) : 18700;
}

static struct server start(int version, int port) {
    static const char *bin[] = { "build/v0_blocking", "build/v1_threaded", "build/v2_ready", "build/v3_io_uring" };
    int out[2];
    if (pipe(out)) { perror("pipe"); exit(1); }
    char number[8];
    snprintf(number, sizeof number, "%d", port);
    pid_t pid = fork();
    if (pid == 0) {
        dup2(out[1], 1);
        close(out[0]);
        close(out[1]);
        execl(bin[version], bin[version], number, (char *)NULL);
        _exit(127);
    }
    close(out[1]);
    struct server s = { pid, fdopen(out[0], "r"), port };
    char line[200];
    if (!fgets(line, sizeof line, s.out)) {
        printf("FAIL: %s did not start on port %d\n", bin[version], port);
        exit(1);
    }
    return s;
}

static struct counts stop(struct server s) {
    struct counts c = {0};
    char line[200] = "";
    kill(s.pid, SIGTERM);
    if (fgets(line, sizeof line, s.out))
        sscanf(line, "walks accept=%ld read=%ld write=%ld wait=%ld answered=%ld",
               &c.accepts, &c.reads, &c.writes, &c.waits, &c.answered);
    waitpid(s.pid, NULL, 0);
    fclose(s.out);
    return c;
}

static int knock(struct server s) {
    int door = socket(AF_INET, SOCK_STREAM, 0);
    struct sockaddr_in at = { .sin_family = AF_INET, .sin_port = htons((uint16_t)s.port) };
    at.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    if (connect(door, (struct sockaddr *)&at, sizeof at)) { perror("connect"); exit(1); }
    return door;
}

static void tell(int door, const char *text, size_t len) {
    if (write(door, text, len) != (ssize_t)len) perror("write");
}
static void ask(int door) { tell(door, "hi\r\n\r\n", 6); }
static void ask_half(int door) { tell(door, "hi\r\n", 4); }
static void ask_rest(int door) { tell(door, "\r\n", 2); }
static void ask_big(int door) { tell(door, "big\r\n\r\n", 7); }
static void ask_long(int door) {
    char text[LONG];
    memset(text, 'a', sizeof text);
    memcpy(text + LONG - 2, "\n\n", 2);
    tell(door, text, sizeof text);
}

/* how many bytes come until `want` are there, the server hangs up, or nothing comes for `ms` */
static long hear_answer(int door, long want, int ms) {
    static char part[65536];
    long got = 0;
    struct pollfd p = { .fd = door, .events = POLLIN };
    while (got < want && poll(&p, 1, ms) > 0) {
        ssize_t n = read(door, part, sizeof part);
        if (n <= 0) break;
        got += n;
    }
    return got;
}

#endif
