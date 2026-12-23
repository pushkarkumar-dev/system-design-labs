/* Which lines of the lab the page shows. The lines themselves are read from the Rust files when the site is built. */
export const CODE = {
  'v0-loop': { file: 'src/v0.rs', after: 'fn match_from(', lines: ['let mut open = vec![(self.nfa.start, begin)];', 'while let Some((state, at)) = open.pop() {', 'self.looks += 1;', 'match &self.nfa.states[state] {', 'Split(first, second) => {', 'open.push((*second, at));', 'open.push((*first, at));'] },
  'v0-read': { file: 'src/v0.rs', after: 'fn match_from(', lines: ['Match => return Ok(true),', 'Read(chars, next) => {', 'if at < text.len() && chars.fit(text[at]) {', 'open.push((*next, at + 1));'] },
  'v0-limit': { file: 'src/v0.rs', after: 'fn match_from(', lines: ['self.looks += 1;', 'if self.looks > self.max_looks {', 'return Err(GaveUp);'] },
  'v0-begin': { file: 'src/v0.rs', after: 'fn is_match(&mut self', lines: ['for begin in 0..=text.len() {', 'if self.match_from(begin, &text)? {', 'return Ok(true);', 'Ok(false)'] },
  'v1-step': { file: 'src/v1.rs', after: 'pub(crate) fn step(', lines: ['let mut next = vec![];', 'for &state in active {', 'if let Read(chars, to) = &nfa.states[state] {', 'if chars.fit(c) {', 'add(nfa, &mut next, *to, place);', 'add(nfa, &mut next, nfa.start, place);'] },
  'v1-add': { file: 'src/v1.rs', after: 'fn add(', lines: ['fn add(', 'if active.contains(&state) {', 'return;', 'active.push(state);', 'Split(first, second) => {', 'add(nfa, active, first, place);', 'add(nfa, active, second, place);'] },
  'v1-search': { file: 'src/v1.rs', after: 'fn is_match(&mut self', lines: ['let mut active = begin(', 'while let Some(c) = chars.next() {', 'if active.contains(&MATCH) {', 'active = step(&self.nfa, &active, c, last);', 'self.looks += active.len();', 'Ok(active.contains(&MATCH))'] },
  'v2-next': { file: 'src/v2.rs', after: 'fn next(&mut self', lines: ['self.looks += 1;', 'if let Some(&known) = self.table.get(&(list, c, last)) {', 'return known;', 'let states = step(&self.nfa, &self.lists[list], c, last);', 'if self.table.len() >= self.max_steps {', 'self.table.clear();', 'self.lists.clear();', 'self.numbers.clear();', 'let next = self.number_of(states);', 'self.table.insert((list, c, last), next);'] },
  'v2-number': { file: 'src/v2.rs', after: 'fn number_of(', lines: ['states.sort();', 'if let Some(&known) = self.numbers.get(&states) {', 'return known;', 'self.lists.push(states.clone());', 'self.numbers.insert(states, number);'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-loop', 'Try one way, and note the other'], ['v0-read', 'Read one letter'], ['v0-limit', 'Give up after too many looks'], ['v0-begin', 'Begin at every character']],
  [['v1-step', 'Move every light by one letter'], ['v1-add', 'Put a state into the list once'], ['v1-search', 'Read the text once']],
  [['v2-next', 'Look the step up, or work it out'], ['v2-number', 'The same states, the same card']],
];
