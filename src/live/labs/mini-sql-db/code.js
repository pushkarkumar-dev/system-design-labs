/* Which lines of the lab the page shows. The lines themselves are read from the Rust files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of exactly one line, in order. A line that is missing or not unique stops the build. */
export const CODE = {
  'v0-run': { file: 'src/v0.rs', after: 'pub fn run(', lines: ['let mut rows = query.table.rows.clone();', 'rows.retain(|row| condition.is_true(row));', 'rows.sort_by(|a, b| order.compare(a, b));', 'rows.drain(..query.offset.min(rows.len()));', 'rows.truncate(query.limit.unwrap_or(usize::MAX));'] },
  'v0-join': { file: 'src/v0.rs', after: 'if let Some(join) = &query.join {', lines: ['for left in &rows {', 'for right in &join.table.rows {', 'if join.fits(left, right) {', 'pairs.push([&left[..], right].concat());'] },
  'v1-chain': { file: 'src/v1.rs', after: 'pub fn run_from<', lines: ['let mut top = count(scan, bottom(read.clone()));', 'if let Some(condition) = &query.condition {', 'top = count("Filter".into()', 'if let Some(order) = &query.order {', 'top = count("Sort".into()', 'top = count("Limit".into()'] },
  'v1-limit': { file: 'src/v1.rs', after: 'impl Operator for Limit', lines: ['while self.skip > 0 {', 'if self.left == 0 {', 'return None;', 'self.left -= 1;', 'self.input.next()'] },
  'v1-scan': { file: 'src/v1.rs', after: 'impl Operator for Scan', lines: ['let row = self.table.rows.get(self.at)?;', 'self.at += 1;', 'self.read.set(self.read.get() + 1);', 'Some(row.clone())'] },
  'v1-filter': { file: 'src/v1.rs', after: 'impl Operator for Filter', lines: ['loop {', 'let row = self.input.next()?;', 'if self.condition.is_true(&row) {', 'return Some(row);'] },
  'v1-sort': { file: 'src/v1.rs', after: 'impl Operator for Sort', lines: ['if self.sorted.is_none() {', 'while let Some(row) = self.input.next() {', 'rows.push(row);', 'rows.sort_by(|a, b| self.order.compare(a, b));', 'self.sorted.as_mut()?.next()'] },
  'v2-run': { file: 'src/v2.rs', after: 'pub fn run(', lines: ['match part {', 'Some((index, value)) => {', 'let places = index.places_of(value);', 'None => crate::v1::run(query),'] },
  'v2-find': { file: 'src/v2.rs', after: 'fn fixed_value<', lines: ['match condition {', 'let index = table.index_on(*place)?;', 'Some((index, value))', 'And(a, b) => fixed_value(a, table)'] },
  'v2-lookup': { file: 'src/v2.rs', after: 'impl Operator for Lookup', lines: ['let (&place, rest) = self.places.split_first()?;', 'self.places = rest;', 'self.read.set(self.read.get() + 1);', 'Some(self.table.rows[place].clone())'] },
  'v2-add': { file: 'src/v2.rs', after: 'pub fn add(', lines: ['let value = row[self.column].clone();', 'self.places.entry(value).or_default().push(place);'] },
  'v3-execute': { file: 'src/v3.rs', after: 'pub fn execute(', lines: ['match self.run(statement) {', 'Ok(answer) => last = answer,', 'Err(error) => {', 'self.rollback();', 'return Err(error);'] },
  'v3-insert': { file: 'src/v3.rs', after: 'Statement::Insert {', lines: ['let rows_before = table.rows.len();', 'let count = table.insert(&columns, rows)?;', 'self.remember('] },
  'v3-rollback': { file: 'src/v3.rs', after: 'pub fn rollback(', lines: ['let Some(mut undo) = self.undo.take()', 'while let Some(change) = undo.pop() {', 'self.take_back(change);'] },
  'v3-cut': { file: 'src/lib.rs', after: 'pub fn cut(', lines: ['while self.rows.len() > count {', 'let row = self.rows.pop().unwrap();', 'for index in &mut self.indexes {', 'index.forget_newest(&row);'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-run', 'The whole list, step by step'], ['v0-join', 'A join tries every pair']],
  [['v1-chain', 'Put the steps on top of each other'], ['v1-limit', 'Limit stops asking'], ['v1-filter', 'Filter asks until one fits'], ['v1-scan', 'Scan reads one row'], ['v1-sort', 'Sort asks for everything']],
  [['v2-find', 'Is there a part the index knows?'], ['v2-lookup', 'Read only those places'], ['v2-add', 'Keep the list sorted'], ['v2-run', 'Else: as in v1']],
  [['v3-execute', 'An error takes everything back'], ['v3-insert', 'Write down how to undo it'], ['v3-rollback', 'The newest note first'], ['v3-cut', 'Take out rows and index entries']],
];
