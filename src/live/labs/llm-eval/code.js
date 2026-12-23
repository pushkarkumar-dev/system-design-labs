/* Which lines of the lab the page shows. They are read from the Python files when the site is built. `after` says where
   to start, each entry of `lines` is a part of exactly one line, in order. */
const lab = (file, after, lines) => ({ file: `src/${file}.py`, after, lines });

export const CODE = {
  'v0-answers': lab('v0_read_letter', 'def answers(model, questions, examples):', ['def answers(', 'for question in questions:', 'text = model.write(', 'letters.append(read_letter(text))', 'return letters']),
  'v0-read': lab('v0_read_letter', 'def read_letter(text: str):', ['def read_letter(', 'line = text.strip()', 'for form in FORMS:', 'found = form.search(line)', 'if found:', 'return found[1]', 'return None']),
  'v0-check': lab('harness', 'def check(letters, questions)', ['def check(', 'pairs = zip(', 'return [letter == question.answer']),
  better: lab('harness', 'def better(', ['def better(', 'if a == b:', 'return "cannot tell"', 'return "a is better" if a > b']),
  'v1-habit': lab('v1_letter_chances', 'def answers(model, questions, examples):', ['habit = model.chances(', 'for question in questions:', 'chances = model.chances(', 'fair = {x: chances[x] / habit[x]', 'letters.append(max(fair', 'return letters']),
  'v2-wilson': lab('v2_error_bars', 'def wilson(', ['def wilson(', 'z = 1.96', 'middle =', 'spread =', 'half =', 'return max(0.0']),
  'v2-compare': lab('v2_error_bars', 'def compare(a, b, dice)', ['gaps = [int(y) - int(x)', 'means = draw_again(', 'low, high = np.percentile(', 'return Gap(']),
  'v2-draw': lab('v2_error_bars', 'def draw_again(', ['values = np.asarray(', 'for _ in range(draws):', 'again = dice.choice(', 'means.append(again.mean())']),
  'v2-judge': lab('harness', 'def judge(', ['def judge(', 'if gap.low <= 0 <= gap.high:', 'return "cannot tell"', 'return better(0, gap.mean)']),
  'v3-switch': lab('harness', 'def evaluate(', ['if version == "v3":', 'questions = remove_leaked(', 'removed = len(']),
  'v3-remove': lab('v3_no_leaks', 'def remove_leaked(', ['for question in questions:', 'words = split(question.text)', 'size = min(RUN, len(words))', 'index[size] = all_runs(', 'if index[size].isdisjoint(', 'clean.append(question)']),
  'v3-split': lab('v3_no_leaks', 'def split(', ['def split(', 'return re.findall(']),
};
export const PIECES = [
  [['v0-answers', 'Ask and read'], ['v0-read', 'Find a letter in the text'], ['v0-check', 'Mark it'], ['better', 'Name a winner']],
  [['v1-habit', 'Ask for the chances'], ['v0-check', 'Mark it'], ['better', 'Name a winner']],
  [['v2-wilson', 'The error bar of one score'], ['v2-compare', 'Compare question by question'], ['v2-draw', 'Draw the exam again'], ['v2-judge', 'Name a winner, or not']],
  [['v3-switch', 'One list for both models'], ['v3-remove', 'Keep what was never read'], ['v3-split', 'Words without capitals'], ['v2-judge', 'Name a winner, or not']],
];
