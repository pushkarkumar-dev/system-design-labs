/* The four machines in small, with the same rules as labs/bytecode-vm/src/v0.rs to v3.rs, and the programs that run on
   them. No pictures. The words next to an instruction ("load n") are for people, the machine only sees the numbers.

   program(source, parts)   parts: [name, arguments, slots, instructions], the main program first. A jump counts from the start of its part
   compile(text)            a sum like `2 + 3 * double(4)` as a program, or { error }
   createVm({ version, program, room, how })
     step()                 one instruction. False when the program is over or can't go on
     at, line               the line that runs next, and the one that ran last
     stack                  [{ id, v, name, from }]: v is a number (BigInt), a function { fn, took, names, name } or { box: { id, v, name } }
     frames, lost           [{ id, back, base, line }]: the open notes, and in v0 the ones that had to make room
     error, over            why it stopped
     into                   { id: id }: what the last instruction laid on something else, for the picture
   how: { cut: false } leaves the values of a call on the stack, { share: false } keeps the old variable (the missions) */

const long = (n) => BigInt.asIntN(64, n), TWO = { add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b };
export const JUMPS = new Set(['call', 'value', 'return', 'jump', 'zero']);

export function program(source, parts) {
  const ops = [], starts = {}, list = []; let at = 0; for (const [name, , , lines] of parts) { starts[name] = at; at += lines.length; }
  for (const [name, args, slots, lines] of parts) {
    const from = ops.length; list.push({ name, args, from, to: from + lines.length, slots: [...args, ...slots], title: name ? `${name}(${args.join(', ')})` : '' });
    for (const l of lines) {
      const [what, a, b] = l.split(' '), slot = () => [...args, ...slots].indexOf(a);
      ops.push(what === 'push' ? { what, n: BigInt(a), say: ['push', a] } : what === 'load' || what === 'store' || what === 'take' ? { what, n: slot(), say: [what, a] } : what === 'call' ? { what, n: starts[a], m: parts.find((p) => p[0] === a)[1].length, say: ['call', a] }
        : what === 'make' ? { what, n: starts[a], to: a, say: ['make', a] } : what === 'value' ? { what, n: +a, say: ['call it', ''] } : what === 'zero' ? { what, n: from + +a, say: ['if 0, go to', String(from + +a)] } : what === 'jump' ? { what, n: from + +a, say: ['go to', String(from + +a)] } : { what, say: [what, ''] });
      if (b) ops.at(-1).m = +b;
    }
  }
  return { source, ops, parts: list };
}

/* ---------- the programs of src/programs.rs ---------- */
const DOUBLE = ['double', ['n'], [], ['load n', 'load n', 'add', 'return']], FACTORIAL = ['factorial', ['n'], [], ['load n', 'zero 9', 'load n', 'load n', 'push 1', 'sub', 'call factorial', 'mul', 'return', 'push 1', 'return']];
const COUNTDOWN = ['countdown', ['n'], [], ['load n', 'zero 7', 'load n', 'push 1', 'sub', 'call countdown', 'return', 'push 0', 'return']], FIB = ['fib', ['n'], [], ['load n', 'zero 16', 'load n', 'push 1', 'sub', 'zero 16', 'load n', 'push 1', 'sub', 'call fib', 'load n', 'push 2', 'sub', 'call fib', 'add', 'return', 'load n', 'return']];
const NEXT = ['next', [], ['count'], ['load count', 'push 1', 'add', 'store count', 'load count', 'return']], KNOWN = { double: DOUBLE, factorial: FACTORIAL, countdown: COUNTDOWN, fib: FIB };
export const PROGRAMS = {
  plusDouble: () => program('100 + double(5)', [['', [], [], ['push 100', 'push 5', 'call double', 'add', 'halt']], DOUBLE]),
  factorial: (n) => program(`factorial(${n})`, [['', [], [], [`push ${n}`, 'call factorial', 'halt']], FACTORIAL]),
  countdown: (n) => program(`countdown(${n})`, [['', [], [], [`push ${n}`, 'call countdown', 'halt']], COUNTDOWN]),
  counter: () => program('a counter', [['', [], ['count', 'next'], ['push 0', 'make next', 'take count', 'load next', 'value 0', 'load next', 'value 0', 'load next', 'value 0', 'halt']], NEXT]),
  account: () => program('an account for two', [['', [], ['money', 'pay_in', 'show'], ['push 100', 'make pay_in', 'take money', 'make show', 'take money', 'load pay_in', 'push 50', 'value 1', 'load show', 'value 0', 'halt']], ['pay_in', ['x'], ['money'], ['load money', 'load x', 'add', 'store money', 'load money', 'return']], ['show', [], ['money'], ['load money', 'return']]]),
  twoCounters: () => program('two counters', [['', [], ['a', 'b'], ['call make_counter', 'call make_counter', 'load a', 'value 0', 'load a', 'value 0', 'load b', 'value 0', 'halt']], ['make_counter', [], ['count'], ['push 0', 'make next', 'take count', 'return']], NEXT]),
};

