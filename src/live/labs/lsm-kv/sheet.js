/* Where everything stands. Every customer has a column, in the order of the alphabet, and every file is a row, the newest
   on top. So who looks down a column from above meets the newest brick of that customer first. That is the whole lab.

   lines(store) copies what is needed for a picture, sheet(...) turns it into a view for board.js, strip(...) does the same for v0. */
const three = 'ada ali ana bea ben bob cem cleo cora dan dia dora eda eli eva fay finn flo gia gus gwen hal hana hugo ida ines ivo jan joe jon kai kim kofi lea lina lou max mia moe nia nils noa ola oli oscar pam paul pia qadir qi quinn ray rita rosa sam sia sven tara tim tom ulf uma uri vera vic vito wim wren wu xavi xena xu yara yoko yuri zara zeno zoe';
export const NAMES = three.split(' '), TWELVE = 'ana ben cem dia eli fay gus hal ida jon kim lou'.split(' ');
/* nobody whose name begins with Q, X or Y is a customer: their columns stay empty */
export const strange = (key) => 'qxy'.includes(key[0]), CUSTOMERS = NAMES.filter((n) => !strange(n)), STRANGERS = NAMES.filter(strange);
export const say = (key) => key[0].toUpperCase() + key.slice(1);

export const lines = (store) => ({ version: store.version, keys: store.keys, log: [...store.log], memtable: [...store.memtable.values()], files: store.files.map((f) => ({ ...f })) });

/* the places, in units of the board */
const PLAN = {
  wide: { W: 14, H: 7.2, x0: 2.3, x1: 12.7, feet: 1.02, names: 1.36, mem: [1.5, .74], log: [2.56, .46], files: 3.3, end: 7.12, most: .92 },
  slim: { W: 14, H: 7.6, x0: 2.5, x1: 12.6, feet: 1.12, names: 1.62, mem: [1.78, .86], log: [2.86, .56], files: 3.62, end: 7.5, most: .92 },
};
/* roomy: while there are only a few files, everything is larger */
export const plan = (narrow, roomy) => { const p = PLAN[narrow ? 'slim' : 'wide']; return roomy ? { ...p, mem: [p.mem[0], 1.05], log: [p.mem[0] + 1.42, .7], files: p.mem[0] + 2.44, most: 1.12 } : p; };

/* s: lines(store). Options: names (which columns there are), files (other rows than the store has, for a merge under way), hide (ids that are drawn elsewhere),
   foot: how much room stays free at the bottom */
export function sheet(s, { names = TWELVE, room = {}, rows = s.files, foot = 0, roomy = false } = {}) {
  const p = plan(room.narrow, roomy), cw = (p.x1 - p.x0) / names.length, rank = new Map(names.map((n, i) => [n, i])), X = (key) => p.x0 + rank.get(key) * cw, many = names.length > 30, big = cw > .5;
  const trays = [], bricks = [], labels = [], seen = new Set(), cover = (r) => { const old = seen.has(r.key); seen.add(r.key); return old; };
  const put = (r, y, h, more) => { if (!rank.has(r.key)) return; const grave = r.value === null, text = r.value ?? ''; bricks.push({ k: `r${r.id}`, id: r.id, at: [X(r.key), y], size: [cw, h], text: big && !grave && !room.narrow ? text : null, figure: big && !grave && room.narrow ? text : null, grave, name: r.key, tone: grave ? [96, 108, 122] : undefined, ...more }); };

  /* names on top, or a letter over every three of them */
  if (!many) names.forEach((n, i) => labels.push({ k: `n${n}`, at: [p.x0 + (i + .5) * cw, p.names], text: room.narrow ? n[0].toUpperCase() : say(n), size: room.narrow ? 1 : 1.02, tone: 'plain' }));
  /* the table in memory: glass */
  const [my, mh] = p.mem; trays.push({ k: 'mem', at: [p.x0, my], size: [p.x1 - p.x0, mh], slots: [names.length, 1], inset: 0, cells: !many, name: 'Memtable', sub: 'in memory', side: 'left', tone: 'ask' });
  for (const r of s.memtable) { cover(r); put(r, my, mh); }
  /* the log: on the disk, in the order in which the records came */
  const [ly, lh] = p.log, lw = many ? .42 : cw, room1 = Math.floor((p.x1 - p.x0) / lw); trays.push({ k: 'log', at: [p.x0, ly], size: [p.x1 - p.x0, lh], cells: false, inset: 0, name: 'Log', sub: 'on the disk', side: 'left' });
  s.log.slice(-room1).forEach((r, i) => bricks.push({ k: `l${r.id}`, at: [p.x0 + i * lw, ly], size: [lw, lh], text: many ? null : r.value === null ? say(r.key) : `${say(r.key)} ${r.value}`, short: many ? null : say(r.key)[0], big: .68, tone: r.value === null ? [96, 108, 122] : undefined, solid: true }));

  /* the files. A file that holds more memtables is a little thicker */
  const thick = (f) => 1 + .32 * Math.log2(f.last - f.first + 1) / 2, sum = rows.reduce((n, f) => n + thick(f), 0) || 1, free = p.end - foot - p.files, unit = Math.min(p.most, free / sum), at = {}; let y = p.files;
  const scale = (room.H || 477) / p.H, every = Math.max(1, Math.ceil((room.narrow ? 12.5 : 15.5) / (unit * scale)));
  for (const [i, f] of rows.entries()) {
    const h = unit * thick(f), gap = Math.min(.08, h * .12), one = f.last === f.first; at[f.k] = [y, h - gap]; const tall = h * scale > 40, named = f.older || i % every === 0;
    trays.push({ k: `f${f.k}`, at: [p.x0, y], size: [p.x1 - p.x0, h - gap], cells: false, inset: 0, name: !named ? undefined : f.older ? `${f.older} older files` : one ? `File ${f.first}` : room.narrow ? `${f.first}-${f.last}` : `Files ${f.first} to ${f.last}`, short: !named ? undefined : f.older ? `${f.older} more` : one ? String(f.first) : `${f.first}-${f.last}`, sub: tall && !room.narrow && !one ? 'merged' : undefined, side: 'left', card: s.version > 1 && f.filter ? f.filter : null, half: f.half });
    for (const r of f.records) { const old = cover(r); put(r, y, h - gap, f.half ? { k: `m${r.id}`, from: `r${r.id}` } : { solid: true, dim: old }); } y += h;
  }
  return { size: [p.W, p.H], trays, bricks, labels, at, X, cw, plan: p, many };
}

/* v0: one record after the other, line by line */
export function strip(log, { room = {}, per = 12, top = 2.6, end = 7, most = 1 } = {}) {
  const x0 = .5, w = (13 / per), n = Math.max(1, Math.ceil(log.length / per)), h = Math.min(most, (end - top) / n), gap = Math.min(.1, h * .1);
  const at = (i) => [x0 + (i % per) * w, top + Math.floor(i / per) * h];
  return { size: [14, 7.2], strip: { x0, w, h: h - gap, step: h, top, per, n: log.length }, bricks: log.map((r, i) => ({ k: `l${r.id}`, at: at(i), size: [w, h - gap], solid: true, text: w > .4 ? `${say(r.key)} ${r.value ?? 'gone'}` : null, short: say(r.key)[0], big: per > 8 ? .68 : 1 })), trays: [], labels: [] };
}
