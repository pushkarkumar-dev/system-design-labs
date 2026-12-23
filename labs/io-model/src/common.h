/* What all four servers share, so that only the way of waiting differs.

   The protocol: a request ends with an empty line, and half a request waits for its rest. The answer is "hello", and
   after it the server hangs up. A request that starts with "big" gets 4 MiB, more than a connection takes in one go.

   Every walk to the kernel that this lab is about is counted (accept, read, write, wait) and printed when the server is
   stopped. close, fcntl and the call that puts a door on the watch list are not counted. */
#ifndef COMMON_H
#define COMMON_H

#include <arpa/inet.h>
#include <errno.h>
#include <netinet/in.h>
#include <pthread.h>
#include <signal.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

#define PART 4096           /* how much one read takes */
#define BIG (4 << 20)       /* the big answer */

static struct { atomic_long accepts, reads, writes, waits, answered; } walks;

static inline int walk_accept(int front) {
    walks.accepts++;
    return accept(front, NULL, NULL);
}
static inline ssize_t walk_read(int door, void *into, size_t room) {
    walks.reads++;
    return read(door, into, room);
}
static inline ssize_t walk_write(int door, const void *from, size_t len) {
    walks.writes++;
    return write(door, from, len);
}

/* ---------- the protocol ---------- */
struct talk {
    int nl;                 /* the last byte that was not '\r' ended a line */
    int done;               /* the empty line has come */
    int seen;               /* how many bytes of head are filled */
    char head[3];
};

static inline void hear(struct talk *t, const char *part, ssize_t n) {
    for (ssize_t i = 0; i < n; i++) {
        char c = part[i];
        if (t->seen < 3) t->head[t->seen++] = c;
        if (c == '\n') { if (t->nl) t->done = 1; t->nl = 1; }
        else if (c != '\r') t->nl = 0;
    }
}

static char big_answer[BIG];

static inline const char *answer_for(const struct talk *t, size_t *len) {
    if (t->seen == 3 && memcmp(t->head, "big", 3) == 0) {
        *len = BIG;
        return big_answer;
    }
    *len = 6;
    return "hello\n";
}

/* ---------- start and stop ---------- */
static sigset_t stop_signals;

/* one thread waits for Ctrl-C, prints the counts and ends the program, however the others are waiting */
static void *say_goodbye(void *arg) {
    (void)arg;
    int sig;
    sigwait(&stop_signals, &sig);
    printf("walks accept=%ld read=%ld write=%ld wait=%ld answered=%ld\n",
           walks.accepts, walks.reads, walks.writes, walks.waits, walks.answered);
    fflush(stdout);
    _exit(0);
}

/* Opens the front door on 127.0.0.1. The port is the first argument, 8080 without one */
static inline int serve_open(int argc, char **argv, const char *name) {
    int port = argc > 1 ? atoi(argv[1]) : 8080;
    memset(big_answer, 'x', sizeof big_answer);

    signal(SIGPIPE, SIG_IGN);
    sigemptyset(&stop_signals);
    sigaddset(&stop_signals, SIGINT);
    sigaddset(&stop_signals, SIGTERM);
    pthread_sigmask(SIG_BLOCK, &stop_signals, NULL);     /* all later threads inherit this */
    pthread_t goodbye;
    pthread_create(&goodbye, NULL, say_goodbye, NULL);

    int front = socket(AF_INET, SOCK_STREAM, 0), yes = 1;
    setsockopt(front, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof yes);
    struct sockaddr_in at = { .sin_family = AF_INET, .sin_port = htons((uint16_t)port) };
    at.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    if (bind(front, (struct sockaddr *)&at, sizeof at) < 0 || listen(front, 512) < 0) {
        perror("cannot open the port");
        exit(1);
    }
    printf("%s listens on port %d\n", name, port);
    fflush(stdout);
    return front;
}

#endif
