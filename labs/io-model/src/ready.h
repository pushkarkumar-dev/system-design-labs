/* "Tell me which doors have rung." The kernel keeps a list of the doors we watch, and hands back only the ones where
   something happened. Linux calls it epoll, macOS and the BSDs call it kqueue. Both are used here in the edge triggered
   way: a door rings once when something new arrives, not again and again while it lies there. */
#ifndef READY_H
#define READY_H

#include <fcntl.h>

struct rung { int door; int writable; };     /* writable: there is room to send more */

/* a door that never makes us wait: read and write come back at once */
static inline void never_wait(int door) {
    fcntl(door, F_SETFL, fcntl(door, F_GETFL, 0) | O_NONBLOCK);
}

#ifdef __linux__
#include <sys/epoll.h>

static inline int ready_new(void) { return epoll_create1(0); }

static inline void ready_watch(int q, int door) {
    struct epoll_event e = { .events = EPOLLIN | EPOLLET, .data.fd = door };
    epoll_ctl(q, EPOLL_CTL_ADD, door, &e);
}
static inline void ready_watch_write(int q, int door) {
    struct epoll_event e = { .events = EPOLLOUT | EPOLLET, .data.fd = door };
    epoll_ctl(q, EPOLL_CTL_MOD, door, &e);
}
/* sleeps until at least one door has rung */
static inline int ready_wait(int q, struct rung *list, int max) {
    struct epoll_event e[64];
    int n = epoll_wait(q, e, max < 64 ? max : 64, -1);
    for (int i = 0; i < n; i++)
        list[i] = (struct rung){ e[i].data.fd, (e[i].events & EPOLLOUT) != 0 };
    return n;
}

#else
#include <sys/event.h>

static inline int ready_new(void) { return kqueue(); }

static inline void ready_add(int q, int door, int filter) {
    struct kevent e;
    EV_SET(&e, door, filter, EV_ADD | EV_CLEAR, 0, 0, NULL);     /* EV_CLEAR: ring once */
    kevent(q, &e, 1, NULL, 0, NULL);
}
static inline void ready_watch(int q, int door) { ready_add(q, door, EVFILT_READ); }
static inline void ready_watch_write(int q, int door) { ready_add(q, door, EVFILT_WRITE); }

static inline int ready_wait(int q, struct rung *list, int max) {
    struct kevent e[64];
    int n = kevent(q, NULL, 0, e, max < 64 ? max : 64, NULL);
    for (int i = 0; i < n; i++)
        list[i] = (struct rung){ (int)e[i].ident, e[i].filter == EVFILT_WRITE };
    return n;
}
#endif

#endif
