/* Which lines of the lab the page shows. The lines themselves are read from the Rust files when the site is built
   (src/lib/live/code.ts), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of exactly one line, in order. A line that is missing or not unique stops the build. */
export const CODE = {
  'v0-write': { file: 'src/v0.rs', after: 'impl Store for Lsm {', lines: ['fn write(&mut self', 'self.log.append(key, &value)', '}'] },
  'v0-get': { file: 'src/v0.rs', after: 'fn get(&self', lines: ['let records = self.log.read()?;', 'let mut newest = None;', 'for (k, value) in &records {', 'if k == key {', '// Go on: a newer one may follow.', 'newest = Some(value);', '}', '}', 'Ok(newest.and_then(Value::live))'] },
  'v1-write': { file: 'src/v1.rs', after: 'fn write(&mut self', lines: ['self.log.append(key, &value)?;', 'self.memtable.insert(key.to_vec(), value);', 'if self.memtable.len() >= self.options.memtable_keys {', 'self.flush()?;', '}', 'Ok(())'] },
  'v1-flush': { file: 'src/v1.rs', after: 'pub fn flush(', lines: ['let table = Table::create(', 'self.tables.insert(0, table);', '// Only now: until the file is on the disk, the log is the only copy.', 'self.memtable.clear();', 'self.log.clear()'] },
  'v1-get': { file: 'src/v1.rs', after: 'fn get(&self', lines: ['if let Some(value) = self.memtable.get(key) {', 'return Ok(value.live());', '}', 'for table in &self.tables {', 'if let Some(value) = table.find(key)? {', 'return Ok(value.live());', '}', '}', 'Ok(None)'] },
  'v2-get': { file: 'src/v2.rs', after: 'pub(crate) fn look_up(', lines: ['if let Some(value) = memtable.get(key) {', 'return Ok(value.live());', '}', 'for table in tables {', 'if !table.filter.may_contain(key) {', 'continue;', '}', 'if let Some(value) = table.find(key)? {', 'return Ok(value.live());', '}', '}', 'Ok(None)'] },
  'filter-add': { file: 'src/filter.rs', after: 'pub fn insert(', lines: ['for seed in 0..PLACES {', 'let place = self.place(key, seed);', 'self.bits[place / 8] |= 1 << (place % 8);', '}'] },
  'filter-ask': { file: 'src/filter.rs', after: 'pub fn may_contain(', lines: ['(0..PLACES).all(|seed| {', 'let place = self.place(key, seed);', 'self.bits[place / 8] & (1 << (place % 8)) != 0', '})'] },
  'v2-flush': { file: 'src/v2.rs', after: 'pub fn flush(', lines: ['self.log.clear()?;', 'if self.tables.len() >= self.options.merge_at {', 'self.merge()?;', '}'] },
  'v2-merge': { file: 'src/v2.rs', after: 'fn merge(&mut self)', lines: ['let mut merged = Memtable::new();', 'for table in self.tables.iter().rev() {', '// From the oldest file to the newest, so the newer value stays.', 'merged.extend(table.read_all()?);', '}', 'merged.retain(|_, value| !value.is_tombstone());', 'let table = Table::create(', 'old.remove()?;'] },
  'v3-flush': { file: 'src/v3.rs', after: 'pub fn flush(', lines: ['self.log.clear()?;', 'while self.same_size() >= self.options.merge_at {', 'self.merge(self.same_size())?;', '}'] },
  'v3-size': { file: 'src/v3.rs', after: 'fn same_size(&self)', lines: ['let size = self.tables[0].flushes();', 'self.tables.iter().take_while(|t| t.flushes() <= size).count()', '}'] },
  'v3-merge': { file: 'src/v3.rs', after: 'fn merge(&mut self, count: usize)', lines: ['let group = &self.tables[..count];', 'for table in group.iter().rev() {', 'merged.extend(table.read_all()?);', '}', '// An older file may still hold a key that was deleted.', 'if count == self.tables.len() {', 'merged.retain(|_, value| !value.is_tombstone());', '}', 'let table = Table::create(', 'for old in self.tables.splice(..count, [table]) {', 'old.remove()?;'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-get', 'Find the newest record of a key'], ['v0-write', 'Write a record']],
  [['v1-write', 'Write a record'], ['v1-flush', 'Memtable to file'], ['v1-get', 'Ask the files, the newest first']],
  [['v2-get', 'Ask the filter before the file'], ['filter-add', 'Punch the card of a filter'], ['filter-ask', 'Look at the card'], ['v2-flush', 'Four files are enough'], ['v2-merge', 'Merge all files into one']],
  [['v3-size', 'Count the files of the same size'], ['v3-flush', 'Merge as long as there are four'], ['v3-merge', 'Merge only these files'], ['v2-get', 'Ask the filter before the file']],
];
