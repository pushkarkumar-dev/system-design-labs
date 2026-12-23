/* Which lines of the lab the page shows. The lines themselves are read from the C files when the site is built. */
const piece = (file, after, lines) => ({ file, after, lines });
export const CODE = {
  'v0-send': piece('src/v0.c', 'void v0_send(', ['while (before(c->nxt, c->end)) {', 'tcpl_add(c, out, 0);', 'tcpl_fill(c, c->nxt, s);', 'c->nxt += s->len;', 'c->una = c->nxt;', '}']),
  'v0-input': piece('src/v0.c', 'void v0_input(', ['void v0_input(', 'for (uint32_t i = 0;', 'c->rbuf[c->rcv++ % TCPL_BUF] = s->data[i];', '}']),
  'v1-hello': piece('src/v1.c', 'int v1_hello(', ['c->state == TCPL_LISTEN && s->flags == TCPL_SYN', 'c->rcv = c->read = s->seq + 1;', 'c->state = TCPL_SYN_RCVD;', 'tcpl_add(c, out, TCPL_SYN | TCPL_ACK);', 'yes->seq = c->iss;', 'c->state == TCPL_SYN_SENT', 'c->rcv = c->read = s->seq + 1;', 'c->state = TCPL_OPEN;', 'tcpl_ack(c, out);']),
  'v1-data': piece('src/v1.c', 'void v1_data(', ['if (s->seq == c->rcv', 'for (uint32_t i = 0;', 'c->rbuf[c->rcv++ % TCPL_BUF] = s->data[i];', '}', 'tcpl_ack(c, out);']),
  'v1-send': piece('src/v1.c', 'void v1_send(', ['while (before(c->nxt, c->end)) {', 'uint32_t flight = c->nxt - c->una;', 'if (flight + len > limit && flight > 0)', 'break;', 'tcpl_add(c, out, TCPL_ACK);', 's->seq = c->nxt;', 'tcpl_fill(c, c->nxt, s);', 'c->nxt += s->len;']),
  'v2-data': piece('src/v2.c', 'void v2_data(', ['uint32_t n = s->seq + i;', 'if (before(n, c->rcv) || n - c->rcv >= room)', 'continue;', 'c->rbuf[n % TCPL_BUF] = s->data[i];', 'c->have[n % TCPL_BUF] = 1;', 'while (c->have[c->rcv % TCPL_BUF]) {', 'c->have[c->rcv % TCPL_BUF] = 0;', 'c->rcv++;', '}', 'tcpl_ack(c, out);']),
  'v2-resend': piece('src/v2.c', 'void v2_resend(', ['void v2_resend(', 'tcpl_add(c, out, TCPL_ACK);', 'tcpl_fill(c, c->una, s);', 's->seq = c->una;', '}']),
  'v2-tick': piece('src/v2.c', 'void v2_tick(', ['if (!c->timer || now < c->timer)', 'return;', 'c->timer = 0;', '} else if (c->una != c->nxt) {', 'v2_resend(c, out);']),
  'v2-wait': piece('src/v2.c', 'void v2_wait(', ['void v2_wait(', 'c->state = TCPL_TIME_WAIT;', 'c->timer = now + TCPL_WAIT;', '}']),
  'v3-answer': piece('src/v3.c', 'void v3_answer(', ['if (s->ack == c->una && c->una != c->nxt', 'if (++c->same == 3) {', 'halve(c);', 'v2_resend(c, out);', 'c->timer = 0;', '} else if (tcpl_confirm(c, s->ack)) {', 'c->same = 0;', 'grow(c);']),
  'v3-halve': piece('src/v3.c', 'static void halve(', ['static void halve(', 'uint32_t half = (c->nxt - c->una) / 2;', 'c->ssthresh = half > 2 * TCPL_MSS', 'c->cwnd = c->ssthresh;', '}']),
  'v3-timeout': piece('src/v3.c', 'void v3_timeout(', ['void v3_timeout(', 'halve(c);', 'c->cwnd = TCPL_MSS;', '}']),
  'v3-grow': piece('src/v3.c', 'static void grow(', ['static void grow(', 'if (c->cwnd < c->ssthresh)', 'c->cwnd += TCPL_MSS;', 'else', 'c->cwnd += TCPL_MSS * TCPL_MSS / c->cwnd;']),
  'v3-limit': piece('src/v3.c', 'uint32_t v3_limit(', ['uint32_t v3_limit(', 'return c->cwnd < c->peer_window', '}']),
};
export const PIECES = [
  [['v0-send', 'Cut and send'], ['v0-input', 'Take what comes']],
  [['v1-hello', 'Three segments to say hello'], ['v1-data', 'Take only the next one'], ['v1-send', 'Send what there is room for']],
  [['v2-data', 'Early ones wait'], ['v2-resend', 'Send the oldest again'], ['v2-tick', 'When the timer ends'], ['v2-wait', 'Wait after the end']],
  [['v3-answer', 'Three equal answers'], ['v3-halve', 'A loss halves the window'], ['v3-grow', 'Each answer widens it'], ['v3-timeout', 'When the timer has to do it'], ['v3-limit', 'How much may be on the way']],
];
