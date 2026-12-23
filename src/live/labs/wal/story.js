/* The four episodes of the page, one for each version. Every step says one sentence, names the line of Rust it
   belongs to and gives the picture after it. The records are real (log.js), so what comes back after a crash is what
   the scan of the real bytes finds, not what the script would like. */
import { createLog, hex, scan } from './log.js';

const LEVEL = { program: 1, system: 2, ride: 3, disk: 3 };
export const FLOORS = [['Customers', ''], ['The program', 'its own buffer'], ['The system', 'its memory'], ['The disk', 'stays without power']];
const who = (name, pays) => ({ name, pays, text: `${name.toLowerCase()} ${pays}` });
const ANA = who('Ana', 40), BEN = who('Ben', 7), CEM = who('Cem', 12), DIA = who('Dia', 25), ELI = who('Eli', 9), FAY = who('Fay', 30), GUS = who('Gus', 5), HAL = who('Hal', 18);

/* how many records a restart would find right now, by reading the bytes. v0 has no file */
const left = (log) => (log.how.version ? log.bytes().reduce((n, f) => n + scan(f.bytes).records.length, 0) : log.all().length);

/* one episode: `now` is the world, step() writes down a sentence, a line of code and the picture */
function episode(version, columns, how = {}) {
  const log = createLog({ version, segment: 44, ...how }), steps = [], now = { people: [], power: 1, dead: false, safe: 0, more: {} }, lost = [];
  const floors = FLOORS.map(([n, s], i) => [n, !version && i > 1 ? 'not used yet' : s]);
  const come = (p, hold = true) => { const q = { ...p, k: p.name, col: (log.last()?.col ?? (log.next || 0) - 1) + 1 + now.people.filter((x) => x.hold).length, hold, ok: false, lost: false, mute: 0 }; now.people.push(q); return q; };
  const append = (q, more) => { const r = log.append(q.text, { by: q.name, short: q.name[0], ...more }); q.hold = false; q.r = r; return r; };
  const okay = (...l) => { for (const q of l) { q.ok = true; q.r.ok = true; } };
  const view = (extra) => ({
    version, columns, cam: 0, power: now.power, on: [1, now.dead === 'program' ? 0 : 1, version ? 1 : 0, version ? 1 : 0],
    floors: floors.map(([n, s], i) => [n, i === 1 && now.dead === 'program' ? 'killed' : (i === 1 || (i === 2 && version)) && now.dead === 'power' ? 'no power' : s]),
    people: now.people.map((q) => ({ k: q.k, col: q.col, name: q.name, ok: q.ok, lost: q.lost, mute: q.mute, hold: q.hold })),
    bricks: log.all().map((r) => ({ k: r.id, col: r.col, lev: LEVEL[r.at], text: r.text, short: r.short, by: r.by, n: r.n, solid: r.at === 'disk', left: r.left ? r.left / r.bytes.length : 1, bytes: hex(r.bytes), hurt: r.hurt, ...(now.more[r.id] || {}) })),
    safe: version ? now.safe : null, ...(version === 3 ? { files: log.files.map((f, i) => { const next = log.files[i + 1], from = f.list[0]?.col ?? f.first; return { k: f.first, from, to: f.list.length ? f.list.at(-1).col + 1 : from + 1, name: `${f.first}.log`, shut: !!next, old: !!next && next.first <= log.note }; }) } : {}), ...extra,
  });
  const step = (say, at, extra = {}) => { const { ask, sound = 'step', key = false, ...rest } = extra; steps.push({ say, at, view: view(rest), ask, sound, key }); };
  const rail = (l, lev) => ({ from: l[0].col, to: l.at(-1).col + 1, lev });
  return { log, now, steps, lost, come, append, okay, step, rail, saved: () => { now.safe = (log.last()?.col ?? -1) + 1; } };
}

