/* Which lines of the lab the page shows. The lines themselves are read from the Python files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of exactly one line, in order. A line that is missing or not unique stops the build. */
const FOLLOW = ['def follow(place, tree, p, dice):', 'want = p[place]', 'have = tree.q.get(place)', 'for n, guess in enumerate(', 'token = tree.tokens[guess]', 'good = dice.chance(want[token] / have[token])', 'if good:', 'return [token] + follow(', 'want = missing(want, have)', 'have = without(have, token)', 'return [dice.pick(want)]'];
export const CODE = {
  'v0-step': { file: 'src/v0_one_by_one.py', after: 'def one_by_one(', lines: ['def one_by_one(', 'chances = target(context)[-1]', 'return [dice.pick(chances)]'] },
  'time': { file: 'src/speedup.py', after: 'def step(self', lines: ['def step(self', 'check = max(1.0, self.batch * tokens / self.spare)', 'return draft_calls * self.draft + check'] },
  'v1-guess': { file: 'src/v1_guess_and_check.py', after: 'def speculative_step(', lines: ['def speculative_step(', 'guesses = []', 'for _ in range(K):', 'chances = draft(context + guesses)[-1]', 'guesses.append(dice.pick(chances))', 'q.append(chances)'] },
  'v1-check': { file: 'src/v1_guess_and_check.py', after: 'def speculative_step(', lines: ['p = target(context + guesses)[-K - 1 :]', 'for i, guess in enumerate(guesses):', 'good = p[i][guess] / q[i][guess]', 'if dice.chance(good):', 'continue', 'repair = missing(p[i], q[i])', 'return guesses[:i] + [dice.pick(repair)]', 'bonus = p[K]', 'return guesses + [dice.pick(bonus)]'] },
  'v1-missing': { file: 'src/v1_guess_and_check.py', after: 'def missing(', lines: ['def missing(p, q):', 'rest = (p - q).clamp(min=0)', 'if rest.sum() == 0:', 'return p', 'return rest / rest.sum()'] },
  'write': { file: 'src/decoder.py', after: 'def write(', lines: ['while not done:', 'new = step(text)', 'new = until(new, end)', 'text += new[: most - len(text)]', 'done = end in new or len(text) == most'] },
  'v2-learn': { file: 'src/v2_adaptive.py', after: 'def learn(', lines: ['def learn(', 'if K == 0:', 'return', 'tested = min(kept + 1, K)', 'self.kept = FADE * self.kept + kept', 'self.tested = FADE * self.tested + tested'] },
  'v2-choose': { file: 'src/v2_adaptive.py', after: 'def choose(', lines: ['def choose(', 'self.steps += 1', 'K = optimal_K(self.alpha, self.costs, self.most)', 'if K == 0 and self.steps % TRY_AGAIN == 0:', 'return 1', 'return K'] },
  'v2-best': { file: 'src/speedup.py', after: 'def optimal_K(', lines: ['def speed(K):', 'return expected_net_speedup(alpha, K, costs)', 'return max(range(most + 1), key=speed)'] },
  'v3-grow': { file: 'src/v3_tree.py', after: 'def grow(', lines: ['for _ in range(depth):', 'rows = draft(tree.tokens, tree.parents)', 'for place in level:', 'tree.q[place] = rows[place]', 'tree.after[place] = add_guesses(tree, place, width, dice)', 'next_level += tree.after[place]'] },
  'v3-mask': { file: 'src/models.py', after: 'def ancestors(', lines: ['for i, parent in enumerate(parents):', 'if parent >= 0:', 'sees[i] = sees[parent]', 'sees[i, i] = True'] },
  'v3-follow': { file: 'src/v3_tree.py', after: 'def follow(', lines: FOLLOW },
  'v3-shape': { file: 'src/v3_tree.py', after: 'def speed(', lines: ['def speed(', 'width, depth = shape', 'guesses = sum(', 'tokens = expected_speedup(self.hit(width), depth)', 'return tokens / self.costs.step(depth, guesses + 1)'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-step', 'One word, one call'], ['time', 'What a step costs'], ['write', 'Write the whole text']],
  [['v1-guess', 'Guess K words ahead'], ['v1-check', 'Check them all in one call'], ['v1-missing', 'What the small model says too rarely'], ['time', 'What a step costs'], ['write', 'Write the whole text']],
  [['v2-learn', 'Count only what was tested'], ['v2-choose', 'How far to guess next time'], ['v2-best', 'The number that pays best'], ['v1-check', 'Check them all, as in v1'], ['time', 'What a step costs']],
  [['v3-grow', 'Several ideas for each place'], ['v3-mask', 'Each word sees its own line only'], ['v3-follow', 'Walk down the line that stays'], ['v3-shape', 'How wide and how deep'], ['time', 'What a step costs']],
];
