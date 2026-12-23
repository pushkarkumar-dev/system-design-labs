/* Which lines of the lab the page shows. The lines themselves are read from the Python files when the site is built. */
export const CODE = {
  'v0-embed': { file: 'src/v0_single.py', after: 'class OneByOne', lines: ['def embed_one(', 'with self.busy:', 'return self.model.encode([text])[0]', 'def embed(', 'return np.stack([self.embed_one(text)'] },
  'v1-tray': { file: 'src/v1_batched.py', after: 'def fill_tray(', lines: ['tray = [self.jobs.get()]', 'leave_at = self.clock() + self.max_wait', 'while len(tray) < self.tray_size:', 'left = max(0, leave_at - self.clock())', 'try:', 'tray.append(self.jobs.get(timeout=left))', 'except Empty:', 'break', 'return tray'] },
  'v1-run': { file: 'src/v1_batched.py', after: 'def run(self, tray', lines: ['texts = [text for text, _ in tray]', 'vectors = self.model.encode(texts)', 'for (text, promise), vector in zip(tray, vectors):', 'self.memory.put(self.model.name, text, vector)', 'promise.set_result(vector)'] },
  'v1-key': { file: 'src/v1_batched.py', after: 'def key(', lines: ['def key(self, model: str, text: str):', 'return model, sha256(text.encode()).digest()'] },
  'v1-memory': { file: 'src/v1_batched.py', after: 'def submit(', lines: ['def submit(', 'vector = self.memory.get(self.model.name, text)', 'if vector is not None:', 'promise.set_result(vector)', 'else:', 'self.jobs.put((text, promise))'] },
  'v2-search': { file: 'src/v2_versioned.py', after: 'def search(self, model', lines: ['if model != self.model:', 'raise WrongModel(', 'scores = []', 'for doc, kept in list(self.vectors.items()):', 'scores.append((doc, float(kept @ vector)))', 'return sorted(scores'] },
  'v2-add': { file: 'src/v2_versioned.py', after: 'def add(self, doc: str', lines: ['self.texts[doc] = text', 'for index in (self.live, self.next):', 'if index:', '_, (vector,) = self.embed([text], index.model)', 'index.put(doc, vector)'] },
  'v2-fill': { file: 'src/v2_versioned.py', after: 'def fill(self', lines: ['docs = self.missing()[:at_most]', 'if docs:', 'texts = [self.texts[doc] for doc in docs]', '_, vectors = self.embed(texts, self.next.model)', 'for doc, vector in zip(docs, vectors):', 'self.next.put(doc, vector)'] },
  'v2-switch': { file: 'src/v2_versioned.py', after: 'def switch(self)', lines: ['left = len(self.missing())', 'if left > 0:', 'raise NotReady(', 'self.live, self.next = self.next, None'] },
};
export const PIECES = [
  [['v0-embed', 'One text, one run']],
  [['v1-tray', 'Fill a tray, or stop waiting'], ['v1-run', 'One run for the whole tray'], ['v1-memory', 'Seen before? Then no run'], ['v1-key', 'What the memory files it under']],
  [['v2-search', 'Refuse numbers of another model'], ['v2-add', 'A new text goes into both maps'], ['v2-fill', 'Fill the new map'], ['v2-switch', 'Turn over only when complete']],
];
