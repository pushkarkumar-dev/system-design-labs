/* The four episodes, one for each version. Every sheet, every copy and every answer comes from agent.js, so nothing is made up. */
import { clumsy, play as start, script } from './agent.js';
import { fmt, parts, scene } from './picture.js';

/* every run that is shown here. check.mjs hands them to the real agents */
export const played = [];
const play = (...run) => { played.push(start(...run)); return played.at(-1); };

/* The state of the shop while an episode is told. do() changes it, and the step keeps a copy */
function teller(version, tools = 'shop') {
  const s = { version, tools, lines: [], strips: [], people: [], runs: {}, model: .1, round: 0, slots: 6, most: 560, size: 0, sent: 0, sends: [], tin: { size: [], sent: [] } }, steps = []; let n = 0;
  /* the lines of one guest have keys of their own, so that a new line is never taken for an old one */
  const at = (id, end = '') => `line ${id}-${s.round}${end}`;
  const copy = () => ({ ...s, lines: s.lines.map((l) => ({ ...l, key: '-' + s.round })), tin: { size: [...s.tin.size], sent: [...s.tin.sent] }, strips: s.strips.map((q) => ({ ...q })), people: s.people.map((p) => ({ ...p })), runs: { ...s.runs }, sends: [...s.sends] });
  const t = {
    s, steps,
    step(say, at, more = {}) { steps.push({ say, at, view: scene(copy()), sound: 'step', ...more }); n++; s.sends = []; s.tin = { size: [], sent: [] }; s.think = false; s.limitNow = false; for (const l of s.lines) { l.focus = false; l.wait = 0; } for (const q of s.strips) { q.focus = false; q.wait = 0; } return t; },
    /* somebody new at the counter, with an empty sheet */
    guest(k, name, said, ...behind) { s.tin.sent.push([0, 0]); s.people = [{ k, name, said, tone: 'ask' }, ...behind.map((b) => ({ k: b }))]; s.round++; s.strips = []; s.sent = 0; s.runs = {}; s.model = .1; s.lines = []; return t; },
    paper(turn, more = {}) { s.lines = turn.paper.map((l) => ({ ...l, ...more[l.id] })); s.size = turn.size; return t; },
    /* a copy of the sheet goes to the model */
    copy(turn, wait = 0) { s.tin.size.push([wait, turn.size]); s.tin.sent.push([wait + 620, turn.sent]); t.paper(turn, Object.fromEntries(s.lines.map((l) => [l.id, { wait: l.wait, focus: l.focus }]))); s.strips.push({ size: turn.size, parts: parts(turn.paper), same: turn.same, focus: true, wait }); s.sent = turn.sent; s.model = wait ? .1 : 1; return t; },
    /* the model writes. Its lines appear one after the other */
    write(turn, wait = 0, focus = null) { let w = wait + 260; s.lines.push(...turn.wrote.map((l) => { const q = { ...l, wait: w, ms: 16, focus: focus ? focus(l) : false }; w += l.text.length * 7 + 90; return q; })); s.sends.push({ k: `w${n}-${s.lines.length}`, from: 'model', to: at(turn.wrote[0].id, ' >'), tone: 'back', ms: 420, wait }); s.model = .7; return t; },
    /* the program uses the tools, and the results come onto the sheet: they are the last lines of the next prompt */
    tools(turn, next, wait = 0, together = false) { const got = next.paper.filter((l) => l.who === 'tool' && !l.folded).slice(-turn.calls.length); let w = wait; turn.calls.forEach((c, i) => { if (!c.error) { const from = at(turn.wrote[c.line].id); s.sends.push({ k: `c${n}-${i}-${w}`, from, to: c.tool, ms: 460, wait: w }, { k: `r${n}-${i}-${w}`, from: c.tool, to: from, tone: 'back', ms: 460, wait: w + 640 }); if (!w) s.runs[c.tool] = { act: 1 }; } s.lines.push({ ...got[i], wait: w + (c.error ? 0 : 1050), ms: 9, focus: true }); if (!together) w += c.error ? 160 : 700; }); return t; },
    hear(name, said, tone = 'said', more = {}) { s.people[0] = { ...s.people[0], said, tone, ...more }; s.sends.push({ k: 'a' + n, from: at(s.lines.at(-1).id), to: s.people[0].k, tone: tone === 'bad' ? 'fail' : 'back', ms: 640 }); s.model = .1; return t; },
    rest() { s.runs = {}; return t; },
  }; t.at = at; return t;
}
const LAMPS = 'How many weeks will the lamps last?', FIRST = 'What runs out first: lamps, chairs or desks?', GUARANTEE = 'How long is the guarantee, and how long will the lamps last?';