function v0() {
  const e = episode(0, 5), { log, now, step, come, append, okay } = e;
  const ana = come(ANA); step('Ana pays 40 in your shop. The shop must never forget that, so it goes into a log first.', ['v0-append', 'pub fn append(']);
  step('The log is empty, so this record gets number 0.', ['v0-append', 'let offset', 'self.records.len()']);
  append(ana); step('The record goes into a list. The list is in the memory of the program.', ['v0-append', 'self.records.push', 'self.records.push(data.to_vec())']);
  okay(ana); step('Ana hears OK. That was quick, because only memory had to change.', ['v0-append', 'offset', null, 6], { sound: 'yes', key: true });
  const ben = come(BEN), cem = come(CEM); append(ben); append(cem); okay(ben, cem); step('Ben pays 7 and Cem pays 12. Two more records, and two more OKs.', ['v0-append', 'pub fn append(']);
  now.dead = 'program'; log.kill(); for (const q of [ana, ben, cem]) q.lost = true;
  step('The program is killed, and nothing comes back. The list was in its memory.', null, { crash: 'program', sound: 'off', key: true, ask: { text: 'Now the program is killed. Three people heard OK. **How many payments come back?**', options: [['All three', 3], ['Only the last one', 1], ['None', 0]], truth: left(log) } });
  log.open(); now.dead = false; step('The shop starts again with an empty log. Three people were told OK, and nothing is left of it.', ['v0-append', 'Self { records: Vec::new() }', 'Vec::new()'], { sound: 'soft' });
  return { steps: e.steps, end: { bad: true, say: '<b>Three broken promises.</b> A record has to go to a place that stays.', go: 'Next: v1, a file' } };
}

function v1() {
  const e = episode(1, 5), { log, now, step, come, append, okay, rail } = e, A = 'v1-append', zoom = (r, parts) => { now.more = { [r.id]: { zoom: true, parts } }; };
  const ana = come(ANA); step('The same shop, now with a file. Two floors are new, and only the lowest one stays without power.', [A, 'pub fn append(']);
  step('Ana pays 40. The record gets number 0, as before.', [A, 'let offset']);
  const a = append(ana); zoom(a, 0); step('First a checksum: four bytes that are worked out from the data. Later they tell if the data is still right.', [A, 'let crc', 'checksum(data)']);
  zoom(a, 1); step('The record begins with a fixed byte, AB. It says: a record starts here.', [A, '[MAGIC]', '&[MAGIC]'], { sound: 'soft' });
  zoom(a, 2); step('Then the four bytes of the checksum.', [A, 'crc.to_le_bytes', '&crc.to_le_bytes()'], { sound: 'soft' });
  zoom(a, 3); step('Then the length. It says that 6 bytes of data follow.', [A, 'len.to_le_bytes', '&len.to_le_bytes()'], { sound: 'soft' });
  zoom(a, 4); step('And the data. So far, all of this is in the buffer of the program.', [A, 'write_all(data)', 'data'], { sound: 'soft' });
  now.more = {}; log.flush(); step('flush hands it to the operating system. That looks saved, but this floor is memory too.', [A, 'self.writer.flush()', 'flush()'], { key: true });
  let l = log.ride(); step('sync_all waits while the record rides down to the disk. This is the slow part.', [A, 'sync_all()', 'sync_all()'], { lift: rail(l, 3), ride: 1500, sound: 'ride' });
  log.land(); e.saved(); okay(ana); step('Now the yellow line moves. Only now Ana hears OK.', [A, 'Ok(offset)'], { landed: true, sound: 'yes', key: true });
  const ben = come(BEN); append(ben); step('Ben pays 7. The same way down, step by step.', [A, 'write_all(data)', 'data']);
  log.flush(); l = log.ride(); step('Ben waits for a ride too. Every record gets a ride of its own.', [A, 'sync_all()', 'sync_all()'], { lift: rail(l, 3), ride: 1200, sound: 'ride' });
  log.land(); e.saved(); okay(ben); step('The line moves, and Ben hears OK.', [A, 'Ok(offset)'], { landed: true, sound: 'yes', key: true });
  const cem = come(CEM), c = append(cem); log.flush(); l = log.ride(); now.more = { [c.id]: { lev: 2.62 } }; step('Cem pays 12. The record is on its ride down, and then the power fails.', [A, 'sync_all()', 'sync_all()'], { lift: rail(l, 2.62), ride: 900, sound: 'ride' });
  now.more = {}; log.plug(.8); now.power = 0; now.dead = 'power'; cem.mute = 2;
  step('Ana and Ben come back. The record of Cem is torn: only a part of it reached the disk.', null, { landed: true, crash: 'power', sound: 'off', key: true, ask: { text: 'Power failed here. **Which of these payments come back?**', options: [['All three', 3], ['Ana and Ben', 2], ['None', 0]], truth: left(log) } });
  now.power = 1; now.dead = false; step('The power is back. The log reads its file from the start, one record after the other.', ['v1-open', 'match reader.read_exact', 'read_exact(&mut header)'], { beam: 0, landed: true });
  const seen = (r) => { now.more[r.id] = { tick: true }; }, back = log.all(); seen(back[0]); step('Ana: the mark is there, and the checksum fits the data. This record is whole.', ['v1-open', 'checksum(&data)', 'checksum(&data) != stored_crc'], { beam: 1, landed: true });
  seen(back[1]); step('Ben: whole as well.', ['v1-open', 'records.push', 'records.push(LogRecord::new(offset, &data))'], { beam: 2, landed: true });
  now.more[back[2].id] = { hurt: true }; step('The third record says that 6 bytes follow, but the file ends after 3. It is torn.', ['v1-open', 'length as u64 > file_len', 'length as u64 > file_len'], { beam: 2.75, landed: true, sound: 'no' });
  const got = log.open(); e.got = got; step('The torn piece is cut off, so that the next record can start right after Ben.', ['v1-cut', 'file.set_len', 'file.set_len(valid_len)'], { cut: true, landed: true, key: true });
  now.more = {}; now.people = [ana, ben]; step('Two people heard OK, and two payments are back. Cem never heard OK, and pays again.', ['v1-cut', 'Ok(records)'], { landed: true, sound: 'yes' });
  return { steps: e.steps, back: got.back.length, end: { say: '<b>No broken promise.</b> But everybody waits for a ride of their own, and the queue grows.', go: 'Next: v2, share the ride' } };
}

