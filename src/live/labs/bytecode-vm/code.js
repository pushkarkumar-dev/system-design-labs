/* Which lines of the lab the page shows. The lines themselves are read from the Rust files when the site is built. */
const NOTE = ['back: self.at,', 'base: self.stack.start_of(args)?,', '});', 'self.at = line;'], FULL = ['if self.frames.len() == MAX_FRAMES {', 'return Err(TooManyFrames);', '}', 'self.frames.push(Frame {'];
const BACK = ['let result = self.stack.pop()?;', 'let frame = self.frames.pop().ok_or(NoWayBack)?;', 'self.stack.cut(frame.base);', 'self.stack.push(result);', 'self.at = frame.back;'];
export const CODE = {
  'v0-step': { file: 'src/v0.rs', after: 'fn step(&mut self)', lines: ['let op = *self.program.get(self.at).ok_or(NoSuchLine)?;', 'self.at += 1;', 'match op {', 'Push(n) => self.stack.push(Number(n)),', 'Add => self.stack.two(i64::wrapping_add)?,', 'Load(slot) => self.load(slot)?,', 'Call(line, args) => self.call(line, args)?,', 'Return => self.give_back()?,', '}'] },
  'v0-call': { file: 'src/v0.rs', after: 'fn call(', lines: ['self.note = Some(Frame {', ...NOTE] },
  'v0-load': { file: 'src/v0.rs', after: 'impl Vm {', lines: ['fn load(', 'let value = self.stack.at(self.base() + slot)?.clone();', 'self.stack.push(value);', '}'] },
  'v0-return': { file: 'src/v0.rs', after: 'fn give_back(', lines: ['let result = self.stack.pop()?;', 'let note = self.note.take().ok_or(NoWayBack)?;', 'self.stack.cut(note.base);', 'self.stack.push(result);', 'self.at = note.back;'] },
  'v1-call': { file: 'src/v1.rs', after: 'fn call(', lines: [...FULL, ...NOTE] },
  'v1-return': { file: 'src/v1.rs', after: 'fn give_back(', lines: BACK },
  'v1-capture': { file: 'src/v1.rs', after: 'impl Vm {', lines: ['fn capture(', 'let copy = self.stack.at(self.base() + slot)?.clone();', 'self.stack.captured()?.push(copy);', '}'] },
  'v2-capture': { file: 'src/v2.rs', after: 'fn capture(', lines: ['let variable = self.stack.at(self.base() + slot)?;', 'let shared = match &*variable {', 'Shared(same) => Shared(same.clone()),', 'value => in_a_box(value),', '};', '*variable = shared.clone();', 'self.stack.captured()?.push(shared);'] },
  'v2-load': { file: 'src/v2.rs', after: 'fn load(', lines: ['let value = match self.stack.at(self.base() + slot)? {', 'Shared(variable) => variable.borrow().clone(),', 'value => value.clone(),', '};', 'self.stack.push(value);'] },
  'v2-store': { file: 'src/v2.rs', after: 'fn store(', lines: ['let value = self.stack.pop()?;', 'match self.stack.at(self.base() + slot)? {', 'Shared(variable) => *variable.borrow_mut() = value,', 'place => *place = value,', '}'] },
  'v2-call': { file: 'src/v2.rs', after: 'fn call(', lines: [...FULL, ...NOTE] },
  'v3-call': { file: 'src/v3.rs', after: 'fn call(', lines: ['let args = self.stack.start_of(args)?;', 'if self.program.get(self.at) == Some(&Return) {', 'self.stack.remove(self.base(), args);', '} else {', 'self.open_frame(args)?;', '}', 'self.at = line;'] },
  'v3-frame': { file: 'src/v3.rs', after: 'fn open_frame(', lines: ['if self.frames.len() == MAX_FRAMES {', 'return Err(TooManyFrames);', '}', 'self.frames.push(Frame { back: self.at, base });'] },
  'v3-return': { file: 'src/v3.rs', after: 'fn give_back(', lines: BACK },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-step', 'Run one instruction'], ['v0-call', 'Call a function'], ['v0-load', 'Put a variable on the pile'], ['v0-return', 'Go back to the caller']],
  [['v1-call', 'Call a function, and put a note on the spike'], ['v1-return', 'Go back to the caller'], ['v1-capture', 'Take a variable along']],
  [['v2-capture', 'Take a variable along, and share it'], ['v2-load', 'Read a variable'], ['v2-store', 'Write a variable'], ['v2-call', 'Call a function']],
  [['v3-call', 'Call a function, or take over the note'], ['v3-frame', 'Put a new note on the spike'], ['v3-return', 'Go back to the caller']],
];
