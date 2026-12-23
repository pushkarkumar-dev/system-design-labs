/* Which lines of the lab the page shows. The lines themselves are read from the Python files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of exactly one line, in order. A line that is missing or not unique stops the build. */
const V0 = 'src/v0_instruction.py', V3 = 'src/v3_honest_search.py';
export const CODE = {
  'v0-text': { file: V0, after: 'class Prompt:', lines: ['def text(self, ticket: str) -> str:', 'parts = [self.instruction]', 'for demo in self.demos:', 'parts.append(f"Ticket: {demo.ticket}', 'parts.append(f"Ticket: {ticket}', 'return "\\n\\n".join(parts)'] },
  'v0-score': { file: V0, after: 'def score(', lines: ['def score(', 'right = 0', 'for example in examples:', 'said = answer(llm, prompt, example.ticket)', 'right += said == example.team', 'return right / len(examples)'] },
  'v1-first': { file: 'src/v1_demos.py', after: 'DEMOS = 5', lines: ['def first_demos(', 'return Prompt(instruction, demos=tuple(pool[:DEMOS]))'] },
  'v1-copy': { file: 'src/toy_llm.py', after: 'def like_an_example(', lines: ['def like_an_example(', 'best, shared_by_best = None, 0', 'for demo in demos:', 'text, _, team = demo.partition', 'shared = len(ticket & important(text))', 'if shared > shared_by_best:', 'best, shared_by_best = team.strip(), shared', 'return best'] },
  'v2-search': { file: 'src/v2_search.py', after: 'def search(', lines: ['for _ in range(trials):', 'prompt = Prompt(', 'instruction=dice.choice(instructions),', 'demos=tuple(dice.sample(pool, DEMOS)),', 'result = score(llm, prompt, validation)', 'history.append(Trial(prompt, result))'] },
  'v2-win': { file: 'src/v2_search.py', after: 'def winner(', lines: ['def winner(', 'return max(history, key=lambda trial: trial.score)'] },
  'v2-luck': { file: 'src/v2_search.py', after: 'def best_of(', lines: ['for k in range(examples + 1):', 'one += comb(examples, k)', 'average += k / examples * (one**prompts - below)', 'below = one**prompts'] },
  'v3-limit': { file: V3, after: 'def __call__(', lines: ['def __call__(', 'if self.left == 0:', 'raise OutOfCalls("no calls left")', 'self.left -= 1', 'return self.llm(prompt)'] },
  'v3-search': { file: V3, after: 'def honest_search(', lines: ['limited = Limited(llm, calls - len(test))', 'try:', 'for _ in range(trials):', 'history += search(', 'limited, pool, validation, 1, dice, instructions)', 'except OutOfCalls:', 'pass'] },
  'v3-test': { file: V3, after: 'def honest_search(', lines: ['best: Trial = winner(history)', 'fresh = score(llm, best.prompt, test)', 'return Report('] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-text', 'The whole prompt'], ['v0-score', 'Right answers out of all']],
  [['v1-first', 'The first five examples'], ['v1-copy', 'How the toy model uses them'], ['v0-text', 'The whole prompt']],
  [['v2-search', 'Draw five, score them, again'], ['v2-win', 'Keep the best'], ['v2-luck', 'How much the best of many gets']],
  [['v3-search', 'Search with money put aside'], ['v3-test', 'One look at fresh tickets'], ['v3-limit', 'No calls left is not a wrong answer']],
];