function v2() {
  const e = episode(2, 7), { log, now, step, come, append, okay, rail } = e;
  const ana = come(ANA), a = append(ana); log.flush(); let l = log.ride(); now.more = { [a.id]: { lev: 2.45 } }; const four = [BEN, CEM, DIA, ELI].map((p) => come(p));
  step('It is Saturday. The record of Ana is on its ride, and four more people already wait.', ['v2-group', 'inbox.recv()', 'inbox.recv()'], { lift: rail(l, 2.45), ride: 900, sound: 'ride' });
  now.more = {}; log.land(); e.saved(); okay(ana); step('The ride is over. The log does not take the next one alone. It collects everybody who waits.', ['v2-group', 'inbox.recv_timeout(', 'inbox.recv_timeout('], { landed: true, sound: 'yes' });
  l = four.map((q) => append(q)); step('Four records go into the buffer of the program. No ride yet, and no OK.', ['v2-write', 'let offsets', 'log.append(&job.data)'], { landed: true });
  log.flush(); step('flush takes all four of them one floor down.', ['v2-commit', 'self.writer.flush()', 'flush()'], { landed: true });
  l = log.ride(); step('One ride is enough for all four. It takes about as long as a ride with one record.', ['v2-commit', 'sync_all()', 'sync_all()'], { lift: rail(l, 3), ride: 1500, sound: 'ride', key: true, ask: { text: 'Four records wait for the disk. **How many rides do they need?**', options: [['Four', 4], ['Two', 2], ['One', 1]], truth: four.length / l.length } });
  log.land(); e.saved(); step('The yellow line jumps by four records at once.', ['v2-write', 'saved.store', 'saved.store('], { landed: true, sound: 'hit' });
  okay(...four); step('And only now the log answers, all four of them together.', ['v2-write', 'job.answer.send', 'send(answer)'], { landed: true, sound: 'yes', key: true });
  const late = [FAY, GUS].map((p) => come(p)); late.forEach((q) => append(q)); step('Fay and Gus pay. Their records are in the buffer, and then the program is killed.', ['v2-write', 'let offsets', 'log.append(&job.data)'], { landed: true });
  log.kill(); now.dead = 'program'; late.forEach((q) => { q.mute = 2; }); step('Five come back. The records of Fay and Gus were in the memory of the program only.', null, { crash: 'program', landed: true, sound: 'off', key: true, ask: { text: 'The program was killed here. **How many of the seven payments come back?**', options: [['Seven', 7], ['Five', 5], ['None', 0]], truth: left(log) } });
  const got = log.open(); e.got = got; now.dead = false; now.more = Object.fromEntries(got.back.map((r) => [r.id, { tick: true }])); step('Five people heard OK, and five payments are back. Fay and Gus got no answer, so they pay again.', ['v1-cut', 'Ok(records)'], { landed: true, beam: 5, sweep: 1100, sound: 'yes' });
  return { steps: e.steps, back: got.back.length, end: { say: '<b>No broken promise, and a short queue.</b> One thing is left: this file only grows.', go: 'Next: v3, throw old files away' } };
}