/* ---------- a sum of your own ---------- */
/* numbers, + - *, brackets, and the four functions. What comes last in the sum is called first by nobody: the numbers go on
   the stack from left to right, and each sign works on the two on top. Also gives the right answer, worked out without the machine */
export function compile(text) {
  const words = text.toLowerCase().match(/\d+|[a-z_]+|[-+*()]|\S/g) || [], out = [], used = new Set(); let i = 0; const stop = (say) => { throw new Error(say); }, eat = (t) => { if (words[i] !== t) stop(words[i] === undefined ? `There is a ${t} missing at the end.` : `Here I wanted a ${t}, not "${words[i].slice(0, 10)}".`); i++; };
  const RIGHT = { double: (n) => n * 2n, factorial: (n) => { if (n < 0n) return null; let f = 1n; for (let k = 2n; k <= n; k++) f = long(f * k); return f; }, countdown: (n) => (n < 0n ? null : 0n), fib: (n) => { if (n < 0n) return null; let [a, b] = [0n, 1n]; for (let k = 0n; k < n; k++) [a, b] = [b, long(a + b)]; return a; } };
  const factor = () => {
    const t = words[i]; if (t === undefined) stop('The sum is not finished.'); i++; if (/^\d+$/.test(t)) { if (t.length > 9) stop('Nine digits are enough.'); out.push(`push ${t}`); return BigInt(t); } if (t === '-') { out.push('push 0'); const v = factor(); out.push('sub'); return v === null ? null : long(-v); }
    if (t === '(') { const v = sum(); eat(')'); return v; } if (!KNOWN[t]) stop(/^[a-z_]+$/.test(t) ? `I don't know "${t.slice(0, 12)}". I know double, factorial, countdown and fib.` : `I can't read "${t.slice(0, 6)}" here.`); eat('('); const n = sum(); eat(')'); out.push(`call ${t}`); used.add(t); if (n !== null && n > 5000n) return t === 'double' ? long(n * 2n) : null; return n === null ? null : RIGHT[t](n);
  };
  const many = (signs, part) => () => { let v = part(); while (signs[words[i]]) { const what = signs[words[i++]], w = part(); out.push(what); v = v === null || w === null ? null : long(TWO[what](v, w)); } return v; }, sum = (...a) => many({ '+': 'add', '-': 'sub' }, many({ '*': 'mul' }, factor))(...a);
  try { if (!words.length) return null; const right = sum(); if (i < words.length) stop(`Here I wanted a sign, not "${words[i].slice(0, 10)}".`); if (out.length > 24) stop('That is too long for this little machine.'); return { program: program(text.trim().toLowerCase(), [['', [], [], [...out, 'halt']], ...Object.keys(KNOWN).filter((k) => used.has(k)).map((k) => KNOWN[k])]), right }; } catch (e) { return { error: e.message }; }
}

/* ---------- the machine ---------- */
export const isFn = (v) => typeof v === 'object' && v.fn !== undefined, isBox = (v) => typeof v === 'object' && v.box !== undefined;
/* the same words as `Display` in src/lib.rs */
export const text = (v) => (isFn(v) ? `fn@${v.fn}` : isBox(v) ? `[${text(v.box.v)}]` : String(v));

