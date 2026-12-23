/* Which lines of the lab the page shows. They are read from the Python files when the site is built (src/lib/live/code.mjs). */
export const CODE = {
  'v0-serve': { file: 'src/v0_stdio.py', after: 'def serve(server', lines: ['for line in lines:', 'message = parse(line)', 'answer = asyncio.run(', 'if answer is not None:', 'out.write(json.dumps(answer)', 'out.flush()'] },
  'v0-main': { file: 'src/v0_stdio.py', after: 'def main(server', lines: ['pipe = sys.stdout', 'sys.stdout = sys.stderr', 'serve(server, sys.stdin, pipe)'] },
  'handle': { file: 'src/server.py', after: 'async def handle(self', lines: ['look_at_meta(params)', 'method = self.methods.get(', 'result = await method(params, call)', 'return answer(message, result)'] },
  'tool-call': { file: 'src/server.py', after: 'async def call_tool(', lines: ['tool = pick(self.tools', 'check(arguments, tool.schema)', 'arguments = self.stay_inside(', 'text, failed = await tool.function(', 'text, failed = str(error), True'] },
  'check-gpus': { file: 'src/cluster.py', after: 'async def check_gpus(', lines: ['for gpu in range', 'print(f"testing GPU', 'await self.test(gpu)', 'await call.progress(gpu, GPUS)'] },
  'v1-post': { file: 'src/v1_http.py', after: 'async def post(self', lines: ['self.check_door(request.headers)', 'message = parse(await request.body())', 'compare(request.headers, message)', 'return await self.respond(message)'] },
  'v1-door': { file: 'src/v1_http.py', after: 'def check_door(', lines: ['origin = headers.get("origin")', 'if origin is not None and origin', 'raise HTTPException(403'] },
  'v1-respond': { file: 'src/v1_http.py', after: 'async def respond(self', lines: ['answer = await self.server.handle(', 'return reply(answer)'] },
  'v2-respond': { file: 'src/v2_advanced.py', after: 'async def respond(self', lines: ['call = self.call_for(message)', 'work = asyncio.create_task(', 'news = await call.events.get()', 'if news is None:', 'return reply(work.result())', 'stream = self.stream(', 'return StreamingResponse('] },
  'v2-progress': { file: 'src/v2_advanced.py', after: 'async def progress(self', lines: ['if self.token is not None:', 'news = {"progressToken"', 'self.events.put_nowait('] },
  'v2-stream': { file: 'src/v2_advanced.py', after: 'async def stream(self', lines: ['while news is not None:', 'yield event(news)', 'news = await events.get()', 'yield event(work.result())', 'finally:', 'work.cancel()'] },
  'cluster-stop': { file: 'src/cluster.py', after: 'async def stop_job(', lines: ['now = self.running[job]', 'if not await call.ask(', 'return f"{job} goes on', 'del self.running[job]', 'return f"{job} is stopped"'] },
  'v3-ask': { file: 'src/v3_ask.py', after: 'async def ask(self', lines: ['self.can_the_app_ask()', 'seal = self.seal(question)', 'said = self.params.get("inputResponses"', 'if said and same(', 'return said.get("action") == "accept"', 'raise Question(question, seal)'] },
  'v3-seal': { file: 'src/v3_ask.py', after: 'def seal(self', lines: ['text = json.dumps(', 'return hmac.new('] },
  'v3-handle': { file: 'src/v3_ask.py', after: 'async def handle(self', lines: ['return await super().handle(', 'except Question as question:', 'return answer(message, question.result)'] },
  'serve-secret': { file: 'src/example_server.py', after: 'def http(version', lines: ['secret = os.environ.get("MCP_SECRET")', 'if secret is None:', 'secret = secrets.token_hex(32)', 'return V3(server'] },
};
export const PIECES = [
  [['v0-serve', 'Read a line, write a line'], ['v0-main', 'Keep print() out of the pipe'], ['handle', 'One message, one answer'], ['tool-call', 'Run a tool'], ['check-gpus', 'A slow tool']],
  [['v1-post', 'One message, one POST'], ['v1-door', 'No unknown web page'], ['v1-respond', 'Wait, then answer'], ['check-gpus', 'A slow tool']],
  [['v2-respond', 'A stream when there is news'], ['v2-progress', 'Say how far it is'], ['v2-stream', 'Send the news, stop when hung up'], ['tool-call', 'Run a tool'], ['cluster-stop', 'Stop a job']],
  [['v3-ask', 'End the call with a question'], ['v3-seal', 'The stamp'], ['v3-handle', 'The question becomes an answer'], ['cluster-stop', 'The tool that asks'], ['serve-secret', 'One secret for all copies']],
];
