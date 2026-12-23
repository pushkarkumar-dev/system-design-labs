/* Which lines of the lab the page shows. The lines themselves are read from the Rust files when the site is built. */
export const CODE = {
  'v0-add': { file: 'src/v0.rs', after: 'pub fn add(', lines: ['self.remove(doc);', 'for word in words(text) {', 'let list = self.lists.entry(word).or_default();', 'if let Err(at) = list.binary_search(&doc) {', 'list.insert(at, doc);', '}', '}'] },
  'v0-search': { file: 'src/v0.rs', after: 'pub fn search(', lines: ['for word in question(query) {', 'match self.lists.get(&word) {', 'Some(list) => lists.push(list),', 'None => return Found::default(),', '}', '}', 'lists.sort_by_key(|list| list.len());', 'for list in &lists[1..] {', 'let (docs, read) = both(&found.docs, list);', '}'] },
  'v0-both': { file: 'src/v0.rs', after: 'pub fn both(', lines: ['while i < a.len() && j < b.len() {', 'if a[i] == b[j] {', 'found.push(a[i]);', 'i += 1;', 'j += 1;', '} else if a[i] < b[j] {', 'i += 1;', '} else {', 'j += 1;', '}', '}', '(found, i + j)'] },
  'v1-count': { file: 'src/v1.rs', after: 'doc: u32, words: &[String]) {', lines: ['for word in words {', 'let list = self.of.entry(word.clone()).or_default();', 'match list.binary_search_by_key(&doc, |entry| entry.doc) {', 'Ok(at) => list[at].count += 1,', 'Err(at) => list.insert(at, Entry { doc, count: 1 }),', '}', '}'] },
  'v1-search': { file: 'src/v1.rs', after: 'pub fn search(', lines: ['for doc in self.lists.with_all(&words) {', 'let mut score = 0.0;', 'for word in &words {', 'score += self.lists.count(word, doc);', '}', 'hits.push(Hit { doc, score });', '}', 'best(hits, k)'] },
  'v2-rank': { file: 'src/v2.rs', after: 'pub fn rank(', lines: ['for doc in lists.with_all(&words) {', 'let length = lengths.compared(doc);', 'for word in &words {', 'let count = lists.count(word, doc);', 'let slow = K1 * (1.0 - B + B * length);', 'let bar = count / (count + slow);', 'let with = lists.documents_with(word);', 'score += bar * rare(with, all);', '}', 'hits.push(Hit { doc, score });', '}', 'best(hits, k)'] },
  'v2-rare': { file: 'src/v2.rs', after: 'pub fn rare(', lines: ['pub fn rare(with: f64, all: f64) -> f64 {', '(1.0 + (all - with + 0.5) / (with + 0.5)).ln()', '}'] },
  'v3-pack': { file: 'src/v3.rs', after: 'pub fn pack(', lines: ['let mut last = 0;', 'for entry in list {', 'put(entry.doc - last, &mut bytes);', 'put(entry.count, &mut bytes);', 'last = entry.doc;', '}'] },
  'v3-put': { file: 'src/v3.rs', after: 'pub fn put(', lines: ['while number > 127 {', 'out.push(number as u8 | 128);', 'number >>= 7;', '}', 'out.push(number as u8);'] },
  'v3-search': { file: 'src/v3.rs', after: 'pub fn search(', lines: ['for word in question(query) {', 'let Some(bytes) = self.packed.get(&word) else { continue };', 'let list = unpack(bytes)', 'lists.of.insert(word, list);', '}', 'rank(&lists, &self.lengths, query, k)'] },
  'v3-save': { file: 'src/v3.rs', after: 'pub fn save(', lines: ['let fresh = path.with_extension("new");', 'let mut file = File::create(&fresh)?;', 'file.write_all(&bytes)?;', 'file.sync_all()?;', 'fs::rename(&fresh, path)?;'] },
  'v3-open': { file: 'src/v3.rs', after: 'pub fn open(', lines: ['match fs::read(path) {', 'Ok(bytes) => Self::from_bytes(&bytes)', 'Err(e) => Err(e),', '}'] },
};
export const PIECES = [
  [['v0-add', 'Turn a page around'], ['v0-search', 'Take the lists of the question'], ['v0-both', 'Two fingers']],
  [['v1-count', 'Count the words'], ['v1-search', 'Add up the counts']],
  [['v2-rank', 'Fill a bar for every word'], ['v2-rare', 'How much is a full bar?']],
  [['v3-pack', 'Write only the steps'], ['v3-put', 'Small numbers, one byte'], ['v3-search', 'Unpack two lists'], ['v3-save', 'Write a new file'], ['v3-open', 'Read it after a restart']],
];