/* ---------- v0: words ---------- */
function v0() {
  const a = play(0, { name: 'lamps' }), b = play(0, { name: 'lamps' }, clumsy(script('lamps'))), t = teller(0), { s } = t, [A, B, C, D] = a.turns, mark = (turn, bad) => { for (const l of s.lines) { const w = turn.wrote.find((q) => q.id === l.id)?.text; if (w?.startsWith('Action') && !(bad && w.startsWith('Action Input'))) l.mark = { n: w.startsWith('Action Input') ? 13 : 7, bad: w.startsWith('Action:') || w.startsWith('Action Input:') ? null : bad }; } };
  s.most = 380; t.guest('ana', 'Ana', LAMPS).paper(A).step('Ana has a question. The model cannot look into the storeroom. **It can only read and write.**', ['v0-run', 'prompt = f"', 'Question: {question}']);
  t.copy(A).step('So the program sends it a sheet: the rules and the question. The strip on the right is the copy.', ['v0-run', 'self.meter.ask(', 'self.model, prompt'], { sound: 'ride', key: true });
  t.write(A).step('The model writes down what it wants to know: **Action: stock**.', ['v0-run', 'self.meter.ask(', 'reply']);
  mark(A); s.model = .1; t.step('The program looks for exactly these letters. They are there, so this is a call.', ['v0-run', 'ACTION.search(', 'ACTION.search(reply)']);
  for (const l of s.lines) l.mark = null; t.tools(A, B).step('The program looks into the storeroom, and writes the result under it. The model never touches a tool.', ['v0-run', 'result = self.call(', 'self.call('], { sound: 'soft' });
  t.rest().copy(B).step('The model remembers nothing between two calls. So **the whole sheet goes over again.**', ['v0-run', 'prompt += f"', 'Observation: {result}'], { sound: 'ride', key: true });
  t.write(B).tools(B, C, 900).copy(C, 2100).step('Next it wants the sales. The sheet gets longer, and again all of it goes over.', ['v0-run', 'for _ in range(', 'for _ in range('], { sound: 'ride' });
  t.rest().write(C).tools(C, D, 900).copy(D, 2100).step('And the calculator. Pale is what the model has read before.', ['v0-run', 'self.meter.ask(', 'prompt'], { sound: 'ride' });
  t.rest().write(D).step('Everything it needs stands on the sheet now. The model writes **Final Answer**.', ['v0-run', 'ANSWER.search(', 'ANSWER.search(reply)']);
  t.hear('Ana', a.answer).step('Ana hears: 8 weeks. That is an agent: **a loop around a model that can only write.**', ['v0-run', 'return answer.group(1)', 'return'], { sound: 'yes', key: true });
  t.guest('ben', 'Ben', LAMPS).paper(b.turns[0]).copy(b.turns[0], 200).step('Ben asks the same. But today the model is a little careless.', ['v0-run', 'self.meter.ask(', 'self.model, prompt'], { sound: 'ride' });
  t.write(b.turns[0]).step('It writes one blank too many, in front of the colon: **Action : stock**.', ['v0-run', 'self.meter.ask(', 'reply']);
  mark(b.turns[0], 6); t.hear('Ben', 'Action : stock', 'bad', { mono: true }).step('The letters do not fit. The program sees no call, so it takes the text for the answer.', ['v0-run', 'return reply', 'return reply'], { sound: 'no', key: true, ask: { text: 'The program looks for the letters **Action:** without a blank. **What does Ben hear?**', options: [['The right answer', 'right'], ['An error message', 'error'], ['The raw text', 'raw']], truth: b.raw ? 'raw' : 'right' } });
  return { steps: t.steps, end: { say: '<b>Ben hears "Action : stock".</b> A call has to look different from an answer, and a slip has to go back to the model.', go: 'Next: v1, a call in JSON', bad: true } };
}

