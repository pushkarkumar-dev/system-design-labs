/* The four episodes. The shop belongs to Nia, and she and her orders are made up. Every number in a sentence is
   counted by file.js, which counts the bytes as the lab's code writes them. */
import { ask, dictionary, kb, layout, plain, table } from './file.js';

export const SIZE = (room) => (room.narrow ? [9, 6] : [14, 7.2]);
export const view = (cs, quick = false) => (room) => ({ size: SIZE(room), quick, cs });
export const TITLE = { sum: 'Sum of all amounts', day3: 'Amounts of day 3', order17: 'All of order 17', write: 'One late order' };
export const num = (n) => n.toLocaleString('en-US');

function episode(version) {
  const out = [];
  const step = (say, cs, more = {}) => out.push({ say, at: more.at ?? null, view: view({ data: 'sorted', layout: version, q: null, how: {}, gates: version >= 2, ...cs, ...(cs.q ? { who: cs.who ?? 'Nia asks', title: cs.title ?? TITLE[cs.q] } : {}) }), ask: more.ask, sound: more.sound ?? 'step', key: more.key ?? false });
  return { out, step };
}

function v0() {
  const { out, step } = episode(0), file = layout(0), sum = ask(0, 'sum'), one = ask(0, 'order17'), column = layout(1).groups[0].blocks.amount.len;
  step('Nia wants to know what her shop took in. Her **4,000 orders** are in one file on a disk.', { layout: null, q: 'sum', bars: true }, { key: true });
  step('A file is one long line of bytes. v0 writes one order, then the next: **row after row.**', { q: 'sum', bars: true }, { at: ['v0-write', 'file.add(&bytes);'], sound: 'ride', key: true });
  step('So the tape repeats: order, day, city, cents. Each column keeps its own shade and pattern.', { q: 'sum', bars: true, mark: { id: 17 } }, { at: ['v0-write', 'put_row(column, row', 'put_row(column, row, &mut bytes)'] });
  step(`**All of it, ${kb(sum.read)},** for ${kb(column)} of amounts. The other columns lie in between.`, { q: 'sum', run: true, bars: true }, { at: ['v0-write', 'for row in 0..table.rows()'], sound: 'no', key: true, ask: { text: 'Nia adds up one column. **How much of the file has to be read?**', options: [['A quarter', 'quarter'], ['Half', 'half'], ['All of it', 'all']], truth: sum.read === file.size ? 'all' : 'half' } });
  step(`Only day 3? The head cannot know where day 3 starts. **It reads all ${kb(ask(0, 'day3').read)} again.**`, { q: 'day3', run: true, bars: true }, { at: ['v0-write', 'for row in 0..table.rows()'], sound: 'ride' });
  step('One whole order is another story. Every row has the same length, so **order 17 has a known place.**', { q: 'order17', bars: true, mark: { id: 17 } }, { at: ['v0-row', 'let start = number', 'number as u64 * length'] });
  step(`The head jumps there. **${kb(one.read)},** and Nia has all of order 17.`, { q: 'order17', run: true, bars: true, mark: { id: 17 } }, { at: ['v0-row', 'file.read(Place'], sound: 'yes', key: true });
  return { steps: out, end: { bad: true, say: '<b>One order is cheap, one column is dear.</b> For a sum, v0 reads every column.', go: 'Next: v1, sort by column' } };
}

