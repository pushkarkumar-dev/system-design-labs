/* Which lines of the lab the page shows. The lines themselves are read from the Python files when the site is built. */
export const CODE = {
  'v0-cut': { file: 'src/library.py', after: 'def cut(', lines: ['for sentence in sentences(', 'if size(" ".join([*passage, sentence])) > limit:', 'passages.append(" ".join(passage))', 'passage = passage[-1:]', 'passage.append(sentence)'] },
  'v0-window': { file: 'src/models.py', after: 'class Models:', lines: ['def window(', 'return self.embedder.max_seq_length - 2', 'def vectors(', 'return self.embedder.encode('] },
  'v0-find': { file: 'src/v0_naive.py', after: 'def find(', lines: ['def find(', 'asked = library.models.vectors([question])[0]', 'scores = library.vectors @ asked', 'best = np.argsort(', 'return [Found(int(i)'] },
  'v1-find': { file: 'src/v1_hybrid.py', after: 'def find(', lines: ['by_meaning = v0.find(', 'by_words = find_words(', 'return vote([by_meaning, by_words])[:k]'] },
  'v1-words': { file: 'src/v1_hybrid.py', after: 'def find_words(', lines: ['scores = library.bm25.get_scores(words(question))', 'best = np.argsort(', 'return [', 'Found(int(i), float(scores[i]))', 'for i in best', 'if scores[i] > 0', ']'] },
  'v1-vote': { file: 'src/v1_hybrid.py', after: 'def vote(', lines: ['votes: Counter[int] = Counter()', 'for found in lists:', 'for place, one in enumerate(', 'votes[one.index] += 1 / (60 + place)', 'return [Found('] },
  'v2-find': { file: 'src/v2_rerank.py', after: 'def find(', lines: ['found = v1.find(library, question, v1.CANDIDATES)', 'texts = [library.text(one) for one in found]', 'scores = library.models.read(question, texts)', 'read = [', 'for one, score in zip(', ']', 'return sorted('] },
  'v2-read': { file: 'src/models.py', after: 'def read(', lines: ['def read(', 'return self.reader.predict('] },
  'v3-line': { file: 'src/v3_silence.py', after: 'LINE = -8.0', lines: ['LINE = -8.0', 'def find(', 'found = v2.find(library, question, k)', 'return [', 'for one in found', 'if one.score > LINE', ']'] },
  'v3-answer': { file: 'src/answer.py', after: 'def answer(', lines: ['def answer(', 'if not passages:', 'return NOTHING', 'return ask_model('] },
};
export const PIECES = [
  [['v0-cut', 'Cut the handbook into strips'], ['v0-window', 'The first model'], ['v0-find', 'The closest numbers win']],
  [['v1-find', 'Two searches'], ['v1-words', 'Count the shared words'], ['v1-vote', 'Let the places vote']],
  [['v2-find', 'Read the best 20 again'], ['v2-read', 'Question and strip together']],
  [['v3-line', 'Keep what is above the line'], ['v3-answer', 'No strip, no model']],
];