/* ---------- v1: JSON ---------- */
function v1() {
  const a = play(1, { name: 'lamps' }, clumsy(script('lamps'))), b = play(1, { name: 'hang' }, undefined, { 0: 'never' }), t = teller(1), { s } = t, [A, B, C, D] = a.turns, H = b.turns[0];
  t.guest('ben', 'Ben', LAMPS).paper(A).step('Ben asks again. The rules are new: a call is a ticket now, **JSON between two tags.**', ['v1-run', 'messages = [', 'self.rules']);
  t.copy(A).step('The sheet goes over. The rules have grown, because every tool says which arguments it wants.', ['v1-run', 'self.meter.ask(', 'self.prompt(messages)'], { sound: 'ride' });
  t.write(A).step('Two tickets in one reply. But the model has forgotten a bracket, in both of them.', ['v1-cut', 'calls = reply.split(', 'reply.split(START)']);
  s.model = .1; t.tools(A, B).step('The parser cannot read them. The error goes onto the sheet, **as a result.** Only the model gets to see it.', ['v1-call', 'return f"ERROR', 'ERROR: {error}'], { sound: 'soft', key: true, ask: { text: 'A bracket is missing, and the parser gives up. **Who hears about it?**', options: [['Ben', 'customer'], ['The model', 'model'], ['Nobody', 'nobody']], truth: B.paper.some((l) => l.result?.startsWith('ERROR')) ? 'model' : 'nobody' } });
  t.copy(B).step('Everything goes over again, with the two errors at the end.', ['v1-run', 'messages.append(', 'as_step(reply, results)'], { sound: 'ride' });
  t.write(B).step('The model reads them, and writes both tickets once more. Now they fit.', ['v1-read', 'raw_decode(', 'raw_decode(text.lstrip())']);
  t.tools(B, C).copy(C, 2600).step('The program uses one tool after the other. Then the sheet goes over for the third time.', ['v1-run', 'results = [', 'self.call(text) for text in calls'], { sound: 'ride' });
  t.rest().write(C).tools(C, D, 700).copy(D, 1900).step('The calculator, and a fourth copy.', ['v1-run', 'for _ in range(', 'for _ in range('], { sound: 'ride' });
  t.rest().write(D).hear('Ben', a.answer); s.sends.at(-1).wait = 1000; t.step('No ticket in this reply, so it is the answer. Ben hears 8 weeks, and nothing of the slip.', ['v1-run', 'return reply', 'return reply'], { sound: 'yes', key: true });
  t.guest('cem', 'Cem', b.turns[0].paper[1].text.slice(6), 'dia', 'eli').paper(H).copy(H, 300).step('Cem asks for a number, 9 to the power of 9 to the power of 9. Dia and Eli wait in the line.', ['v1-run', 'self.meter.ask(', 'self.prompt(messages)'], { sound: 'ride' });
  t.write(H); s.sends.push({ k: 'hang', from: t.at(H.wrote[H.calls[0].line].id), to: 'calculator', ms: 460, wait: 1100 }); s.runs.calculator = { act: 1, hot: .4 }; s.model = .1; t.step('The calculator starts, inside the program. The number has 370 million digits.', ['v1-call', 'return tool.function(', 'tool.function(**arguments)']);
  s.cold = true; s.runs.calculator = { act: 1, hot: 1, tag: ['never done', 'bad'] }; s.people.forEach((p, i) => { p.dim = false; if (i) p.tag = 'waits'; }); t.step('Nobody. The program waits for its tool, and all the others wait for the program.', ['v1-call', 'return tool.function(', 'tool.function(**arguments)'], { sound: 'off', key: true, ask: { text: 'The tool does not come back. **Who of the three still gets an answer?**', options: [['All three', 3], ['Dia and Eli', 2], ['Nobody', 0]], truth: waits(1, 3) } });
  return { steps: t.steps, end: { say: '<b>The program stands still.</b> A tool has to run where it can be stopped.', go: 'Next: v2, a room for each tool', bad: true } };
}
/* how many of the people who wait get an answer when a tool never ends: in v0 and v1 the tool is a part of the program */
export const waits = (version, people) => (version > 1 ? people : 0);

