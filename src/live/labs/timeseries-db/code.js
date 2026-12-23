/* Which lines of the lab the page shows. The lines themselves are read from the Rust files when the site is built. */
export const CODE = {
  'v0-pack': { file: 'src/v0.rs', after: 'pub fn pack(', lines: ['let mut bytes = Vec::new();', 'for point in points {', 'bytes.extend(point.time.to_le_bytes());', 'bytes.extend(point.value.to_le_bytes());', '}', 'bytes'] },
  'v1-put': { file: 'src/v1.rs', after: 'impl Times {', lines: ['pub fn put(', 'let step = time - self.last;', 'let change = step - self.step;', 'self.last = time;', 'self.step = step;', 'put_change(change, out);'] },
  'v1-change': { file: 'src/v1.rs', after: 'fn put_change(', lines: ['match change {', '0 => out.write(0b0, 1),', '-63..=64 => {', '-255..=256 => {', '-2047..=2048 => {', 'out.write(0b1110, 4);', 'out.write((change + 2047) as u64, 12);', '_ => {', 'out.write(0b1111, 4);', 'out.write(change as u64, 64);'] },
  'v2-put': { file: 'src/v2.rs', after: 'pub fn put(', lines: ['let bits = value.to_bits();', 'let changed = last ^ bits;', 'if changed == 0 {', 'return out.write(0b0, 1);', 'let new = Window::around(changed);', 'Some(old) if old.covers(new) => {', 'out.write(0b10, 2);', 'out.write(0b11, 2);', 'let middle = changed >> window.after;', 'out.write(middle, window.length());'] },
  'v2-around': { file: 'src/v2.rs', after: 'fn around(', lines: ['fn around(changed: u64) -> Self {', 'let before = changed.leading_zeros().min(31);', 'let after = changed.trailing_zeros();', 'Self { before, after }'] },
  'v3-insert': { file: 'src/v3.rs', after: 'pub fn insert(', lines: ['series.last = Some(point.time);', 'series.fresh.push(point);', 'if series.fresh.len() == PIECE {', 'series.pack();', 'let one = Summary::of(point.value);', 'add_to(&mut series.minutes, minute, one);', 'add_to(&mut series.hours, hour, one);'] },
  'v3-add': { file: 'src/v3.rs', after: 'pub fn add(&mut self', lines: ['self.count += other.count;', 'self.sum += other.sum;', 'self.min = self.min.min(other.min);', 'self.max = self.max.max(other.max);'] },
  'v3-chart': { file: 'src/v3.rs', after: 'pub fn chart(', lines: ['let parts = if step % HOUR == 0 {', 'between(&series.hours, from, to)', '} else if step % MINUTE == 0 {', 'between(&series.minutes, from, to)', 'for (time, part) in parts {', 'let bar = start(time, step);', 'add_to(&mut bars, bar, part);'] },
  'v3-expire': { file: 'src/v3.rs', after: 'pub fn expire(', lines: ['for series in self.series.values_mut() {', 'series.pieces.retain(|p| p.last >= day_ago);', 'series.minutes.retain(|&t, _| t >= week_ago);', 'series.hours.retain(|&t, _| t >= quarter_ago);'] },
};
export const PIECES = [
  [['v0-pack', 'Write every point in full']],
  [['v1-put', 'How much did the step change?'], ['v1-change', 'A short code for a small change']],
  [['v2-put', 'Write only the bits that changed'], ['v2-around', 'Where the changed bits are']],
  [['v3-insert', 'A point arrives'], ['v3-add', 'Four numbers for many points'], ['v3-chart', 'Read as little as possible'], ['v3-expire', 'Old data goes']],
];
