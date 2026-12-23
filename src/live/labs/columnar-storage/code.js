/* Which lines of the lab the page shows. The lines themselves are read from the Rust files when the site is built. */
export const CODE = {
  'v0-write': { file: 'src/v0.rs', after: 'pub fn write(', lines: ['for row in 0..table.rows() {', 'for ((_, column), width) in', 'let end = bytes.len() + width;', 'put_row(column, row, &mut bytes);', 'bytes.resize(end, 0);', 'file.add(&bytes);'] },
  'v0-row': { file: 'src/v0.rs', after: 'fn read_row(', lines: ['let start = number as u64 * length;', 'let bytes = file.read(Place', 'for ((_, column), block) in', 'Bytes(value).row_into(column)?;'] },
  'v1-write': { file: 'src/v1.rs', after: 'pub fn write(', lines: ['for (_, column) in &table.columns {', 'let place = file.add(&plain(column));', 'blocks.push(Block', '}'] },
  'v1-read': { file: 'src/v1.rs', after: 'pub fn read_group(', lines: ['for ((name, column), block) in', 'if query.needs(name) {', 'let bytes = file.read(block.place)?;', 'let column = decode(', 'table.columns.push('] },
  'v2-write': { file: 'src/v2.rs', after: 'pub fn write_groups(', lines: ['for rows in rows.chunks(group_rows) {', 'let mut blocks = Vec::new();', 'for (_, column) in &table.pick(rows).columns {', 'let place = file.add(&encode(column));', 'min_max: column.min_max()'] },
  'v2-read': { file: 'src/v2.rs', after: 'pub fn read(', lines: ['for group in &footer.groups {', 'if nothing_fits(&footer, group, query) {', 'continue;', '}', 'let table = read_group(', 'answer.append('] },
  'v2-rules': { file: 'src/v2.rs', after: 'fn rules_out(', lines: ['let value = &filter.value;', 'match filter.is {', 'Ordering::Less => min >= value,', 'Ordering::Equal => value < min || value > max,', 'Ordering::Greater => max <= value,'] },
  'v3-short': { file: 'src/v3.rs', after: 'fn shortest(', lines: ['let mut best = plain(column);', 'for block in [dictionary(column), runs(column)] {', 'if block.len() < best.len() {', 'best = block;'] },
  'v3-runs': { file: 'src/blocks.rs', after: 'pub fn runs(', lines: ['let mut bytes = vec![RUNS];', 'put_count(starts.len(), &mut bytes);', 'put_all(&column.pick(&starts), &mut bytes);', 'for (start, end) in', 'put_count(end - start, &mut bytes);'] },
  'v3-dict': { file: 'src/blocks.rs', after: 'pub fn dictionary(', lines: ['let words = column.pick(&first_rows);', 'put_count(words.len(), &mut bytes);', 'put_all(&words, &mut bytes);', 'pack(&codes, bits_for(words.len()), &mut bytes);'] },
};
export const PIECES = [
  [['v0-write', 'One row after the other'], ['v0-row', 'Read one row alone']],
  [['v1-write', 'One column after the other'], ['v1-read', 'Read only what is asked']],
  [['v2-write', 'Groups with their min and max'], ['v2-read', 'Open only some groups'], ['v2-rules', 'When a group stays shut']],
  [['v3-short', 'Keep the shortest'], ['v3-runs', '500 times day 3'], ['v3-dict', 'A word list']],
];
