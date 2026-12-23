/* The only part that speaks to a real network: a TUN device, IP and TCP headers, checksums. Linux only, and it
   needs root. It answers one connection on port 7000 with version 3 and sends every byte back.

   This file has not been run. The tests cover the protocol in src/, not this.

     sudo ./build/tcp_tun                  in one terminal
     sudo ip addr add A.B.C.1/24 dev lab0  in another one, with a private range of your choice
     sudo ip link set lab0 up
     nc A.B.C.2 7000                       any other address of that range is answered        */
#define _DEFAULT_SOURCE
#include <arpa/inet.h>
#include <fcntl.h>
#include <linux/if.h>
#include <linux/if_tun.h>
#include <poll.h>
#include <stdio.h>
#include <string.h>
#include <sys/ioctl.h>
#include <time.h>
#include <unistd.h>
#include "src/tcp.h"

#define PORT 7000

static uint8_t peer[4], own[4];     /* addresses, as they stand in the packet */
static uint16_t peer_port;

static uint64_t clock_ms(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (uint64_t)t.tv_sec * 1000 + (uint64_t)t.tv_nsec / 1000000;
}

static int open_tun(void)
{
    struct ifreq ifr;
    int fd = open("/dev/net/tun", O_RDWR);
    if (fd < 0)
        return -1;
    memset(&ifr, 0, sizeof ifr);
    ifr.ifr_flags = IFF_TUN | IFF_NO_PI;
    strncpy(ifr.ifr_name, "lab0", IFNAMSIZ - 1);
    if (ioctl(fd, TUNSETIFF, &ifr) < 0) {
        close(fd);
        return -1;
    }
    return fd;
}

static uint32_t add16(uint32_t sum, const uint8_t *p, int len)
{
    for (int i = 0; i + 1 < len; i += 2)
        sum += (uint32_t)p[i] << 8 | p[i + 1];
    if (len & 1)
        sum += (uint32_t)p[len - 1] << 8;
    return sum;
}

static uint16_t fold(uint32_t sum)
{
    while (sum >> 16)
        sum = (sum & 0xffff) + (sum >> 16);
    return (uint16_t)~sum;
}

static uint16_t tcp_sum(const uint8_t *from, const uint8_t *to, const uint8_t *tcp, int len)
{
    uint32_t sum = add16(add16(0, from, 4), to, 4) + 6 + (uint32_t)len;
    return fold(add16(sum, tcp, len));
}

static void put16(uint8_t *p, uint32_t v) { p[0] = (uint8_t)(v >> 8), p[1] = (uint8_t)v; }
static void put32(uint8_t *p, uint32_t v) { put16(p, v >> 16), put16(p + 2, v); }
static uint32_t get16(const uint8_t *p) { return (uint32_t)p[0] << 8 | p[1]; }
static uint32_t get32(const uint8_t *p) { return get16(p) << 16 | get16(p + 2); }

static void send_packet(int fd, const struct tcpl_seg *s)
{
    uint8_t b[20 + 24 + TCPL_MSS] = { 0 };
    int head = s->flags & TCPL_SYN ? 24 : 20, len = head + s->len;
    uint8_t *tcp = b + 20;

    b[0] = 0x45;                                    /* IPv4, 20 bytes of header */
    put16(b + 2, (uint32_t)(20 + len));
    b[8] = 64;                                      /* time to live */
    b[9] = 6;                                       /* TCP */
    memcpy(b + 12, own, 4);
    memcpy(b + 16, peer, 4);
    put16(b + 10, fold(add16(0, b, 20)));

    put16(tcp, PORT);
    put16(tcp + 2, peer_port);
    put32(tcp + 4, s->seq);
    put32(tcp + 8, s->flags & TCPL_ACK ? s->ack : 0);
    tcp[12] = (uint8_t)((head / 4) << 4);
    tcp[13] = (uint8_t)((s->flags & TCPL_FIN ? 0x01 : 0) | (s->flags & TCPL_SYN ? 0x02 : 0)
                        | (s->flags & TCPL_ACK ? 0x10 : 0));
    put16(tcp + 14, s->window);
    if (head == 24) {
        tcp[20] = 2, tcp[21] = 4;                   /* option: my largest segment */
        put16(tcp + 22, TCPL_MSS);
    }
    memcpy(tcp + head, s->data, s->len);
    put16(tcp + 16, tcp_sum(own, peer, tcp, len));

    if (write(fd, b, (size_t)(20 + len)) < 0)
        perror("write");                            /* like a lost packet: the timer repairs it */
}

