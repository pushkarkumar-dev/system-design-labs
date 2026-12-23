/* The shop of labs/observability and the four versions that watch it, in the browser: the same rules as the Go code.
   Nothing here knows about pictures. pkg/shop/page_test.go sends the customers of check.mjs through the real shop,
   and every version has to say there what it says here. */

export const BORDERS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];   // v1.go: the right edges of the bars, in ms
export const SERVICES = ['gateway', 'orders', 'stock'], PATIENCE = 30000;         // ms, then a customer gives up

/* A finished piece of work is { time, service, status, ms, customer, trace, span, parent }, as Request in request.go.
   Every version takes it with done(r, n): n equal ones at once. */

/* v0.go: how many, and how long together */
export function createAverage() {
  const count = {}, total = {};
  return {
    count, total, done(r, n = 1) { count[r.service] = (count[r.service] || 0) + n; total[r.service] = (total[r.service] || 0) + r.ms * n; },
    mean: (service) => (count[service] ? total[service] / count[service] : 0), numbers: () => Object.keys(count).length * 2,
  };
}

/* v1.go: a row of bars for each group. label: true is the mistake of a mission, the customer becomes a label too */
export function createHistogram({ borders = BORDERS, label = false } = {}) {
  const rows = new Map(), none = () => new Array(borders.length + 1).fill(0), all = {}, bad = {}, place = (ms) => { const i = borders.findIndex((b) => ms <= b); return i < 0 ? borders.length : i; };
  const h = {
    borders, rows, place, done: (r, n) => { h.count(r, n); },
    count(r, n = 1) {
      const who = `${r.service} ${r.status}${label ? ' ' + r.customer : ''}`; let row = rows.get(who); if (!row) rows.set(who, row = { service: r.service, status: r.status, customer: label ? r.customer : '', bars: none(), total: 0 });
      const index = place(r.ms); row.bars[index] += n; row.total += r.ms * n; (all[r.service] ??= none())[index] += n; if (r.status >= 500) (bad[r.service] ??= none())[index] += n; return { who, service: r.service, index };
    },
    /* the rows of a service, added up */
    bars: (service) => (all[service] || none()).slice(), broken: (service) => (bad[service] || none()).slice(), failed: (service) => h.broken(service).reduce((a, b) => a + b, 0), numbers: () => rows.size * (borders.length + 1),
    slower(service, than) { const at = borders.indexOf(than), bars = h.bars(service); return bars.reduce((n, b, i) => n + (i > at ? b : 0), 0); },
    /* like histogram_quantile: it guesses inside a bar, and everything after the last border looks like that border */
    percentile(service, p) {
      const bars = h.bars(service), all = bars.reduce((a, b) => a + b, 0), rank = p * all / 100; if (!all) return NaN; let before = 0, left = 0;
      for (let i = 0; i < borders.length; i++) { if (bars[i] > 0 && before + bars[i] >= rank) return left + (borders[i] - left) * (rank - before) / bars[i]; before += bars[i]; left = borders[i]; } return borders.at(-1);
    },
  };
  return h;
}

/* v2.go: a line for every request. The last `keep` of them can be searched */
export function createLog(keep = 10000) {
  let lines = [], first = 0, size = 0;
  const log = {
    keep, all: 0,
    done(r, n = 1) {
      lines.push(n === 1 ? r : { ...r, n }); size += n; log.all += n; let over = size - log.keep;
      while (over > 0) { const old = lines[first], gone = Math.min(over, old.n || 1); if (gone < (old.n || 1)) lines[first] = { ...old, n: old.n - gone }; else first++; over -= gone; size -= gone; }
      if (first > 4000) { lines = lines.slice(first); first = 0; }
    },
    find: (match) => lines.slice(first).filter(match), last: (n) => lines.slice(Math.max(first, lines.length - n)), get size() { return size; },
  };
  return log;
}

/* v3.go: the bars and the lines, with an ID on both */
export function createTracing({ keep, newID = ids(), borders } = {}) {
  const bars = createHistogram({ borders }), log = createLog(keep), example = new Map();
  return {
    bars, log, begin(r, header) { const got = parse(header); r.trace = got ? got.trace : newID(16); r.parent = got ? got.parent : ''; r.span = newID(8); },
    done(r, n = 1) { const bar = bars.count(r, n); log.done(r, n); example.set(`${bar.who} ${bar.index}`, r); },
    example(service, index) { let last = null; for (const [key, r] of example) if (r.service === service && key.endsWith(' ' + index) && (!last || r.time >= last.time)) last = r; return last; },
    trace: (id) => log.find((r) => r.trace === id).sort((a, b) => a.time - b.time), numbers: bars.numbers,
  };
}
export function parse(header = '') { const [v, trace = '', parent = '', flags, more] = header.split('-'); return v === '00' && isID(trace, 32) && isID(parent, 16) && flags !== undefined && more === undefined ? { trace, parent } : null; }
const isID = (s, length) => s.length === length && /^[0-9a-f]+$/.test(s) && /[^0]/.test(s);
export const pass = (r) => (r.trace ? `00-${r.trace}-${r.span}-01` : '');
/* what a service worked itself, and did not only wait for the ones it called */
export const own = (spans, r) => spans.reduce((ms, other) => (other.parent === r.span && r.span ? ms - other.ms : ms), r.ms);
export const slowest = (spans) => spans.reduce((a, r) => (!a || own(spans, r) > own(spans, a) ? r : a), null);
/* IDs that look random and are the same in every run */
export function ids(seed = 7) { let n = seed; return (bytes) => { let s = ''; while (s.length < bytes * 2) { n = (Math.imul(n ^ (n >>> 15), 0x2C1B3C6D) + 0x6D2B79F5) | 0; s += ((n ^ (n >>> 13)) >>> 0).toString(16).padStart(8, '0'); } return s.slice(0, bytes * 2); }; }

export const createVersion = (version, { keep, newID, label } = {}) => [createAverage, () => createHistogram({ label }), () => createLog(keep), () => createTracing({ keep, newID })][version]();

/* shop.go: what one customer leaves behind, first the service that is done first. Bread takes 1 + 2 + 7 ms. A cake takes two seconds
   in stock, wine two seconds in orders, eggs make stock crash, and ice never comes, until the customer gives up.
   forgets: a service that does not hand the header on. guard: false is the mistake of a mission: without defer, a crash writes nothing */
export function visit(v, { customer = '', item = 'bread', time = 0, forgets = null, guard = true }) {
  const begin = (service, at, header) => { const r = { time: at, service, status: 200, ms: 0, customer: service === 'stock' ? '' : customer, trace: '', span: '', parent: '' }; v.begin?.(r, header); return r; };
  const gateway = begin('gateway', time, ''), orders = begin('orders', time + 1, forgets === 'gateway' ? '' : pass(gateway)), stock = begin('stock', time + 3 + (item === 'wine' ? 1990 : 0), forgets === 'orders' ? '' : pass(orders));
  stock.ms = item === 'ice' ? time + PATIENCE - stock.time : item === 'cake' ? 1997 : 7; if (item === 'eggs') stock.status = 500; if (item === 'ice') stock.status = 503;
  orders.ms = stock.time + stock.ms - orders.time; gateway.ms = orders.time + orders.ms - gateway.time; if (stock.status !== 200) orders.status = gateway.status = 502;
  return item === 'eggs' && !guard ? [orders, gateway] : [stock, orders, gateway];
}
export function sell(v, who) { const pieces = visit(v, who); for (const r of pieces) v.done(r, who.n); return pieces; }