/* ---------- v2: a process for every call ---------- */
function v2() {
  const a = play(2, { name: 'hang' }, undefined, { 0: 'ERROR: no result after 10 s' }), b = play(2, { name: 'lamps' }), c = play(2, { name: 'three' }), t = teller(2), { s } = t, [A, B] = a.turns, E = c.turns;
  t.guest('cem', 'Cem', A.paper[1].text.slice(6), 'dia', 'eli').paper(A).copy(A, 300).step('Cem asks again. Now **every tool has a room of its own,** a process next to the program.', ['v2-apart', 'subprocess.Popen(', 'subprocess.Popen('], { sound: 'ride' });
  t.write(A); s.sends.push({ k: 'hang', from: t.at(A.wrote[A.calls[0].line].id), to: 'calculator', ms: 460, wait: 1100 }); s.runs.calculator = { act: 1, ring: .35, hot: .3 }; s.model = .1; t.step('The calculator starts to work, and with it a clock. The program does not wait for ever.', ['v2-apart', 'child.communicate(', 'self.timeout']);
  s.runs.calculator = { act: 0, ring: 1, off: true, offText: 'stopped' }; t.step('Ten seconds are over. The program stops the process, and everything that it has started.', ['v2-apart', 'os.killpg(', 'os.killpg(child.pid, signal.SIGKILL)'], { sound: 'off', key: true });
  s.lines.push({ ...B.paper.at(-1), focus: true, wait: 100, ms: 9 }); t.copy(B, 700).step('For the model that is a result like any other: **no result after 10 s**.', ['v2-apart', 'raise RuntimeError(f"no result', 'no result after'], { sound: 'ride' });
  t.rest().write(B).hear('Cem', a.answer); s.sends.at(-1).wait = 900; t.step('Cem gets an honest answer, and the next one can ask.', ['v2-run', 'return reply', 'return reply'], { sound: 'yes', key: true });
  t.guest('dia', 'Dia', LAMPS, 'eli').paper(b.turns[0]).copy(b.turns[0]).write(b.turns[0], 1100).tools(b.turns[0], b.turns[1], 2100, true).step('Dia asks for the lamps. Two tickets in one reply, and **both tools work at the same time.**', ['v2-side', 'asyncio.gather(', 'asyncio.gather(*running)'], { sound: 'ride' });
  t.rest().copy(b.turns[1]).write(b.turns[1], 1100).tools(b.turns[1], b.turns[2], 1800).copy(b.turns[2], 3000).write(b.turns[2], 4000).hear('Dia', b.answer); s.sends.at(-1).wait = 4800; t.rest().step('The calculator, one more copy, and Dia hears: 8 weeks.', ['v2-run', 'results = await', 'self.side_by_side(calls)'], { sound: 'ride' });
  t.guest('eli', 'Eli', FIRST); s.slots = 10; s.most = 1040; t.paper(E[0]).copy(E[0], 300).step('Eli wants to know what runs out first. There are nine things to look up, one after the other.', ['v2-run', 'self.meter.ask(', 'self.prompt(messages)'], { sound: 'ride' });
  for (const i of [1, 2, 3]) t.copy(E[i], (i - 1) * 420); t.step('Stock, sales, divide. Three steps, and the sheet has gone over four times.', ['v2-run', 'for _ in range(', 'for _ in range('], { sound: 'ride' });
  for (let i = 4; i < 10; i++) t.copy(E[i], (i - 4) * 300); t.step('Six more steps. Pale is what the model has read before, and **there is more of it every time.**', ['v2-run', 'messages.append(', 'messages.append('], { sound: 'ride' });
  s.strips.forEach((q) => { q.focus = false; }); s.model = .1; t.step(`Together ${fmt(c.meter.sent)}. What stands at the top was sent ten times, and it is on the bill ten times.`, ['meter-ask', 'self.prompts.append(', 'self.prompts.append(size)'], { sound: 'no', key: true, ask: { text: `The first copy has ${E[0].size} tokens, the tenth ${fmt(E[9].size)}. **How many were sent in all?**`, options: [[fmt(E[9].size), E[9].size], ['About 2,500', 2500], [fmt(c.meter.sent), c.meter.sent]], truth: c.meter.prompts.reduce((x, y) => x + y, 0) } });
  t.write(E[9]).hear('Eli', c.answer); s.sends.at(-1).wait = 1000; t.step('Eli hears: the chairs, in 5 weeks. That is right.', ['v2-run', 'return reply', 'return reply'], { sound: 'yes' });
  return { steps: t.steps, end: { say: `<b>The right answer, and a long bill.</b> Every step makes all later copies longer.`, go: 'Next: v3, fold the old steps' } };
}

