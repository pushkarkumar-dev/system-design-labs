/* Which lines of the lab the page shows. The lines themselves are read from the Rust files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of exactly one line, in order. A line that is missing or not unique stops the build. */
export const CODE = {
  find: { file: 'src/tree.rs', after: 'fn find(', lines: ['let mut page = self.read(ROOT)?;', 'while !page.is_leaf() {', 'let child = page.child_for(key);', 'above.push(page);', 'page = self.read(child)?;', '}'] },
  insert: { file: 'src/tree.rs', after: 'fn insert(&mut self', lines: ['let (leaf, mut above) = self.find(key)?;', 'let mut page = copy(leaf);', 'page.put(key, value);', 'while page.size() > self.page_size() {', 'let (middle, right) = page.split(new);', 'parent.add_child(middle, right.id);', 'self.change(page);', 'self.change(right);', 'page = parent;', '}', 'self.change(page);', 'self.commit()'] },
  split: { file: 'src/page.rs', after: 'pub fn split(', lines: ['let half = self.middle();', 'right.keys = self.keys.split_off(half);', 'right.values = self.values.split_off(half);', 'right.next = self.next;', 'self.next = new;', '(right.keys[0].clone(), right)'] },
  range: { file: 'src/tree.rs', after: 'fn range(', lines: ['let (mut leaf, _) = self.find(from)?;', 'loop {', 'for (key, value) in leaf.records() {', 'if leaf.next == ROOT {', 'leaf = self.read(leaf.next)?;', '}'] },
  'v0-new': { file: 'src/v0.rs', after: 'pub fn new(', lines: ['let mut tree = Self { pages: Vec::new(), page_size };', 'tree.plant()', 'tree'] },
  'v1-write': { file: 'src/v1.rs', after: 'fn write_pages(', lines: ['for page in &self.changed {', 'let bytes = page.encode(self.page_size);', 'let place = place(page.id, self.page_size);', 'self.file.write_at(place, &bytes)?;', '}'] },
  'v1-commit': { file: 'src/v1.rs', after: 'fn commit(', lines: ['self.write_pages()?;', 'self.sync()?;', 'self.changed.clear();'] },
  'v2-commit': { file: 'src/v2.rs', after: 'fn commit(', lines: ['let change = self.pack();', 'self.log.write_at(0, &change)?;', 'self.log.sync()?;', 'self.file.write_pages()?;', 'self.file.sync()?;', 'self.log.set_size(0)?;'] },
  'v2-recover': { file: 'src/v2.rs', after: 'fn recover(', lines: ['let Some(pages) = whole(&bytes, page_size) else {', 'return Ok(());', '};', 'log.sync()?;', 'for entry in pages.chunks(4 + page_size) {', 'file.write_at(place(id, page_size), page)?;', '}', 'file.sync()?;', 'log.set_size(0)'] },
  'v3-new': { file: 'src/v3.rs', after: 'fn new_page(', lines: ['match self.free.pop() {', 'Some(id) => id,', 'None => self.tree.new_page(),', '}'] },
  'v3-delete': { file: 'src/v3.rs', after: 'fn delete(', lines: ['while page.size() < self.page_size() / 2 {', 'let joined = self.with_neighbour(&page, &parent)?;', 'let Some((both, i)) = joined else { break };', 'free.push(parent.remove_child(i));', 'changed.push(both);', 'page = parent;', '}', 'if page.children.len() == 1 && page.id == ROOT {', 'page = changed.pop().unwrap();', '}'] },
  'v3-open': { file: 'src/v3.rs', after: 'fn with_free_pages(', lines: ['let used = check(&tree)?.pages;', 'let all = (0..tree.page_count()).rev();', 'let free = all.filter(|id| !used.contains(id));'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['find', 'Find the page of a room'], ['insert', 'Put a guest in'], ['split', 'One page becomes two'], ['range', 'From page to page'], ['v0-new', 'Where the pages are']],
  [['find', 'Find the page of a room'], ['insert', 'Put a guest in'], ['v1-write', 'Every page into its place'], ['v1-commit', 'Wait for the disk']],
  [['v2-commit', 'First the log, then the pages'], ['v2-recover', 'After a restart'], ['insert', 'Put a guest in, as before'], ['split', 'One page becomes two']],
  [['v3-delete', 'Two small pages become one'], ['v3-new', 'Take a free page first'], ['v3-open', 'Find the free pages again'], ['insert', 'Put a guest in, as before']],
];
