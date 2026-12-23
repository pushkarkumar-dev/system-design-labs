/* Which lines of the lab the page shows. The lines themselves are read from the Rust files when the site is built
   (src/lib/live/code.ts), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of exactly one line, in order. A line that is missing or not unique stops the build. */
export const CODE = {
  'v0-append': { file: 'src/v0.rs', after: 'impl Wal {', lines: ['pub fn new() -> Self {', 'Self { records: Vec::new() }', '}', 'pub fn append(', 'let offset = self.records.len() as u64;', 'self.records.push(data.to_vec());', 'offset', '}'] },
  'v1-append': { file: 'src/v1.rs', after: 'impl Wal {', lines: ['pub fn append(', 'let offset = self.next_offset;', 'let crc = checksum(data);', 'write_all(&[MAGIC])?', 'write_all(&crc.to_le_bytes())?', 'write_all(&len.to_le_bytes())?', 'write_all(data)?', 'self.writer.flush()?', 'self.writer.get_ref().sync_all()?', 'self.next_offset += 1;', 'Ok(offset)', '}'] },
  'v1-open': { file: 'src/v1.rs', after: 'pub(crate) fn recover(path', lines: ['loop {', 'match reader.read_exact(&mut header) {', 'if header[0] != MAGIC {', 'if valid_len + HEADER_LEN as u64 + length as u64 > file_len {', 'if checksum(&data) != stored_crc {', 'records.push(LogRecord::new(offset, &data));', 'valid_len += (HEADER_LEN + length) as u64;'] },
  'v1-cut': { file: 'src/v1.rs', after: 'pub(crate) fn recover_and_truncate(path', lines: ['let (records, valid_len) = recover(path)?;', 'if file_len > valid_len {', 'file.set_len(valid_len)?;', '}', 'file.sync_all()?;', 'Ok(records)'] },
  'v2-group': { file: 'src/group.rs', after: 'pub fn start(', lines: ['while let Ok(first) = inbox.recv() {', 'let mut group = vec![first];', 'while let Ok(job) = inbox.recv_timeout(', 'group.push(job);', '}'] },
  'v2-write': { file: 'src/group.rs', after: 'fn write_together(', lines: ['let offsets: Vec<_> = group.iter().map(|job| log.append(&job.data)).collect();', 'let synced = log.commit();', 'saved.store(log.next_offset(), Ordering::Release);', 'let _ = job.answer.send(answer);'] },
  'v2-commit': { file: 'src/v2.rs', after: 'pub fn commit(', lines: ['self.writer.flush()?;', 'self.writer.get_ref().sync_all()?;'] },
  'v3-append': { file: 'src/v3.rs', after: 'pub fn append(', lines: ['if self.active_bytes >= self.max_bytes && self.unflushed == 0 {', 'self.roll()?;', '}'] },
  'v3-commit': { file: 'src/v3.rs', after: 'pub fn commit(', lines: ['self.writer.flush()?;', 'self.writer.get_ref().sync_all()?;'] },
  'v3-note': { file: 'src/v3.rs', after: 'pub fn checkpoint(', lines: ['write_checkpoint(&self.dir, offset)?;', 'drop_before(&self.dir, &mut self.segments, offset)'] },
  'v3-open': { file: 'src/v3.rs', after: 'pub fn open(', lines: ['let start = read_checkpoint(dir)?;', 'let mut segments = list_segments(dir)?;', 'drop_before(dir, &mut segments, start)?;', 'None => v1::recover_and_truncate(&path)?,', 'Some(&next) => read_closed(&path, next - first)?,', 'recovered.retain(|r| r.offset >= start);'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-append', 'Write a record']],
  [['v1-append', 'Write a record'], ['v1-open', 'Read the file after a restart'], ['v1-cut', 'Cut off the torn end']],
  [['v2-group', 'Collect everybody who waits'], ['v2-write', 'Write them, then answer them'], ['v2-commit', 'One ride for all of them'], ['v1-cut', 'Cut off the torn end, as in v1']],
  [['v3-append', 'Start the next file'], ['v3-commit', 'One ride for all of them'], ['v2-write', 'Write them, then answer them'], ['v3-note', 'Note a checkpoint'], ['v3-open', 'Read less after a restart']],
];
