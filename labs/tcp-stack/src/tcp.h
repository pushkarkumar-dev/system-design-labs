/* A small TCP: one end of one connection. It makes no system call. A segment goes in, segments come out,
   and the clock is passed in (milliseconds). So it runs on every computer, and a test can lose, double and
   mix up whatever it likes.
   version 0: only packets   1: hello and numbers   2: what is not confirmed comes again
   3: three equal answers, and a window that grows and shrinks */
#ifndef TCPL_H
#define TCPL_H

#include <stdint.h>

#define TCPL_MSS 100    /* bytes in one segment: small, so that one can follow them */
#define TCPL_BUF 4096   /* both buffers. A power of two, so that the numbers may wrap */
#define TCPL_RTO 500    /* ms until the oldest unconfirmed segment leaves again */
#define TCPL_WAIT 600   /* ms that the side which closed first keeps the connection */

enum { TCPL_SYN = 1, TCPL_ACK = 2, TCPL_FIN = 4 };

enum tcpl_state {
    TCPL_CLOSED, TCPL_LISTEN, TCPL_SYN_SENT, TCPL_SYN_RCVD, TCPL_OPEN,
    TCPL_FIN_WAIT_1, TCPL_FIN_WAIT_2, TCPL_CLOSING, TCPL_TIME_WAIT, TCPL_CLOSE_WAIT, TCPL_LAST_ACK
};

struct tcpl_seg {
    uint32_t seq;               /* the number of the first byte in it */
    uint32_t ack;               /* "next I need this one" */
    uint16_t window;            /* how many bytes I can still take */
    uint16_t len;
    uint8_t flags;
    uint8_t data[TCPL_MSS];
};

/* what has to leave. The library never sends anything itself, it fills this */
struct tcpl_out {
    struct tcpl_seg seg[TCPL_BUF / TCPL_MSS + 4];
    int n;
};

struct tcpl {
    int version;
    enum tcpl_state state;
    uint32_t iss;               /* my first number */
    uint32_t una;               /* the oldest number that is not confirmed */
    uint32_t nxt;               /* the next number that has never been sent */
    uint32_t end;               /* one past the last byte that the program wrote */
    uint32_t rcv;               /* the next number that I need */
    uint32_t read;              /* the next byte that the program will read */
    uint32_t window;            /* the most that I offer at once: a setting */
    uint32_t peer_window;       /* what the other side said last */
    int closing;                /* my program has no more to say */
    int fin_in;                 /* the other side has no more to say */
    uint64_t timer;             /* when to act if no answer comes. 0: no timer */
    uint32_t cwnd, ssthresh;    /* v3: how much may be on the way */
    int same;                   /* v3: equal answers in a row */
    int tries;                  /* goodbyes without an answer */
    uint8_t sbuf[TCPL_BUF], rbuf[TCPL_BUF], have[TCPL_BUF];
};

/* what a program uses */
void tcpl_init(struct tcpl *c, int version, uint32_t iss, uint32_t window);
void tcpl_listen(struct tcpl *c);
int  tcpl_connect(struct tcpl *c, uint64_t now, struct tcpl_out *out);   /* -1: not yet */
int  tcpl_write(struct tcpl *c, const void *bytes, int len, uint64_t now, struct tcpl_out *out);
int  tcpl_read(struct tcpl *c, void *bytes, int max);
void tcpl_close(struct tcpl *c, uint64_t now, struct tcpl_out *out);
void tcpl_input(struct tcpl *c, const struct tcpl_seg *s, uint64_t now, struct tcpl_out *out);
void tcpl_tick(struct tcpl *c, uint64_t now, struct tcpl_out *out);

/* what the four versions share */
static inline int before(uint32_t a, uint32_t b) { return (int32_t)(a - b) < 0; }
struct tcpl_seg *tcpl_add(const struct tcpl *c, struct tcpl_out *out, uint8_t flags);
void tcpl_fill(const struct tcpl *c, uint32_t seq, struct tcpl_seg *s);
void tcpl_ack(const struct tcpl *c, struct tcpl_out *out);
uint32_t tcpl_room(const struct tcpl *c);
int  tcpl_confirm(struct tcpl *c, uint32_t ack);

void v0_send(struct tcpl *c, struct tcpl_out *out);
void v0_input(struct tcpl *c, const struct tcpl_seg *s);
int  v1_hello(struct tcpl *c, const struct tcpl_seg *s, struct tcpl_out *out);
void v1_data(struct tcpl *c, const struct tcpl_seg *s, struct tcpl_out *out);
void v1_send(struct tcpl *c, uint32_t limit, struct tcpl_out *out);
void v2_data(struct tcpl *c, const struct tcpl_seg *s, struct tcpl_out *out);
void v2_resend(struct tcpl *c, struct tcpl_out *out);
void v2_tick(struct tcpl *c, uint64_t now, struct tcpl_out *out);
void v2_wait(struct tcpl *c, uint64_t now);
void v3_answer(struct tcpl *c, const struct tcpl_seg *s, struct tcpl_out *out);
void v3_timeout(struct tcpl *c);
uint32_t v3_limit(const struct tcpl *c);

#endif