/* ---------- v3: the old steps are folded ---------- */
function v3() {
  const a = play(3, { name: 'three' }), before = play(2, { name: 'three' }), b = play(3, { name: 'guarantee' }), plain = play(2, { name: 'guarantee' }), t = teller(3), { s } = t, E = a.turns, G = b.turns, over = before.turns[4];
  t.guest('eli', 'Eli', FIRST); s.slots = 10; s.most = 1040; s.limit = 600; t.paper(E[0]); for (let i = 0; i < 4; i++) t.copy(E[i], 200 + i * 300); t.step('Eli asks the same again. The first four copies are as before. New is the line below them.', ['v3-prompt', 'if size > self.window:', 'self.window'], { sound: 'ride' });
  t.write(E[3]); s.lines.push({ ...over.paper.at(-1), wait: 900, ms: 9, focus: true }); s.size = over.size; s.model = .1; t.step(`The next copy would have ${over.size} tokens, and **the window is 600.** Something has to go.`, ['v3-prompt', 'if size > self.window:', 'size > self.window'], { key: true });
  t.paper(E[4]); t.step('The program folds the old steps into a note. From each result the first 80 letters stay.', ['v3-shorten', 'results = [', 'line[:LINE]'], { sound: 'soft', key: true });
  for (const l of s.lines) l.focus = l.who === 'customer'; t.step('The question stays as it is. It is as old as the first step, and easy to lose.', ['v3-prompt', 'head, steps = messages[:2]', 'messages[:2]']);
  t.copy(E[4]).step(`The fifth copy has ${E[4].size} tokens instead of ${over.size}. The note comes from the program, not from the model.`, ['v3-prompt', 'return "\\n".join(', 'head + note + recent'], { sound: 'ride' });
  for (let i = 5; i < 10; i++) t.copy(E[i], (i - 5) * 300); t.step('Five more copies, and **none of them passes the line.**', ['v3-prompt', 'note = shorten(', 'shorten('], { sound: 'ride' });
  t.write(E[9]).hear('Eli', a.answer); s.sends.at(-1).wait = 900; t.step(`The same answer as in v2, for ${fmt(a.meter.sent)} tokens instead of ${fmt(before.meter.sent)}.`, ['v3-prompt', 'return "\\n".join(', 'head + note + recent'], { sound: 'yes', key: true });
  t.step(`v2: ${fmt(before.meter.fresh)} new tokens. Folding changes the beginning, so in v3 there are ${fmt(a.meter.fresh)}. The bright parts show it.`, ['meter-ask', 'self.fresh +=', 'prompt[same:]'], { sound: 'soft', key: true, ask: { text: 'A server can keep what it has read, up to the first letter that is different. **Which version gives it less work?**', options: [['v2, with the long sheet', 2], ['v3, with the short one', 3]], truth: before.meter.fresh < a.meter.fresh ? 2 : 3 } });
  s.people = []; t.guest('fay', 'Fay', GUARANTEE); s.slots = 8; s.most = Math.max(...b.meter.prompts); t.paper(G[0]).copy(G[0], 300).step('Fay asks how long the guarantee is, and how long the lamps will last.', ['v3-prompt', 'head, steps = messages[:2]', 'messages[:2]'], { sound: 'ride' });
  t.write(G[0]).tools(G[0], G[1], 700).copy(G[1], 2000).step('The guarantee stands in the manual, and the tool gives back **the whole manual.** One long strip.', ['meter-ask', 'size = tokens(prompt)', 'tokens(prompt)'], { sound: 'ride' });
  t.rest().write(G[1]).tools(G[1], G[2], 700).copy(G[2], 1900).step('Then the stock, and the manual goes over once more.', ['meter-ask', 'size = tokens(prompt)', 'tokens(prompt)'], { sound: 'ride' });
  t.rest().write(G[2]); t.paper(G[3]); t.copy(G[3], 700).step(`Now it is folded. The next copy has ${fmt(G[3].size)} tokens, and 80 letters of the manual are left.`, ['v3-shorten', 'results = [', 'line[:LINE]'], { sound: 'ride', key: true });
  t.write(G[3]).tools(G[3], G[4], 700).copy(G[4], 2000).step('It fetches the whole manual once more. **Folding saves tokens, and sometimes it costs them.**', ['v3-shorten', 'return ["Earlier results', 'results[-LINES:]'], { sound: 'no', key: true, ask: { text: 'The guarantee stood on the last line of the manual. That line is gone. **What does this agent do?**', options: [['It makes something up', 'guess'], ['It gives up', 'stop'], ['It gets the manual again', 'again']], truth: b.turns.filter((q) => q.calls.some((c) => c.tool === 'manual')).length > 1 ? 'again' : 'guess' } });
  t.rest().write(G[4]).tools(G[4], G[5], 700).copy(G[5], 1900).write(G[5], 2900).hear('Fay', b.answer); s.sends.at(-1).wait = 3800; t.rest().step(`Fay hears both. ${fmt(b.meter.sent)} tokens this time, and v2 would have sent ${fmt(plain.meter.sent)}.`, ['v3-prompt', 'return "\\n".join(', 'head + note + recent'], { sound: 'yes' });
  return { steps: t.steps, end: { say: '<b>That is a whole agent:</b> a loop, a sheet of paper, and a program that reads it. Now try to break it.', go: null } };
}
export const stories = [v0, v1, v2, v3];
