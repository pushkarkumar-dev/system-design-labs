/* Which lines of the lab the page shows. The lines themselves are read from the Rust files when the site is built. */
export const CODE = {
  'v0-save': { file: 'src/v0.rs', after: 'fn save(', lines: ['let id = id_of(&document)?;', '.insert(id, document);', 'Ok(())'] },
  'v0-get': { file: 'src/v0.rs', after: 'fn get(', lines: ['fn get(', 'Ok(self.collections.get(collection)'] },
  'v0-find': { file: 'src/v0.rs', after: 'fn find(', lines: ['for document in documents.values() {', 'found.read += 1;', 'if matches(document, filter) {', 'found.documents.push(document.clone());', '}', '}'] },
  'v1-bytes': { file: 'src/bytes.rs', after: 'fn write_object(', lines: ['bytes.push(OBJECT);', 'write_len(fields.len(), bytes)?;', 'for (name, value) in fields {', 'write_text(name, bytes)?;', 'write(value, bytes)?;', '}'] },
  'v1-append': { file: 'src/collection.rs', after: 'pub fn append(', lines: ['self.file.seek(SeekFrom::Start(self.end))?;', 'self.file.write_all(&record)?;', 'self.places.insert(id, (self.end, record.len()));', 'self.end += record.len() as u64;'] },
  'v1-open': { file: 'src/collection.rs', after: 'pub fn open(', lines: ['let bytes = this.bytes()?;', 'while let Some((document, len)) = record_at(', 'this.places.insert(id_of(&document)?, (this.end, len));', 'this.end += len as u64;', '}', 'this.file.set_len(this.end)?;'] },
  'v1-find': { file: 'src/v1.rs', after: 'fn find(', lines: ['for document in self.read_all(collection)? {', 'found.read += 1;', 'if matches(&document, filter) {', 'found.documents.push(document);', '}', '}'] },
  'v2-build': { file: 'src/v2.rs', after: 'fn build(', lines: ['let mut index = Index::default();', 'for document in files.read_all(collection)? {', 'if let Some(value) = document.get(field) {', 'index.add(value, id_of(&document)?);', '}', '}'] },
  'v2-save': { file: 'src/v2.rs', after: 'fn save(', lines: ['self.files.save(collection, document.clone())?;', 'for ((c, field), index) in &mut self.indexes {', 'if let Some(value) = old.get(field) {', 'index.remove(value, id);', '}', 'if let Some(value) = document.get(field) {', 'index.add(value, id);', '}'] },
  'v2-first': { file: 'src/v2.rs', after: 'fn find(', lines: ['for field in filter.keys() {', 'if self.index(collection, field).is_some() {', 'return self.find_with(field, collection, filter);', '}', '}'] },
  'v2-list': { file: 'src/v2.rs', after: 'pub(crate) fn find_with(', lines: ['for id in index.ids(&filter[field]) {', 'let Some(document) = self.files.get(', 'found.read += 1;', 'let mut rest = filter.iter()', 'if rest.all(', 'found.documents.push(document);', '}', '}'] },
  'v3-best': { file: 'src/v3.rs', after: 'fn best_field', lines: ['for (field, value) in filter {', 'let Some(index) = self.0.index(', 'let len = index.ids(value).len();', 'if len < shortest {', 'shortest = len;', 'best = Some(field);', '}', '}'] },
  'v3-find': { file: 'src/v3.rs', after: 'fn find(', lines: ['match self.best_field(collection, filter) {', 'Some(field) => self.0.find_with(', 'None => self.0.files.find(', '}'] },
};
export const PIECES = [
  [['v0-save', 'Keep it under its number'], ['v0-get', 'Get it by number'], ['v0-find', 'Look at every document']],
  [['v1-bytes', 'A document as bytes'], ['v1-append', 'Write it at the end'], ['v1-open', 'Read it after a restart'], ['v1-find', 'Find by a field']],
  [['v2-build', 'Build the second list'], ['v2-save', 'Keep every list right'], ['v2-first', 'Take the first list'], ['v2-list', 'Read only what is on it']],
  [['v3-best', 'Ask how long each list is'], ['v3-find', 'Use the shortest']],
];
