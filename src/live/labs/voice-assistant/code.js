/* Which lines of the lab the page shows. The lines themselves are read from the Python files when the site is built. */
export const CODE = {
  'v0-answer': { file: 'src/v0_one_by_one.py', after: 'def answer(', lines: ['text = yield from call.listen(sound)', 'words = []', 'for word, ms in call.write([f"User: {text}"]):', 'yield ms', 'words.append(word)', 'reply = " ".join(words)', 'yield from call.say(reply)'] },
  ear: { file: 'src/endpoint.py', after: 'def feed(', lines: ['is_loud = loudness(chunk) > self.loud', 'self.speaking = len(self.kept) * CHUNK_MS >= START_MS', 'self.kept.append(chunk)', 'self.quiet_ms = 0 if is_loud else self.quiet_ms + CHUNK_MS', 'if self.quiet_ms < self.silence_ms and not too_long:', 'return None'] },
  'ear-settings': { file: 'src/endpoint.py', after: 'LOUD = 0.02', lines: ['LOUD = 0.02', 'START_MS = 50', 'SILENCE_MS = 500', 'LONGEST_MS = 8_000'] },
  'v1-answer': { file: 'src/v1_memory.py', after: 'def answer(', lines: ['call.memory.add("User", text)', 'for word, ms in call.write(call.memory.lines):', 'yield ms', 'words.append(word)', 'reply = " ".join(words)', 'call.reply = call.memory.add("Assistant", reply)', 'yield from call.say(reply)'] },
  memory: { file: 'src/memory.py', after: 'def add(', lines: ['line = [who, text]', 'self.kept.append(line)', 'while len(self.kept) > 1 and self.words() > self.room:', 'self.kept.pop(0)', 'return line'] },
  'v2-answer': { file: 'src/v2_sentences.py', after: 'def answer(', lines: ['call.memory.add("User", text)', 'cutter, said = Cutter(), []', 'for word, ms in call.write(call.memory.lines):', 'yield ms', 'if sentence := cutter.add(word):', 'call.voice.put(sentence)', 'call.voice.put(cutter.rest())'] },
  cutter: { file: 'src/sentences.py', after: 'def add(', lines: ['self.words.append(word)', 'if word.endswith((".", "?", "!")):', 'return self.rest()', 'return None'] },
  'v3-stop': { file: 'src/v3_interrupt.py', after: 'def stop(', lines: ['call.clock.cancel()', 'call.voice.drop()', 'heard = call.speaker.cut(call.clock.now)', 'call.send("stop", heard=heard)', 'call.remember_only(heard)'] },
  'v3-feed': { file: 'src/call.py', after: 'def feed(', lines: ['if self.talking and not self.version.LISTENS:', 'self.ears.reset()', 'sentence = self.ears.feed(chunk)', 'if self.ears.speaking and self.speaker.free > now:', 'self.version.stop(self)'] },
  'v3-cut': { file: 'src/call.py', after: 'def cut(', lines: ['heard = [word for start, text in self.pieces', 'for i, word in enumerate(text.split())', 'if start + (i + 1) * PIECE_MS <= now]', 'self.free = min(self.free, now)', 'return " ".join(heard)'] },
};
export const PIECES = [
  [['v0-answer', 'One thing after the other'], ['ear', 'Find the end of a sentence'], ['ear-settings', 'The numbers it goes by']],
  [['v1-answer', 'With the talk so far'], ['memory', 'A memory with a limit']],
  [['v2-answer', 'Speak while it writes'], ['cutter', 'Cut at the full stop']],
  [['v3-stop', 'Stop in the middle of a word'], ['v3-feed', 'Listen while it talks'], ['v3-cut', 'What was heard']],
];