export function createVm({ version = 3, program: p, room = 256, how = {} }) {
  const { ops, parts } = p, stack = [], frames = [], lost = [], vm = { version, program: p, ops, stack, frames, lost, at: 0, line: 0, steps: 0, calls: 0, deepest: 0, error: null, over: false, into: {}, tail: false, room }; let ids = 0, boxes = 0;
  class Stop extends Error {} const stop = (why) => { throw new Stop(why); };
  const partOf = (line) => parts.findLast((q) => q.from <= line) || parts[0], base = () => frames.at(-1)?.base ?? 0, named = (place, line = vm.line) => partOf(line).slots[place - base()];
  const put = (v, from, id = ++ids) => { stack.push({ id, v, from, name: named(stack.length) }); }, pop = () => stack.pop() ?? stop('EmptyStack'), number = () => { const t = pop(); return typeof t.v === 'bigint' ? t : stop('NotANumber'); }, slot = (n) => stack[base() + n] ?? stop('NoSuchSlot'), inside = (v) => (isBox(v) ? v.box.v : v);

  function load(n) { const s = slot(n); put(version > 1 ? inside(s.v) : s.v, isBox(s.v) ? `box${s.v.box.id}` : s.id); }
  function store(n) { const t = pop(), s = slot(n); if (isBox(s.v)) { s.v.box.v = t.v; vm.into[t.id] = `box${s.v.box.id}`; } else { vm.into[s.id] = s.id; s.v = t.v; s.id = t.id; } }
  function take(n) {
    const s = slot(n), f = stack.at(-1); let v = s.v; if (version > 1) { v = isBox(s.v) ? s.v : { box: { id: ++boxes, v: s.v, name: s.name, from: s.id } }; if (how.share !== false) s.v = v; }
    if (!isFn(f.v)) stop('NotAFunction'); f.v = { ...f.v, took: [...f.v.took, v], names: [...f.v.names, s.name] }; vm.took = [s.id, f.id];
  }
  function call(line, args) {
    const from = stack.length - args; if (from < 0) stop('EmptyStack'); vm.calls++;
    if (version === 3 && ops[vm.at]?.what === 'return') { stack.splice(base(), Math.max(0, from - base())); vm.tail = true; }
    else { if (version === 0) lost.push(...frames.splice(0)); else if (frames.length === room) stop('TooManyFrames'); frames.push({ id: vm.calls, back: vm.at, base: from, line: vm.line }); }
    vm.at = line; const b = base(); for (let i = b; i < stack.length; i++) stack[i].name = partOf(line).slots[i - b];
  }
  function value(args) { const place = stack.length - args - 1, f = stack[place]; if (!f) stop('EmptyStack'); if (!isFn(f.v)) stop('NotAFunction'); stack.splice(place, 1); for (const v of f.v.took) stack.push({ id: ++ids, v, from: f.id }); call(f.v.fn, args + f.v.took.length); }
  function giveBack() { if (!frames.length) stop('NoWayBack'); const result = pop(), note = frames.pop(); if (how.cut !== false) stack.length = Math.min(stack.length, note.base); vm.at = note.back; vm.fell = result.id; put(result.v, null, result.id); stack.at(-1).name = named(stack.length - 1, note.back); }

  vm.step = () => {
    if (vm.over || vm.error) return false; vm.into = {}; vm.tail = false; vm.took = null; vm.fell = null; vm.line = vm.at; const op = ops[vm.at];
    try {
      if (!op) stop('NoSuchLine'); vm.at++; const { what, n, m } = op;
      if (what === 'push') put(n, 'head'); else if (TWO[what]) { const b = number(), a = number(); vm.into[b.id] = a.id; put(long(TWO[what](a.v, b.v)), null, a.id); } else if (what === 'load') load(n); else if (what === 'store') store(n); else if (what === 'jump') vm.at = n; else if (what === 'zero') { if (number().v === 0n) vm.at = n; }
      else if (what === 'call') call(n, m); else if (what === 'make') put({ fn: n, took: [], names: [], name: op.to }, 'head'); else if (what === 'take') take(n); else if (what === 'value') value(n); else if (what === 'return') giveBack(); else vm.over = true;
    } catch (e) { if (!(e instanceof Stop)) throw e; vm.error = e.message; if (!op) vm.line = vm.at - 1; return false; }
    if (op.what === 'halt') vm.at = vm.line; else { vm.steps++; vm.deepest = Math.max(vm.deepest, frames.length); } return !vm.over;
  };
  vm.result = () => (vm.error || !stack.length ? null : stack.at(-1).v); vm.partOf = partOf; vm.base = base; return vm;
}
