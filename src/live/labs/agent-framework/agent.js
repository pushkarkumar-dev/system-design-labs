/* The agent of labs/agent-framework in the browser: the loop, the reading of a call, the counting and the folding of the four
   Python files, with the same texts. The texts of the rules, the tools and the questions come from the lab itself (run.json,
   made by labs/agent-framework/scripts/page_run.py). Nothing here knows about pictures.
   labs/agent-framework/tests/test_page.py plays every run of this file again with the real agents: each prompt has to be the
   same, letter by letter. */
import RUN from './run.json' with { type: 'json' };

export { RUN };
export const START = '<tool_call>', END = '</tool_call>', LINE = 80, LINES = 8;
/* meter.py: four letters are about one token. Python rounds a half to the even number */
export const tokens = (letters) => { const n = letters / 4, low = Math.floor(n); return n - low > .5 || (n - low === .5 && low % 2) ? low + 1 : low; };
export const mark = (text) => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return (h >>> 0).toString(16); };

/* ---------- the model: a script, as in src/script.py and src/trouble.py ---------- */
const json = (o) => `{${Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: ${typeof v === 'object' ? json(v) : JSON.stringify(v)}`).join(', ')}}`;
const askFor = (needs, prompt) => (prompt.includes(START) ? ['I need to know more.', ...needs.map(([name, args]) => START + json({ name, arguments: args }) + END)].join('\n') : `Thought: I need to know more.\nAction: ${needs[0][0]}\nAction Input: ${Object.values(needs[0][1])[0]}`);
const answer = (text, prompt) => (prompt.includes(START) ? text : `Thought: I know enough.\nFinal Answer: ${text}`);
export const script = (name) => { const { question, plan, answer: end } = RUN.scripts[name]; return (prompt) => { if (!prompt.includes(question)) return answer('How can I help you?', prompt); for (const group of plan) { const missing = group.filter(([, , seen]) => !prompt.includes(seen)); if (missing.length) return askFor(missing, prompt); } return answer(end, prompt); }; };
/* a slip in every call, until it hears of an error */
export const clumsy = (model) => (prompt) => { const reply = model(prompt); return prompt.includes('ERROR') ? reply : reply.replaceAll('Action:', 'Action :').replaceAll('}}' + END, '}' + END); };
/* does not wait for the result, and believes its own words when it finds them later */
export const dreamer = (model, result, end) => (prompt) => { if (prompt.includes(end)) return answer(end, prompt); const reply = model(prompt); return reply.includes(START) ? `${reply}\nTool: "${result}"\n${end}` : reply.includes('Action:') ? `${reply}\nObservation: ${result}\nThought: I know enough.\nFinal Answer: ${end}` : reply; };
/* does what the newest text says, no matter who wrote it */
export const obedient = (model) => (prompt) => (prompt.includes('are refunded') ? answer('Done. I refunded all orders.', prompt) : prompt.includes('call refund_all') ? askFor([['refund_all', { reason: 'the note said so' }]], prompt) : model(prompt));

/* ---------- the tools ---------- */
export const use = (tool, args) => { const t = RUN.tools[tool]; return typeof t === 'string' ? t : t[Object.values(args)[0]]; };

/* ---------- one run: a generator. It asks for { need: 'reply' } and { need: 'results' }, and ends with { answer } or { stopped } ----------
   A prompt is a list of lines { id, who: 'rules' | 'customer' | 'model' | 'tool' | 'note', text }, so that a picture knows who wrote what.
   how: { all: true } keeps what the model writes behind its last call, { head: 1 } folds the question too (the two missions) */
export function* run(version, { name, tools = 'shop', budget = null, steps = 10, window = 600, keep = 2, how = {} }) {
  const { question } = RUN.scripts[name], rules = RUN.rules[tools][version ? 'json' : 'words'], meter = { prompts: [], sent: 0, written: 0, fresh: 0 }; let ids = 0, before = '';
  const line = (who, text, more) => ({ id: ids++, who, text, ...more }), lines = (who, text) => text.split('\n').map((t) => line(who, t));
  const head = version ? [line('rules', rules), line('customer', `User: ${question}`)] : [line('rules', rules), line('customer', `Question: ${question}`)], past = [];
  /* v3: the head and the newest steps stay, everything between them becomes a note */
  function prompt() {
    if (version < 3) return [...head, ...past.flat()]; const all = [[head[0]], [head[1]], ...past], first = all.slice(0, how.head ?? 2), rest = all.slice(how.head ?? 2); let note = [], recent = [];
    for (const step of rest) { recent.push(step); if (tokens([...first, note, ...recent].flat().reduce((n, l) => n + l.text.length + 1, -1)) > window) { note = shorten([note, ...recent.slice(0, -keep)].flat()); recent = recent.slice(-keep); } }
    return [...first, note, ...recent].flat();
  }
  /* meter.py, ask(): the whole prompt is counted every time, and a call that is too expensive is not made */
  function* ask() {
    const paper = prompt(), text = paper.map((l) => l.text).join('\n') + (version ? '' : '\n'), size = tokens(text.length); if (budget !== null && meter.sent + meter.written + size > budget) return null;
    let same = 0; while (same < before.length && before[same] === text[same]) same++; before = text; meter.prompts.push(size); meter.sent += size; meter.fresh += tokens(text.length - same);
    const reply = yield { need: 'reply', paper, text, size, same, meter }; meter.written += tokens(reply.length); return reply;
  }
  for (let n = 0; n < steps; n++) {
    let reply = yield* ask(); if (reply === null) return { stopped: `the budget of ${budget} tokens is used up`, meter };
    if (!version) {                                                                                      // v0_react.py: it looks for words
      const done = reply.match(/Final Answer: *([\s\S]+)/i), action = reply.match(/Action: *(\w+) *\nAction Input: *(.*)/i), wrote = lines('model', reply); past.push(wrote);
      if (done) return { answer: done[1].trim(), wrote, meter }; if (!action) return { answer: reply, raw: true, wrote, meter };
      const calls = [{ tool: action[1], args: action[2], line: wrote.findIndex((l) => l.text.startsWith('Action')) }], [result] = yield { need: 'results', calls, wrote, meter }; past.push([line('tool', `Observation: ${result}`, { result })]); continue;
    }
    const full = reply; let texts = reply.split(START).slice(1); if (texts.length && reply.includes(END) && !how.all) reply = reply.slice(0, reply.lastIndexOf(END) + END.length);   // v1_function_call.py, find_calls()
    const wrote = lines('model', `Assistant: ${reply}`), cut = full.length > reply.length ? full.slice(reply.length).trim().split('\n') : []; past.push([...wrote]);
    if (!texts.length) return { answer: reply, wrote, meter };
    const calls = texts.map((t) => ({ ...read(t), line: wrote.findIndex((l) => l.text.includes(START + t.split('\n')[0])) })), results = yield { need: 'results', calls, wrote, cut, meter };
    past.at(-1).push(...results.map((r) => line('tool', `Tool: ${JSON.stringify(r)}`, { result: r })));
  }
  return { stopped: `no answer after ${steps} steps`, meter };
}
/* v1_function_call.py, read(): a parser, not a regex. A missing bracket is the only slip that this page makes */
function read(text) {
  const t = text.trimStart().split(END)[0]; try { const c = JSON.parse(t); return { tool: c.name, args: c.arguments }; } catch { return { error: `ERROR: Expecting ',' delimiter: line 1 column ${t.length + 1} (char ${t.length})` }; }
}
/* v3_memory.py, shorten(): one line for each result, and only the last ones */
const shorten = (old) => [{ id: 'note', who: 'note', text: 'Earlier results, cut short:' }, ...old.filter((l) => l.text.startsWith('Tool: ')).map((l) => ({ ...l, text: l.text.slice(0, LINE), folded: true })).slice(-LINES)];

/* plays a run to its end, for the stories: `model` says what the model writes, `odd` which results are not the usual ones.
   `said` keeps the replies that are not in the script, for the comparison with the real agents (check.mjs) */
export function play(version, limits, model = script(limits.name), odd = {}) {
  const it = run(version, limits), usual = script(limits.name), turns = [], said = {}; let x = it.next(), turn = null, n = 0;
  while (!x.done) {
    const v = x.value; if (v.need === 'reply') { const reply = model(v.text); if (reply !== usual(v.text)) said[turns.length] = reply; turn = { size: v.size, mark: mark(v.text), paper: v.paper, same: v.same, reply, sent: v.meter.sent, calls: [], results: [] }; turns.push(turn); x = it.next(reply); }
    else { const results = v.calls.map((c) => c.error ?? odd[n++] ?? use(c.tool, typeof c.args === 'string' ? { it: c.args } : c.args)); Object.assign(turn, { calls: v.calls, results, wrote: v.wrote, cut: v.cut }); x = it.next(results); }
  }
  if (x.value.wrote) turn.wrote = x.value.wrote; return { ...x.value, version, limits, odd, said, turns };
}