function v1() {
  const { out, step } = episode(1), sum = ask(1, 'sum'), day = ask(1, 'day3'), one = ask(1, 'order17'), file = layout(1), blocks = file.groups[0].blocks;
  step('Here is the tape of v0 again. v1 changes only **the order of the bytes.**', { layout: 0, q: 'sum', bars: true }, { key: true });
  step('All days go together, then all cities, then all amounts. **Each column is one band.**', { q: 'sum', bars: true }, { at: ['v1-write', 'let place = file.add(&plain(column));', 'file.add(&plain(column))'], sound: 'ride', key: true });
  step('The end of the file, the **footer**, notes where each band starts.', { q: 'sum', bars: true, foot: true }, { at: ['v1-write', 'blocks.push(Block'] , sound: 'soft' });
  step(`Nia's sum again. The head jumps to the amounts and reads **${kb(sum.read)}.**`, { q: 'sum', run: true, bars: true }, { at: ['v1-read', 'if query.needs(name) {', 'query.needs(name)'], sound: 'yes', key: true });
  step(`**All 8 days, and then all amounts: ${kb(day.read)}.** Nothing says where day 3 starts.`, { q: 'day3', run: true, bars: true }, { at: ['v1-read', 'let bytes = file.read(block.place)?;', 'file.read(block.place)'], sound: 'no', key: true, ask: { text: 'Day 3 is 500 orders in a row. **How much of the day band does v1 read?**', options: [['Only day 3', 'part'], ['All 8 days', 'all']], truth: day.read - file.footer >= blocks.day.len + blocks.amount.len ? 'all' : 'part' } });
  step('And order 17 is now cut in four, one piece in each band.', { q: 'order17', bars: true, mark: { id: 17 } }, { at: ['v1-write', 'for (_, column) in &table.columns'] });
  step(`To get it, v1 reads all four bands: **${kb(one.read)}** for one order.`, { q: 'order17', run: true, bars: true, mark: { id: 17 } }, { at: ['v1-read', 'for ((name, column), block)'], sound: 'no', key: true });
  return { steps: out, end: { bad: true, say: '<b>The sum got cheap.</b> But for one day, v1 still reads all 8 days.', go: 'Next: v2, cut into groups' } };
}

function v2() {
  const { out, step } = episode(2), day = ask(2, 'day3'), mixed = ask(2, 'day3', 'shuffled'), blocks = layout(2).groups[0].blocks;
  step('v2 cuts the orders into **4 groups of 1,000.** Inside a group, the columns lie as in v1.', { q: 'day3', bars: true, gates: false }, { at: ['v2-write', 'for rows in rows.chunks(group_rows)', 'chunks(group_rows)'], sound: 'ride', key: true });
  step('For each group, the footer notes the **smallest and the biggest day.** That is a gate.', { q: 'day3', bars: true }, { at: ['v2-write', 'min_max: column.min_max()', 'column.min_max()'], sound: 'soft', key: true });
  step('Nia asks for day 3. The first gate says 1 to 2, so **that group stays shut.**', { q: 'day3', judge: 1, bars: true }, { at: ['v2-read', 'if nothing_fits(', 'nothing_fits(&footer, group, query)'], sound: 'off' });
  step(`Only the gate with 3 to 4 opens. **${kb(day.read)},** and three groups were never touched.`, { q: 'day3', run: true, bars: true }, { at: ['v2-rules', 'Ordering::Equal', 'value < min || value > max'], sound: 'yes', key: true });
  step('Now the same orders are **shuffled.** Look at the gates: every one says 1 to 8.', { data: 'shuffled', q: 'day3', bars: true }, { at: ['v2-write', 'min_max: column.min_max()', 'column.min_max()'], sound: 'ride', key: true });
  step(`**All ${mixed.opened} open: ${kb(mixed.read)}.** A gate only helps when equal days lie together.`, { data: 'shuffled', q: 'day3', run: true, bars: true }, { at: ['v2-rules', 'Ordering::Equal', 'value < min || value > max'], sound: 'no', key: true, ask: { text: 'The rows are shuffled. **How many of the 4 gates open for day 3?**', options: [['1', 1], ['2', 2], ['All 4', 4]], truth: mixed.opened } });
  step('A shop writes its orders day by day, so **back in that order** the gates work again.', { q: 'day3', run: true, bars: true }, { at: ['v2-read', 'for group in &footer.groups'], sound: 'soft' });
  step(`But look into a group: **500 times day 1,** and five city names again and again. That is ${kb(blocks.day.len + blocks.city.len)}.`, { q: 'day3', bars: true, run: true, mark: { cols: ['day', 'city'] } }, { at: ['v2-write', 'let place = file.add(&encode(column));', 'encode(column)'], sound: 'no', key: true });
  return { steps: out, end: { bad: true, say: '<b>Gates skip whole groups.</b> But the same few values are written thousands of times.', go: 'Next: v3, write them once' } };
}

