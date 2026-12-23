/* v0: one worker, and every call waits.

   The worker lets one client in and stays at that door until the whole request has come. While it waits there, it cannot
   see that other clients have sent something. One client who says nothing stops them all. */
#include "common.h"

static void serve(int door) {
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
}

int main(int argc, char **argv) {
    int front = serve_open(argc, argv, "v0, one worker");
    for (;;) {
        int door = walk_accept(front);
        if (door >= 0)
            serve(door);
    }
}