function v3() {
  const e = episode(3, 8.4), { log, now, step, come, append, okay, rail } = e, down = () => { log.flush(); log.ride(); log.land(); e.saved(); };
  for (const p of [ANA, BEN, CEM, DIA, ELI, FAY]) { const r = log.append(p.text, { by: p.name, short: p.name[0], ok: true }); r.ok = true; down(); }
  step('Now the log is cut into files. Every file is named after the number of its first record.', ['v3-append', 'self.active_bytes >= self.max_bytes']);
  const gus = come(GUS), hal = come(HAL); step('Gus and Hal pay. File 3 is full, so the log closes it and starts file 6.', ['v3-append', 'self.roll()', 'self.roll()'], { files: [{ k: 0, from: 0, to: 3, name: '0.log', shut: true }, { k: 3, from: 3, to: 6, name: '3.log', shut: true }, { k: 6, from: 6, to: 7, name: '6.log' }] });
  append(gus); append(hal); log.flush(); const l = log.ride(); step('Their records are the first two in the new file.', ['v3-commit', 'sync_all()', 'sync_all()'], { lift: rail(l, 3), ride: 1200, sound: 'ride' });
  log.land(); e.saved(); okay(gus, hal); step('Both hear OK. So far, a restart would read all eight records.', ['v2-write', 'job.answer.send', 'send(answer)'], { landed: true, sound: 'yes', key: true });
  log.write_note(6); step('The shop has saved the first six payments in its own table. The log notes that: checkpoint 6.', ['v3-note', 'write_checkpoint(', 'write_checkpoint('], { landed: true, flag: { col: 6, t: 'checkpoint 6' }, key: true });
  log.plug(0); now.power = 0; now.dead = 'power'; step('The power fails, and nothing is lost. The note is on the disk, so the next start knows which files can go.', null, { crash: 'power', landed: true, sound: 'off', flag: { col: 6, t: 'checkpoint 6' }, key: true, ask: { text: 'The power fails right after the note. The old files are still there. **What is lost?**', options: [['Files 0 and 3', 6], ['Gus and Hal', 2], ['Nothing', 0]], truth: 8 - left(log) } });
  now.power = 1; now.dead = false; const got = log.open(); e.got = got; step('The next start reads the note first, and deletes files 0 and 3.', ['v3-open', 'drop_before(', 'drop_before(dir, &mut segments, start)'], { cut: true, landed: true, flag: { col: 6, t: 'checkpoint 6' }, key: true });
  now.more = Object.fromEntries(got.back.map((r) => [r.id, { tick: true }])); step('Then it reads two records and not eight. The other six are in the table.', ['v3-open', 'recovered.retain', 'r.offset >= start'], { landed: true, beam: 8, sweep: 900, flag: { col: 6, t: 'checkpoint 6' }, sound: 'yes' });
  return { steps: e.steps, back: got.back.length, end: { say: '<b>That is a whole write-ahead log.</b> You know how it works. Now try to break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
