/* The machines of labs/cdn-edge/pkg/cdn in small, with the same rules: a city keeps a copy of one page, asks the server (or
   the region) when it has to, and in v1 and v2 everybody who waits shares one question. No pictures in here.
   Times are milliseconds. The page is the score of a match, so an edition of it is a number: 1, 2, 3 …
   Everything that happens is written down with its time, so the picture can show any moment again. */
export const FRESH = 10e3, REFRESH = 10e3, IFERROR = 60e3;   // what the server allows: max-age=10, stale-while-revalidate=10, stale-if-error=60
export const FAR = 1000, NEAR = 200;                         // there and back: from a city to the server, and from a city to the region
const S = 1000, OK = 200, ERROR = 500, NOBODY = 502;
export const score = (n) => ['0:0', '1:0', '2:0', '2:1', '3:1', '3:2', '4:2', '5:2'][n % 8];

/* how: { alone: false } a question dies with the visitor who asked it. { regionLast: true } a purge begins at the cities */
export function createWorld(version, { cities = 1, how = {} } = {}) {
  const w = { version, now: 0, score: 1, down: false, asked: 0, visits: [], trips: [], region: null, asks: [], dropped: 0, scores: [[0, 1]], downs: [[0, false]] }, todo = []; let n = 0;
  const later = (ms, run) => todo.push({ at: w.now + ms, n: n++, run });
  w.run = (ms) => {
    const end = w.now + ms;
    for (;;) { let next = null; for (const t of todo) if (t.at <= end && (!next || t.at < next.at || (t.at === next.at && t.n < next.n))) next = t; if (!next) break; todo.splice(todo.indexOf(next), 1); w.now = next.at; next.run(); }
    w.now = end;
  };
  /* a light on its way. Many at the same moment on the same way are one trip with a number */
  function fly(from, to, ms, what, score, then) {
    let t = w.trips.find((x) => x.from === from && x.to === to && x.at === w.now && x.what === what); if (t) t.n++; else w.trips.push(t = { k: `t${n++}`, from, to, at: w.now, ms, what, score, n: 1 });
    later(ms, () => { if (t.lost === undefined) then(); }); return t;
  }

  const server = { name: 'server', get(who, done) { w.asked++; w.asks.push(w.now); done(w.down ? { status: ERROR } : { status: OK, score: w.score, born: w.now }); } };

  /* one machine with one copy. trip: there and back to the next one on the way */
  function createCache(name, next, trip, together) {
    const c = { name, copy: null, flight: null, hist: [[0, null]], keep(page) { c.copy = page; c.hist.push([w.now, page]); }, purge() { c.keep(null); c.flight = null; w.forgot?.(name); } }, until = (p, ms) => !!p && w.now < p.born + ms;
    function ask(who, done) {
      const asked = w.now, out = { trip: fly(name, next.name, trip / 2, 'ask', 0, () => next.get(who, (a) => {
        if (out.lost) return; const age = Math.ceil((w.now - a.born) / S) * S;                       // the header Age, in whole seconds
        out.trip = fly(next.name, name, trip / 2, a.status === OK ? 'page' : 'error', a.score, () => done(a.status === OK ? { status: OK, score: a.score, born: asked - age } : { status: a.status }));
      })) }; return out;
    }
    function takeOff(who) {
      const f = c.flight = { who, wait: [], land(page) {
        f.page = page; f.error = page?.status !== OK; if (c.flight === f) { c.flight = null; if (!f.error) { c.keep(page); f.kept = true; } }
        for (const go of f.wait) go();
      }, cancel() { f.out.lost = true; f.out.trip.lost = w.now; f.land(null); } };
      f.out = ask(who, f.land); return f;
    }
    c.get = (who, done) => {
      const old = c.copy; if (until(old, FRESH)) return done({ ...old, how: 'HIT' });
      if (!together) return void ask(who, (a) => { if (a.status === OK) c.keep(a); done({ ...a, how: 'MISS' }); });
      const first = !c.flight, f = c.flight || takeOff(who); if (until(old, FRESH + REFRESH)) return done({ ...old, how: 'STALE' });
      f.wait.push(() => {
        if (f.error && until(old, FRESH + IFERROR)) return done({ ...old, how: 'STALE-IF-ERROR' });
        if (first && f.page) return done({ ...f.page, how: 'MISS' });
        if (f.error) return done({ status: NOBODY, how: 'ERROR' });
        return f.kept ? done({ ...f.page, how: 'WAITED' }) : c.get(who, done);                        // purged on the way: ask again
      });
    };
    return c;
  }
  if (version === 2) w.region = createCache('region', server, FAR - NEAR, true);
  w.cities = Array.from({ length: cities }, (_, i) => createCache(i, w.region || server, w.region ? NEAR : FAR, version > 0));

  /* somebody wants to know the score */
  const over = (v) => { if (how.alone === false) for (const c of w.cities) if (c.flight?.who === v) c.flight.cancel(); };
  w.visit = (city, count = 1) => Array.from({ length: count }, () => {
    const v = { k: `v${n++}`, city, at: w.now, done: null, left: null }; w.visits.push(v);
    w.cities[city].get(v, (a) => { if (v.left !== null) return; Object.assign(v, { done: w.now, status: a.status, score: a.score, how: a.how }); if (a.how === 'STALE') later(60, () => over(v)); }); return v;
  });
  /* he closes the page */
  w.leave = (v) => { if (v.done !== null || v.left !== null) return false; v.left = w.now; over(v); return true; };
  /* the page has changed. The server tells all machines to forget it: the region first, then the cities */
  w.goal = () => { w.scores.push([w.now, ++w.score]); };
  w.setDown = (yes) => { w.down = yes; w.downs.push([w.now, yes]); };
  w.purge = () => {
    const all = (then) => { w.cities.forEach((c, i) => fly('server', i, 300 + i * 25, 'purge', 0, () => { c.purge(); if (i === w.cities.length - 1) then?.(); })); }, region = (then) => fly('server', 'region', 150, 'purge', 0, () => { w.region.purge(); then?.(); });
    if (!w.region) all(); else if (how.regionLast) all(region); else region(all);
  };
  /* what nobody needs any more */
  w.tidy = (ms = 4000) => { const old = w.now - ms, cut = (l) => { while (l.length > 1 && l[1][0] < old) l.shift(); }; cut(w.scores); cut(w.downs); w.cities.forEach((c) => cut(c.hist)); if (w.region) cut(w.region.hist); while (w.asks.length && w.asks[0] < old) { w.asks.shift(); w.dropped++; } w.visits = w.visits.filter((v) => (v.done ?? v.left ?? w.now) > old); w.trips = w.trips.filter((t) => (t.lost ?? t.at + t.ms) > old); };
  return w;
}
