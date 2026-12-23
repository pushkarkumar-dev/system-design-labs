/* The write-ahead log of labs/wal in the browser: the same bytes on the disk and the same rules as the Rust code.
   Nothing here knows about pictures. labs/wal/tests/page.rs opens the files this makes with the real code and
   checks that the same records come back. */

export const MAGIC = 0xAB, HEAD = 9;                    // mark (1), checksum (4), length (4), then the data

const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let i = 0; i < 8; i++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function crc32(bytes) { let c = 0xFFFFFFFF; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

const word = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24], read = (b, i) => (b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24) >>> 0;
export function encode(text) { const data = new TextEncoder().encode(text); return Uint8Array.from([MAGIC, ...word(crc32(data)), ...word(data.length), ...data]); }
export const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0').toUpperCase());

/* v1.rs recover(): read record after record and stop at the first one that is not whole */
export function scan(bytes) {
  const records = []; let at = 0, why = null;
  while (at < bytes.length) {
    if (at + HEAD > bytes.length) { why = 'short'; break; }
    if (bytes[at] !== MAGIC) { why = 'mark'; break; }
    const sum = read(bytes, at + 1), length = read(bytes, at + 5), end = at + HEAD + length;
    if (end > bytes.length) { why = 'short'; break; }
    const data = bytes.subarray(at + HEAD, end); if (crc32(data) !== sum) { why = 'checksum'; break; }
    records.push({ text: new TextDecoder().decode(data), start: at, end }); at = end;
  }
  return { records, good: at, why };
}
const join = (list) => { const out = new Uint8Array(list.reduce((n, b) => n + b.length, 0)); let i = 0; for (const b of list) { out.set(b, i); i += b.length; } return out; };

/* One log. A record is { id, n, col, text, bytes, at, ok }: `n` is its offset, `col` its place in the picture, `at`
   the floor it is on ('program', 'system', 'ride', 'disk'), `ok` says that its writer was told OK. `left` is how many
   of its bytes are on the disk when it is torn.
   how: { version 0..3, segment: bytes of a full file (v3), sync: false leaves out sync_all, cut: false leaves the torn end in the file } */
export function createLog(how) {
  const log = { how, files: [{ first: 0, list: [] }], next: 0, note: 0, waiting: 0, dead: false, ids: 0 };
  const all = () => log.files.flatMap((f) => f.list), open = () => log.files.at(-1), last = () => log.files.findLast((f) => f.list.length)?.list.at(-1);
  /* what is not on the disk yet is always at the end */
  const on = (...floors) => { const out = []; for (let i = log.files.length - 1; i >= 0; i--) for (let j = log.files[i].list.length - 1; j >= 0; j--) { const r = log.files[i].list[j]; if (r.at === 'disk') return out.reverse(); if (floors.includes(r.at)) out.push(r); } return out.reverse(); };
  const size = (f) => f.list.reduce((n, r) => n + r.bytes.length, 0);

  log.all = all; log.on = on; log.last = last;
  /* append: into the program's own buffer. v3 closes a full file first, but never in the middle of a group */
  log.append = (text, more = {}) => {
    if (how.version === 3 && size(open()) >= how.segment && !log.waiting) log.files.push({ first: log.next, list: [] });
    const before = last(), n = log.next++, r = { id: log.ids++, n, col: before ? before.col + 1 : n, text, bytes: encode(text), at: 'program', ok: false, ...more }; open().list.push(r); log.waiting++; return r;
  };
  log.flush = () => { const l = on('program'); for (const r of l) r.at = 'system'; return l; };
  log.ride = () => { const l = on('system'); for (const r of l) r.at = 'ride'; return l; };
  log.land = () => { const l = on('ride'); for (const r of l) r.at = 'disk'; log.waiting = on('program', 'system').length; return l; };
  /* the system also writes its memory to the disk by itself, whenever it likes */
  log.drift = () => { log.ride(); return log.land(); };

  /* the program is gone: its memory too. What the system already has stays, and a restart can read it */
  log.kill = () => { const l = how.version ? on('program') : all(); drop(l); for (const r of on('ride')) r.at = 'system'; log.dead = 'program'; return l; };
  /* no power: both floors of memory are gone. A ride that was under way got `part` of its bytes to the disk */
  log.plug = (part = 0) => {
    const l = how.version ? on('program', 'system') : all(), going = on('ride'); let left = Math.floor(going.reduce((n, r) => n + r.bytes.length, 0) * part); drop(l);
    for (const r of going) { const n = Math.min(left, r.bytes.length); left -= n; if (n === r.bytes.length) r.at = 'disk'; else if (n) { r.at = 'disk'; r.left = n; } else { l.push(r); drop([r]); } }
    log.dead = 'power'; return l;
  };
  const drop = (l) => { for (const r of l) { r.gone = true; for (const f of log.files) { const i = f.list.indexOf(r); if (i >= 0) f.list.splice(i, 1); } } };
  /* one bit of the data is not what was written any more */
  log.flip = (r) => { r.bytes = r.bytes.slice(); r.bytes[HEAD] ^= 1; r.hurt = true; };

  const bytesOf = (f) => join(f.list.map((r) => (r.left ? r.bytes.subarray(0, r.left) : r.bytes)));
  log.bytes = () => log.files.map((f) => ({ first: f.first, bytes: bytesOf(f) }));

  /* start again: { back, cut, why, refused }. `back` are the records the program reads, `cut` what it cuts off */
  log.open = () => {
    const out = { back: [], cut: [], why: null, refused: null, files: log.files.length };
    if (!how.version) { log.files = [{ first: 0, list: [] }]; log.next = 0; log.waiting = 0; log.dead = false; return out; }
    out.old = log.forget();                             // deleting that a crash had cut short
    for (let i = 0; i < log.files.length; i++) {
      const f = log.files[i], bytes = bytesOf(f), got = scan(bytes), closed = i < log.files.length - 1;
      /* a file may hold a torn piece in the middle, when nobody cut it off: records are found by where they start */
      const starts = new Map(); let p = 0; for (const r of f.list) { starts.set(p, r); p += r.left || r.bytes.length; }
      const good = got.records.map((q) => starts.get(q.start)), bad = f.list.filter((r) => !good.includes(r));
      if (closed && bad.length) { out.refused = { file: f.first, record: good.length + 1, of: f.list.length, hit: bad[0] }; return out; }
      out.back.push(...good); if (bad.length) { out.why = got.why; out.hit = bad[0]; if (how.cut === false) out.unread = bad; else { out.cut = bad; drop(bad); } }
      log.next = f.first + good.length;
    }
    for (const r of on('system')) r.at = 'disk';        // recover_and_truncate() ends with an fsync
    log.waiting = 0; log.dead = false; out.back = out.back.filter((r) => r.n >= log.note); return out;
  };

  /* v3: the database has saved everything before `n` itself. First the note, then the old files go */
  log.write_note = (n) => { log.note = n; };
  log.old = () => log.files.filter((f, i) => log.files[i + 1] && log.files[i + 1].first <= log.note);
  log.forget = () => { const l = log.old(); log.files = log.files.filter((f) => !l.includes(f)); return l; };
  return log;
}
