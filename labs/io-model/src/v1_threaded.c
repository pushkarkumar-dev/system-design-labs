/* v1: a worker for each door.

   The same waiting calls as v0, but every client gets a thread of its own, so a silent one only holds up itself. The
   price: ten thousand open connections are ten thousand threads, each with a stack of its own. */
#include <stdint.h>
#include "common.h"

#define STACK (512 * 1024)     /* address space set aside for one worker */

static void *serve(void *arg) {
    int door = (int)(intptr_t)arg;
    struct talk t = {0};
    char part[PART];
    ssize_t n;
    while (!t.done && (n = walk_read(door, part, PART)) > 0)
        hear(&t, part, n);
    if (t.done) {
        size_t len, sent = 0;
        const char *out = answer_for(&t, &len);
        while (sent < len) {
            ssize_t n = walk_write(door, out + sent, len - sent);
            if (n <= 0) break;
            sent += (size_t)n;
        }
        if (sent == len) walks.answered++;
    }
    close(door);
    return NULL;
}

int main(int argc, char **argv) {
    int front = serve_open(argc, argv, "v1, a worker for each door");
    pthread_attr_t small;
    pthread_attr_init(&small);
    pthread_attr_setstacksize(&small, STACK);
    for (;;) {
        int door = walk_accept(front);
        if (door < 0) continue;
        pthread_t worker;
        void *which = (void *)(intptr_t)door;
        if (pthread_create(&worker, &small, serve, which) != 0)
            close(door);                    /* no more threads */
        else
            pthread_detach(worker);
    }
}