function v3() {
  const { out, step } = episode(3), was = layout(2), now = layout(3), day = ask(3, 'day3'), lost = ask(3, 'day3', 'late');
  const half = now.size + was.groups.reduce((n, g, i) => n + g.blocks.city.len - now.groups[i].blocks.city.len, 0);
  const size = (bytes) => ({ cmp: { title: 'The whole file', kb: true, rows: [['in v2', was.size], ['in v3', bytes]] }, who: 'On the disk', title: 'The whole file' });
  const amounts = table().slice(0, 1000).map((r) => r.amount), a = plain('amount', amounts), b = dictionary('amount', amounts);
  step('v3 changes how a block is written. The first day block holds 500 times 1, then 500 times 2.', { layout: 2, mark: { cols: ['day'] }, ...size(was.size) }, { at: ['v3-short', 'let mut best = plain(column);', 'plain(column)'], key: true });
  step(`v3 writes that as **500×1 and 500×2.** The block shrinks from ${kb(was.groups[0].blocks.day.len)} to ${kb(now.groups[0].blocks.day.len)}.`, { fold: true, ...size(half) }, { at: ['v3-runs', 'put_count(end - start', 'end - start'], sound: 'yes', key: true });
  step('Five city names: v3 writes them once, in a list, and then **a small number for each order.**', size(now.size), { at: ['v3-dict', 'pack(&codes, bits_for', 'bits_for(words.len())'], sound: 'yes', key: true });
  step(`**The whole file: ${kb(now.size)} instead of ${kb(was.size)}.** The same orders, the same answers.`, size(now.size), { at: ['v3-short', 'for block in [dictionary(column)', '[dictionary(column), runs(column)]'], sound: 'hit', key: true });
  step(`**Longer: ${num(b)} bytes instead of ${num(a)}.** So v3 tries three ways and keeps the shortest.`, { cmp: { title: 'One block of amounts', rows: [['as they are', a], ['as a word list', b, b > a]] }, who: 'v3 tries', title: 'One block of amounts', mark: { cols: ['amount'] } }, { at: ['v3-short', 'if block.len() < best.len()', 'block.len() < best.len()'], sound: 'no', key: true, ask: { text: 'A word list for the amounts, which are all different. **Is that block shorter now?**', options: [['Shorter', -1], ['The same', 0], ['Longer', 1]], truth: Math.sign(b - a) } });
  step(`Day 3 again. One gate opens, and its days are only two runs: **${kb(day.read)}** for the answer.`, { q: 'day3', run: true, bars: true }, { at: ['v3-runs', 'put_all(&column.pick(&starts)', 'column.pick(&starts)'], sound: 'yes' });
  step('A late order of day 3 arrives. Packed blocks have no gap, so **the whole file is written again.**', { data: 'late', q: 'write', run: true, who: 'The shop writes' }, { at: ['v3-short', 'let mut best = plain(column);', 'plain(column)'], sound: 'ride', key: true });
  step(`The last gate now says 3 to 8. **${lost.opened} gates open** for day 3, and ${kb(lost.read)} are read.`, { data: 'late', q: 'day3', run: true, bars: true }, { at: ['v3-runs', 'put_count(starts.len()', 'starts.len()'], sound: 'soft' });
  step('Three questions, four files with the same orders. **The order of the bytes made the difference.**', { chart: true }, { sound: 'hit', key: true });
  return { steps: out, end: { say: '<b>That is a column file,</b> the idea inside Parquet. Now ask it things yourself.', go: null } };
}

export const stories = [v0, v1, v2, v3];
