/* Which lines of the lab the page shows. The lines themselves are read from the Rust files when the site is built
   (src/lib/live/code.ts), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of exactly one line, in order. A line that is missing or not unique stops the build. */
export const CODE = {
  'v0-get': { file: 'src/v0.rs', after: 'impl Store for Cache {', lines: ['fn get(&mut self', 'let entry = self.entries.get(key)?;', 'if entry.is_expired(now) {', 'self.entries.remove(key);', 'return None;', '}', 'Some(entry.value.clone())'] },
  'v0-set': { file: 'src/v0.rs', after: 'impl Store for Cache {', lines: ['let entry = Entry { value: value.to_vec(), expires_at };', 'self.entries.insert(key.to_vec(), entry);', 'Ok(())'] },
  'v0-del': { file: 'src/v0.rs', after: 'impl Store for Cache {', lines: ['fn del(&mut self', 'let entry = self.entries.remove(key);', 'Ok(entry.is_some_and(|entry| !entry.is_expired(now)))'] },
  'v1-talk': { file: 'src/v1.rs', after: 'async fn talk(', lines: ['loop {', 'let n = socket.read(&mut piece).await?;', 'waiting.extend(&piece[..n]);', 'let (answers, broken) = answer_all(&mut waiting, &store);', 'socket.write_all(&answers).await?;'] },
  'v1-answer': { file: 'src/v1.rs', after: 'fn answer_all(', lines: ['loop {', 'match resp::parse(waiting) {', 'Ok(Some((command, len))) => {', 'waiting.drain(..len);', 'let mut store = store.lock().unwrap();', 'answers.extend(run(&command, &mut **store, now()));', '}', 'Ok(None) => return (answers, false),'] },
  'v2-get': { file: 'src/v2.rs', after: 'impl Store for Cache {', lines: ['fn get(&mut self', 'let slot = self.slots.get_mut(key)?;', 'if slot.entry.is_expired(now) {', 'self.slots.remove(key);', 'return None;', '}', 'self.uses += 1;', 'slot.last_use = self.uses;', 'Some(slot.entry.value.clone())'] },
  'v2-set': { file: 'src/v2.rs', after: 'pub fn set(', lines: ['let mut evicted = None;', 'if !self.slots.contains_key(key) && self.slots.len() >= self.max_keys {', 'evicted = self.make_room(now);', '}', 'self.uses += 1;', 'self.slots.insert(key.to_vec(), Slot', 'evicted'] },
  'v2-room': { file: 'src/v2.rs', after: 'fn make_room(', lines: ['let (key, _) = self.slots.iter().min_by_key(', 'let alive = !slot.entry.is_expired(now);', '(alive, slot.last_use)', '})?;', 'let key = key.clone();', 'self.slots.remove(&key);', 'Some(key)'] },
  'v3-set': { file: 'src/v3.rs', after: 'impl Store for Cache {', lines: ['self.check()?;', 'if let Some(evicted) = self.cache.set(', 'self.write(&[b"DEL", &evicted])?;', '}', 'match expires_at {', 'Some(end) => {', 'let end = end.to_string();', 'self.write(&[b"SET", key, value, b"PXAT", end.as_bytes()])'] },
  'v3-del': { file: 'src/v3.rs', after: 'impl Store for Cache {', lines: ['fn del(&mut self', 'let there = self.cache.del(key, now)?;', 'if there {', 'self.write(&[b"DEL", key])?;', '}', 'Ok(there)'] },
  'v3-open': { file: 'src/v3.rs', after: 'pub fn open(', lines: ['let mut cache = v2::Cache::new(usize::MAX);', 'loop {', 'match resp::parse(&bytes[done..]) {', 'run(&command, &mut cache, now);', 'for key in this.cache.limit(max_keys, now) {', 'this.write(&[b"DEL", &key])?;'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-get', 'Look up a price'], ['v0-set', 'Keep a price'], ['v0-del', 'Throw a price away']],
  [['v1-answer', 'Run every command that is whole'], ['v1-talk', 'Read bytes from the network'], ['v0-get', 'Look up a price'], ['v0-set', 'The same map as in v0'], ['v0-del', 'Throw a price away']],
  [['v2-get', 'Reading counts as using'], ['v2-set', 'A full shelf makes room'], ['v2-room', 'Who has to go']],
  [['v3-set', 'Change, and write it down'], ['v3-open', 'A restart reads the strip'], ['v3-del', 'A delete is a line too']],
];
