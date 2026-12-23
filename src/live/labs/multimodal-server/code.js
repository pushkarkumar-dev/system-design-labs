/* Which lines of the lab the page shows. The lines themselves are read from the Python files when the site is built. */
export const CODE = {
  squares: { file: 'src/pictures.py', after: 'def squares(', lines: ['gray = torch.frombuffer(', 'cut = gray.reshape(', 'return cut * 2 - 1'] },
  'v0-answer': { file: 'src/v0_one_vector.py', after: 'def answer(', lines: ['seen = model.see(squares(picture))', 'seen = seen.mean(dim=0, keepdim=True)', 'x = torch.cat([seen, model.say(asked + said)])', 'at = [0, *range(', 'scores, _ = model(x, at)', 'word = int(scores[-1].argmax())'] },
  'v1-answer': { file: 'src/v1_squares.py', after: 'def answer(', lines: ['seen = model.see(squares(picture))', 'x = torch.cat([seen, model.say(asked + said)])', 'scores, _ = model(x, range(len(x)))', 'word = int(scores[-1].argmax())'] },
  'v2-once': { file: 'src/v2_kv_cache.py', after: 'def answer(', lines: ['seen = model.see(squares(picture))', 'x = torch.cat([seen, model.say(question(row))])', 'scores, kv = model(x, range(len(x)))'] },
  'v2-step': { file: 'src/v2_kv_cache.py', after: 'at = len(x)', lines: ['while len(said) < SIDE:', 'word = int(scores[-1].argmax())', 'said.append(word)', 'scores, kv = model(model.say([word]), [at], kv)', 'at += 1'] },
  kv: { file: 'src/model.py', after: 'def forward(self, x: torch.Tensor, past=None):', lines: ['if past is not None:', 'k = torch.cat([past[0], k], dim=-2)', 'v = torch.cat([past[1], v], dim=-2)', 'later = torch.ones(', 'look = (q @ k.transpose('] },
  'v3-key': { file: 'src/v3_picture_cache.py', after: 'def key(', lines: ['key = "<pic> " * SQUARES', 'key += picture.digest()', 'return key'] },
  'v3-of': { file: 'src/v3_picture_cache.py', after: 'def of(', lines: ['key = self.key(picture)', 'if key not in self.kept:', 'seen = model.see(squares(picture))', '_, kv = model(seen, range(SQUARES))', 'self.kept[key] = kv', 'self.kept.popitem(last=False)', 'return self.kept[key]'] },
  'v3-answer': { file: 'src/v3_picture_cache.py', after: 'def answer(', lines: ['kv = cache.of(model, picture)', 'asked = question(row)', 'scores, kv = model(model.say(asked)', 'scores, kv = model(model.say([word]), [at], kv)'] },
};
export const PIECES = [
  [['v0-answer', 'One vector for the picture'], ['squares', 'Cut into 16 squares']],
  [['v1-answer', 'Every square is a token'], ['squares', 'Cut into 16 squares']],
  [['v2-once', 'Squares and words, once'], ['v2-step', 'Then only the new word'], ['kv', 'What a layer keeps']],
  [['v3-key', 'How a picture is found'], ['v3-of', 'Read it once'], ['v3-answer', 'Only the question runs']],
];
