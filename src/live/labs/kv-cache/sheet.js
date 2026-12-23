/* Where everything stands in the café: the app on the left, the website on the right, the slow database between them, and
   below them the shelf (the cache) with its dishes. story.js and live.js hand in a plain snapshot, and sheet(snapshot, room)
   turns it into a view for board.js. What board.js can not draw (the dishes, the rings, the edge, the people who wait) is in
   stage.js, which reads what stands in v.dish, v.fall, v.jam, v.edge and v.clock. */

export const MENU = { soup: '4.50', bread: '2.00', tea: '1.50', rice: '3.00', cake: '3.50', fish: '8.00', salad: '5.00', pie: '4.00', eggs: '2.50', cheese: '6.00', apple: '1.00', noodles: '7.00' };
export const DISHES = Object.keys(MENU);
export const say = (w) => w[0].toUpperCase() + w.slice(1);
export const clock = (ms) => { const s = Math.floor(ms / 1000), h = 12 + Math.floor(s / 3600); return `${h}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}`; };
export const seconds = (ms) => `${clock(ms)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
/* the robot's things have no name of their own: they are numbers under a cloche */
export const junk = (key) => key.startsWith('#');
export const price = (value) => (value === null || value === undefined ? '' : String(value));

/* a copy of what a shelf holds, for one picture */
export const dishes = (cache, now) => cache.list(now).map((d) => ({ ...d }));

const PLAN = {
  wide: { W: 14, H: 7.2, db: [7, 1.5], app: [2.75, 1.68], ask: [.85, 1.72], web: [11.25, 1.68], own: [13.15, 1.72], x0: .6, x1: 13.4, top: 3.35, tile: [1.8, 1.95], floor: 5.3, lower: .45, strip: [6.15, .8], two: [[.5, 6.3], [7.7, 13.5]], jam: [5.95, 3.08], step: .34 },
  slim: { W: 8, H: 5.9, db: [4, 1.3], app: [1.5, 1.35], ask: [.45, 1.38], web: [6.5, 1.35], own: [7.55, 1.38], x0: .1, x1: 7.9, top: 2.5, tile: [1.28, 1.55], floor: 4.05, lower: .4, strip: [4.95, .62], two: [[.08, 3.86], [4.14, 7.92]], jam: [3.6, 2.3], step: .26 },
};
export const plan = (narrow) => PLAN[narrow ? 'slim' : 'wide'];

/* where the tiles of one shelf stand: { at(i) -> [x, y], w, h, x0, x1, rows } */
export function places(p, narrow, version, n, count, span) {
  const [a, b] = span, width = b - a;
  if (version > 1) { const w = Math.min(p.tile[0], width / n), x = a + (width - w * n) / 2; return { at: (i) => [x + i * w, p.top], w, h: p.tile[1], x0: x, x1: x + w * n, rows: 1 }; }
  /* v0 and v1: no limit. The rows get lower as the shelf fills */
  const cols = version === 0 ? 3 : narrow ? 6 : 8, rows = Math.max(1, Math.ceil(count / cols)), w = width / cols, h = rows === 1 ? p.tile[1] : Math.min(p.tile[1], (p.H - p.top - .5) / rows);
  return { at: (i) => [a + (i % cols) * w, p.top + Math.floor(i / cols) * h], w, h, x0: a, x1: b, rows };
}

/* s: { version, now, shelves: [{ id, list, n, off, name, dead }], strip: [{ id, words }] | null, asker, owner: { says, bad },
   db: { act, hot }, app: { off }, web: { off }, sends: [], jam: [], marks: [], labels: [], focus: Set of brick keys, bytes: [], printer, fall: [] } */
export function sheet(s, room = {}) {
  const narrow = !!room.narrow, p0 = plan(narrow), low = s.version < 3 ? p0.lower : 0, p = { ...p0, top: p0.top + low, floor: p0.floor + low, tile: [p0.tile[0], p0.tile[1] + low] }, v = { size: [p.W, p.H], boxes: [], trays: [], bricks: [], links: [], labels: [], marks: [], sends: s.sends || [] };
  const box = (k, kind, at, more) => v.boxes.push({ k, kind, at, ...more });
  box('db', 'db', p.db, { name: narrow ? 'Database' : 'The database', sub: 'far away, slow', act: s.db?.act ?? 0, hot: s.db?.hot ?? 0, focus: s.db?.focus, size: narrow ? .95 : 1 });
  box('app', 'phone', p.app, { name: narrow ? 'App' : 'The app', act: s.app?.act ?? .15, off: s.app?.off, focus: s.app?.focus, size: narrow ? .95 : 1 });
  box('web', 'laptop', p.web, { name: narrow ? 'Website' : 'The website', act: s.web?.act ?? .15, off: s.web?.off, focus: s.web?.focus, size: narrow ? .95 : 1 });
  if (s.asker) { box('ask', 'person', p.ask, { name: s.asker.name, act: 0, size: narrow ? .8 : .95 }); if (s.asker.says) v.marks.push({ k: 'ask', to: 'ask', text: s.asker.says, tone: s.asker.bad ? 'bad' : 'plain', side: 'top' }); }
  if (s.owner) { box('own', 'person', p.own, { name: s.owner.name, act: 0, size: narrow ? .8 : .95 }); if (s.owner.says) v.marks.push({ k: 'own', to: 'own', text: s.owner.says, tone: s.owner.bad ? 'bad' : 'plain', side: 'top' }); }

  /* the cables: to the database, and to the shelf that each of them asks */
  v.links.push({ from: 'app', to: 'db', plain: true, soft: true, dim: s.app?.off }, { from: 'web', to: 'db', plain: true, soft: true, dim: s.web?.off });
  const two = s.shelves.length > 1;
  v.dish = [];
  for (const [j, shelf] of s.shelves.entries()) {
    const span = two ? p.two[j] : [p.x0, p.x1], n = shelf.n || 6, spot = places(p, narrow, s.version, n, shelf.list.length, span), name = `shelf-${shelf.id}`;
    const floor = Math.max(p.floor, p.top + spot.h * spot.rows + .1);
    v.trays.push({ k: name, at: [spot.x0, p.top], size: [spot.x1 - spot.x0, floor - p.top], look: 'shelf', name: shelf.name, short: shelf.short, sub: shelf.sub, off: shelf.dead, side: 'front', focus: shelf.focus });
    v.links.push({ from: two ? (j ? 'web' : 'app') : 'app', to: name, sides: ['bottom', 'top'], plain: true, dim: shelf.dead || s.app?.off });
    if (!two && s.version > 0) v.links.push({ from: 'web', to: name, sides: ['bottom', 'top'], plain: true, dim: shelf.dead || s.web?.off });
    if (s.version > 1) v.edge = { x: spot.x1, y0: p.top, y1: floor, off: shelf.dead };
    shelf.list.forEach((d, i) => {
      const at = spot.at(s.version < 2 ? d.cell : i), k = `${shelf.id}:${d.key}`, rank = s.version > 1 ? i : 0, heat = d.over ? .08 : Math.max(.22, .85 - rank * .12);
      v.bricks.push({ k, at, size: [spot.w, spot.h], heat, tone: d.over ? [120, 132, 144] : junk(d.key) ? [150, 160, 176] : undefined, focus: s.focus?.has(k), from: shelf.from?.[d.key], enter: shelf.from?.[d.key] ? undefined : 'drop', press: s.press && !junk(d.key) ? `dish:${d.key}` : undefined });
      v.dish.push({ k, key: d.key, value: price(d.value), rest: d.over ? 0 : d.rest, over: d.over, timed: d.end !== null && d.end !== undefined });
    });
    /* empty places of a shelf with a limit */
    if (s.version > 1) for (let i = shelf.list.length; i < n; i++) v.trays.push({ k: `${name}-${i}`, at: [spot.at(i)[0] + spot.w * .1, p.top + spot.h * .12], size: [spot.w * .8, spot.h * .8], look: 'zone' });
  }

  /* v3: the strip of paper, newest line next to the printer */
  if (s.strip) {
    const [y, h] = p.strip, px = narrow ? .12 : .5, pw = narrow ? .8 : .95;
    box('printer', 'printer', [px + pw / 2, y + h - .02], { act: s.printing ? 1 : .1, size: narrow ? .9 : 1.05 });
    const wide = narrow ? 1.92 : 2.62, x = px + pw + (narrow ? .06 : .18), most = Math.floor((p.W - x + .06) / wide);
    v.paper = { x: px + pw - .1, y, w: p.W - px - pw, h };
    s.strip.slice(-most).reverse().forEach((l, i) => v.bricks.push({ k: `l${l.id}`, at: [x + i * wide, y + .04], size: [wide - .06, h - .08], text: line(l.words, narrow, s.seconds), short: line(l.words, true), mono: true, solid: true, big: .8, from: 'printer', dim: i > 2, focus: s.focus?.has(`l${l.id}`) }));
    if (!(narrow && s.seconds)) v.labels.push({ k: 'papername', at: [x + .02, y - (narrow ? .14 : .16)], text: narrow ? 'The strip, newest first' : 'The strip of paper, the newest line first', align: 'left', size: .9, tone: 'plain' });
  }

  /* pieces of a command on their way (v1): { k, text, at: 'app' | 'way' | 'buffer' | 'whole' } */
  for (const b of s.bytes || []) {
    const behind = s.bytes.some((o) => o.at === 'buffer');
    const spot = narrow ? { app: [.1, 2.44], way: behind ? [.1, 2.5] : [2.0, 2.44], buffer: [2.0, 2.5], second: [3.95, 2.5] } : { app: [2.6, 2.6], way: behind ? [2.95, 2.85] : [4.6, 2.75], buffer: [4.9, 3.0], second: [6.85, 3.0] };
    v.bricks.push({ k: b.k, at: spot[b.at], size: narrow ? [1.85, .42] : [1.9, .45], text: b.text, mono: true, tone: b.tone, solid: b.solid, big: .85, focus: b.focus });
  }
  if (s.buffer) v.labels.push({ k: 'buffer', at: narrow ? [2.0, 3.12] : [4.9, 3.62], text: s.buffer, align: 'left', size: .9, tone: 'plain' });

  if (s.clock !== false) v.clock = { at: narrow ? [5.02, .4] : [8.5, .5], text: s.seconds ? seconds(s.now) : clock(s.now) };
  if (s.jam?.length) v.jam = { list: s.jam, from: p.jam, step: p.step };
  if (s.fall?.length) v.fall = s.fall.map((f) => { const span = two ? p.two[0] : [p.x0, p.x1], spot = places(p, narrow, s.version, s.shelves[0].n || 6, 0, span); return { ...f, at: [spot.x1 - spot.w, p.top], w: spot.w, h: spot.h, ground: Math.min(p.H - .25, p.top + spot.h + 1.1) }; });
  for (const m of s.marks || []) v.marks.push(m);
  for (const l of s.labels || []) v.labels.push(typeof l === 'function' ? l(p, narrow) : l);
  return v;
}

/* a line of the log, in the words of the strip */
export function line(words, short = false, secs = false) {
  const [name, key, value, unit, time] = words, k = junk(key) ? `thing ${key.slice(1)}` : key;
  if (name === 'DEL') return `DEL ${k}`;
  if (name === 'PEXPIREAT') return short ? `${k} new end` : `${k} ends at ${clock(+value)}`;
  if (unit === 'PX') return short ? `${k} ${value}` : `${k} ${value} for ${Math.round(+time / 1000)} s`;
  if (short || unit === undefined) return `${k} ${value}`;
  return `${k} ${value} to ${(secs ? seconds : clock)(+time)}`;
}
