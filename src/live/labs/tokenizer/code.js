/* Which lines of the lab the page shows. The lines themselves are read from the Python files when the site is built. */
export const CODE = {
  'v0-train': { file: 'src/v0_char.py', after: 'def train(', lines: ['self.chars = [UNK] + sorted(set(text))', 'self.vocab = {ch: i for i, ch in enumerate(self.chars)}'] },
  'v0-encode': { file: 'src/v0_char.py', after: 'def encode(', lines: ['ids = []', 'for ch in text:', 'ids.append(self.vocab.get(ch, 0))', 'return ids'] },
  'v0-decode': { file: 'src/v0_char.py', after: 'def decode(', lines: ['return "".join(self.chars[i] for i in ids)'] },
  'v1-train': { file: 'src/v1_bpe.py', after: 'def train(', lines: ['ids = list(text.encode("utf-8"))', 'for new_id in range(256, vocab_size):', 'counts = Counter(pairs(ids))', 'pair = most_frequent(counts)', 'if pair is None:', 'break', 'self.learn(pair, new_id)', 'ids = merge(ids, pair, new_id)'] },
  'v1-encode': { file: 'src/v1_bpe.py', after: 'def encode(', lines: ['ids = list(text.encode("utf-8"))', 'for pair, new_id in self.rules.items():', 'ids = merge(ids, pair, new_id)', 'return ids'] },
  'v1-decode': { file: 'src/v1_bpe.py', after: 'def decode(', lines: ['data = b"".join(self.vocab[i] for i in ids)', 'return data.decode("utf-8", errors="replace")'] },
  'v2-train': { file: 'src/v2_gpt2bpe.py', after: 'def train(', lines: ['words = [list(w.encode("utf-8")) for w in split(text)]', 'for new_id in range(256, vocab_size):', 'counts: Counter = Counter()', 'for word in words:', 'counts.update(pairs(word))', 'pair = most_frequent(counts)', 'self.learn(pair, new_id)', 'words = [merge(w, pair, new_id) for w in words]'] },
  'v2-encode': { file: 'src/v2_gpt2bpe.py', after: 'def encode(', lines: ['ids = []', 'for word in split(text):', 'ids += self.encode_word(word)', 'return ids'] },
  'v3-count': { file: 'src/v3_fast.py', after: 'def train(', lines: ['often = Counter(split(text))', 'def put_in(word: str) -> None:', 'for pair in pairs(parts[word]):', 'counts[pair] += often[word]', 'where[pair].add(word)'] },
  'v3-train': { file: 'src/v3_fast.py', after: 'for new_id in range(256, vocab_size):', lines: ['pair = most_frequent(counts)', 'self.learn(pair, new_id)', 'for word in list(where[pair]):', 'take_out(word)', 'parts[word] = merge(parts[word], pair, new_id)', 'put_in(word)'] },
  'v3-encode': { file: 'src/v3_fast.py', after: 'def encode_word(', lines: ['if word in self.cache:', 'return self.cache[word]', 'ids = list(word.encode("utf-8"))', 'while True:', 'known = [p for p in pairs(ids) if p in self.rules]', 'if not known:', 'break', 'first = min(known, key=self.rules.get)', 'ids = merge(ids, first, self.rules[first])', 'self.cache[word] = ids'] },
  'v3-start': { file: 'src/v3_fast.py', after: 'def start(', lines: ['super().start(vocab_size)', 'self.cache = {}'] },
};
export const PIECES = [
  [['v0-train', 'Learn the letters'], ['v0-encode', 'From text to numbers'], ['v0-decode', 'And back']],
  [['v1-train', 'Learn the glue'], ['v1-encode', 'From text to numbers'], ['v1-decode', 'And back']],
  [['v2-train', 'Learn the glue, word by word'], ['v2-encode', 'From text to numbers'], ['v1-decode', 'And back, as in v1']],
  [['v3-count', 'Count each different word once'], ['v3-train', 'Touch only the words that change'], ['v3-encode', 'From one word to numbers'], ['v3-start', 'Before a new training'], ['v1-decode', 'And back, as in v1']],
];
