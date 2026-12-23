/* Which lines of the lab the page shows. The lines themselves are read from the Rust files when the site is built. */
export const CODE = {
  'v0-program': { file: 'src/v0.rs', after: 'impl Memory for Heap {', lines: ['fn alloc(', 'self.slots.put(object)', '}', 'fn link(', 'self.slots[from].refs.push(to);', '}', 'fn remove_root(', 'remove_one(&mut self.roots, h);', '}'] },
  'v0-mark': { file: 'src/v0.rs', after: 'fn mark(&mut self) {', lines: ['let mut todo = self.roots.clone();', 'while let Some(h) = todo.pop() {', 'if object.marked {', 'continue;', '}', 'object.marked = true;', 'todo.extend(&object.refs);', '}'] },
  'v0-sweep': { file: 'src/v0.rs', after: 'fn sweep(&mut self) {', lines: ['for h in 0..self.slots.len() {', 'if object.marked {', 'object.marked = false;', '} else {', 'self.slots.delete(h);', '}', '}'] },
  'v1-small': { file: 'src/v1.rs', after: 'pub fn collect_young(', lines: ['let mut todo = self.roots.clone();', 'for &h in &self.remembered {', 'todo.extend(&self.slots[h].refs);', '}', 'self.mark(todo, true);', 'for h in take(&mut self.young) {', 'if self.slots[h].marked {', 'self.survived(h);', '} else {', 'self.slots.delete(h);', '}', '}'] },
  'v1-age': { file: 'src/v1.rs', after: 'fn survived(', lines: ['object.age += 1;', 'if object.age < OLD_AGE {', 'self.young.push(h);', '} else {', 'object.old = true;', 'self.remembered.insert(h);', '}'] },
  'v1-link': { file: 'src/v1.rs', after: 'fn link(', lines: ['self.slots[from].refs.push(to);', 'if self.is_old(from) && !self.is_old(to) {', 'self.remembered.insert(from);', '}'] },
  'v1-mark': { file: 'src/v1.rs', after: 'fn mark(&mut self, mut todo', lines: ['while let Some(h) = todo.pop() {', 'if object.marked || (young_only && object.old) {', 'continue;', '}', 'object.marked = true;', 'todo.extend(&object.refs);', '}'] },
  'v1-full': { file: 'src/v1.rs', after: 'pub fn collect_all(', lines: ['self.mark(self.roots.clone(), false);', 'for h in 0..self.slots.len() {', 'if object.marked {', 'object.old = true;', '} else {', 'self.slots.delete(h);', '}', '}'] },
  'v2-step': { file: 'src/v2.rs', after: 'pub fn step(', lines: ['if self.phase == Idle {', 'self.start();', '}', 'while looks < n && self.phase != Idle {', 'match self.phase {', 'Mark => self.mark_next(),', '_ => self.sweep_next(),', '}', 'looks += 1;', '}'] },
  'v2-mark': { file: 'src/v2.rs', after: 'fn mark_next(', lines: ['let Some(h) = self.grey.pop() else {', 'self.phase = Sweep;', 'self.to_sweep = self.slots.len();', 'return;', '};', 'for to in self.slots[h].refs.clone() {', 'self.shade(to);', '}', 'self.slots[h].color = Black;'] },
  'v2-link': { file: 'src/v2.rs', after: 'fn link(', lines: ['self.slots[from].refs.push(to);', 'let color = self.slots[from].color;', 'if self.phase == Mark && color == Black {', 'self.shade(to);', '}'] },
  'v2-sweep': { file: 'src/v2.rs', after: 'fn sweep_next(', lines: ['self.to_sweep -= 1;', 'match self.color(h) {', 'Some(White) => self.slots.delete(h),', 'Some(_) => self.slots[h].color = White,', 'None => {}', '}'] },
  'v2-alloc': { file: 'src/v2.rs', after: 'fn alloc(', lines: ['if self.phase == Mark || h < self.to_sweep {', 'self.slots[h].color = Black;', '}'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-program', 'What the program does'], ['v0-mark', 'Follow every arrow'], ['v0-sweep', 'Look at every place']],
  [['v1-small', 'A small collection'], ['v1-mark', 'Follow the arrows, but not into old objects'], ['v1-age', 'What stays gets older'], ['v1-link', 'Draw an arrow, and take a note'], ['v1-full', 'A full collection']],
  [['v2-step', 'A few looks, then the program goes on'], ['v2-mark', 'Follow the arrows of one object'], ['v2-link', 'Draw an arrow in the middle of a round'], ['v2-alloc', 'A new object in the middle of a round'], ['v2-sweep', 'Look at one place']],
];