static void flush(int fd, struct tcpl_out *out)
{
    for (int i = 0; i < out->n; i++)
        send_packet(fd, &out->seg[i]);
    out->n = 0;
}

/* a packet from the device, handed to the library in pieces of at most TCPL_MSS bytes */
static void receive(int fd, struct tcpl *c, const uint8_t *b, int n, struct tcpl_out *out)
{
    if (n < 40 || b[0] >> 4 != 4 || b[9] != 6 || (get16(b + 6) & 0x3fff))
        return;                                     /* not IPv4, not TCP, or a fragment */
    int ip = (b[0] & 15) * 4, total = (int)get16(b + 2);
    if (ip < 20 || total > n || total < ip + 20 || fold(add16(0, b, ip)) != 0)
        return;
    const uint8_t *tcp = b + ip;
    int len = total - ip, head = (tcp[12] >> 4) * 4;
    if (head < 20 || head > len || get16(tcp + 2) != PORT || tcp_sum(b + 12, b + 16, tcp, len) != 0)
        return;
    if (tcp[13] & 0x04) {                           /* reset: forget the connection */
        c->state = TCPL_CLOSED;
        return;
    }
    if (c->state == TCPL_LISTEN) {
        memcpy(peer, b + 12, 4);
        memcpy(own, b + 16, 4);
        peer_port = (uint16_t)get16(tcp);
    } else if (memcmp(peer, b + 12, 4) != 0 || peer_port != get16(tcp)) {
        return;                                     /* one connection at a time */
    }

    int bytes = len - head, at = 0;
    do {
        struct tcpl_seg s = { 0 };
        s.seq = get32(tcp + 4) + (uint32_t)at;
        s.ack = get32(tcp + 8);
        s.window = (uint16_t)get16(tcp + 14);
        s.len = (uint16_t)(bytes - at < TCPL_MSS ? bytes - at : TCPL_MSS);
        s.flags = (uint8_t)((tcp[13] & 0x02 ? TCPL_SYN : 0) | (tcp[13] & 0x10 ? TCPL_ACK : 0));
        if ((tcp[13] & 0x01) && at + s.len == bytes)
            s.flags |= TCPL_FIN;
        memcpy(s.data, tcp + head + at, s.len);
        at += s.len;
        tcpl_input(c, &s, clock_ms(), out);
        flush(fd, out);
    } while (at < bytes);
}

int main(void)
{
    static struct tcpl c;
    static struct tcpl_out out;
    int fd = open_tun();
    if (fd < 0) {
        perror("TUN device (Linux, as root)");
        return 1;
    }
    tcpl_init(&c, 3, (uint32_t)clock_ms(), 2048);
    tcpl_listen(&c);
    printf("listening on port %d of lab0\n", PORT);

    for (;;) {
        struct pollfd p = { .fd = fd, .events = POLLIN };
        uint8_t buf[2048], echo[512];
        if (poll(&p, 1, 10) > 0 && (p.revents & POLLIN)) {
            int n = (int)read(fd, buf, sizeof buf);
            if (n > 0)
                receive(fd, &c, buf, n, &out);
        }
        for (int n; (n = tcpl_read(&c, echo, sizeof echo)) > 0; )
            tcpl_write(&c, echo, n, clock_ms(), &out);
        if (c.state == TCPL_CLOSE_WAIT)
            tcpl_close(&c, clock_ms(), &out);       /* they are done, so are we */
        tcpl_tick(&c, clock_ms(), &out);
        flush(fd, &out);
        if (c.state == TCPL_CLOSED) {
            tcpl_init(&c, 3, (uint32_t)clock_ms(), 2048);
            tcpl_listen(&c);
        }
    }
}
