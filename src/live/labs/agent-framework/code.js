/* Which lines of the lab the page shows. They are read from the Python files when the site is built (src/lib/live/code.mjs). */
export const CODE = {
  'v0-run': { file: 'src/v0_react.py', after: 'def run(self, question', lines: ['prompt = f"{self.rules}', 'for _ in range(', 'reply = self.meter.ask(', 'answer = ANSWER.search(reply)', 'if answer:', 'return answer.group(1)', 'action = ACTION.search(reply)', 'if not action:', 'return reply', 'result = self.call(', 'prompt += f"{reply}'] },
  'v0-look': { file: 'src/v0_react.py', after: 'ACTION = re.compile(', lines: ['ACTION = re.compile(', 'ANSWER = re.compile('] },
  'v1-run': { file: 'src/v1_function_call.py', after: 'def run(self, question', lines: ['messages = [self.rules', 'for _ in range(', 'reply = self.meter.ask(', 'reply, calls = find_calls(reply)', 'if not calls:', 'return reply', 'results = [self.call(', 'messages.append('] },
  'v1-cut': { file: 'src/v1_function_call.py', after: 'def find_calls(', lines: ['calls = reply.split(START)', 'if calls and END in reply:', 'reply = reply[: reply.rindex(END)', 'return reply, calls'] },
  'v1-read': { file: 'src/v1_function_call.py', after: 'def read(self', lines: ['raw_decode(', 'tool = self.tools.get(', 'arguments = call.get(', 'check(arguments, tool.parameters)', 'return tool, arguments'] },
  'v1-call': { file: 'src/v1_function_call.py', after: 'def call(self', lines: ['try:', 'tool, arguments = self.read(text)', 'return tool.function(', 'except Exception as error:', 'return f"ERROR'] },
  'v2-run': { file: 'src/v2_async.py', after: 'async def run(self', lines: ['messages = [self.rules', 'for _ in range(', 'reply = self.meter.ask(', 'reply, calls = find_calls(reply)', 'if not calls:', 'return reply', 'results = await self.side_by_side(', 'messages.append('] },
  'v2-side': { file: 'src/v2_async.py', after: 'async def side_by_side(', lines: ['running = [self.call(', 'return await asyncio.gather('] },
  'v2-apart': { file: 'src/v2_async.py', after: 'def run_apart(self', lines: ['with subprocess.Popen(', '[sys.executable, CHILD],', 'env={},', 'start_new_session=True,', 'child.communicate(', 'except subprocess.TimeoutExpired:', 'os.killpg(', 'raise RuntimeError(f"no result'] },
  'v3-prompt': { file: 'src/v3_memory.py', after: 'def prompt(self', lines: ['head, steps = messages[:2]', 'for step in steps:', 'recent.append(step)', 'size = tokens(', 'if size > self.window:', 'note = shorten(', 'recent = recent[-self.keep', 'return "\\n".join('] },
  'v3-shorten': { file: 'src/v3_memory.py', after: 'def shorten(', lines: ['lines = "\\n".join(old)', 'results = [line[:LINE]', 'return ["Earlier results'] },
  'meter-ask': { file: 'src/meter.py', after: 'def ask(self, model', lines: ['size = tokens(prompt)', 'used = self.sent', 'if self.budget is not None', 'raise Stopped(', 'self.prompts.append(size)', 'same = len(', 'self.fresh += tokens(', 'reply = model(prompt)', 'return reply'] },
};
export const PIECES = [
  [['v0-run', 'The loop'], ['v0-look', 'What it looks for'], ['meter-ask', 'One call of the model']],
  [['v1-run', 'The loop'], ['v1-cut', 'Find the tickets in a reply'], ['v1-read', 'Read a ticket'], ['v1-call', 'Use a tool'], ['meter-ask', 'One call of the model']],
  [['v2-run', 'The loop'], ['v2-side', 'All tickets at once'], ['v2-apart', 'A process for one tool'], ['v1-cut', 'Find the tickets, as in v1'], ['meter-ask', 'One call of the model']],
  [['v3-prompt', 'What goes onto the sheet'], ['v3-shorten', 'Fold old steps into a note'], ['v2-side', 'All tickets at once, as in v2'], ['v2-apart', 'A process for one tool, as in v2'], ['meter-ask', 'One call of the model']],
];
