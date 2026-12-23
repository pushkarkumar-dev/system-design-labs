/* The lab's server in small, with the rules of protocol.py, server.py, cluster.py and of v0 to v3. The messages and the stamps
   are the real ones, letter for letter: tests/test_page.py plays them through the real servers. A tool that waits is a
   generator here, and every yield is the test of one GPU. No pictures and no clock in this file. */

export const VERSION = '2026-07-28', GPUS = 8, SECRET = 'the same for all copies', PAGE = 'http://bad.example';
const MCP = 'io.modelcontextprotocol/', KEEP = { ttlMs: 3600000, cacheScope: 'public' }, WHO = { [MCP + 'serverInfo']: { name: 'lab-server', version: '1.0.0' } };

/* ---- a text as Python's json.dumps writes it ---- */
export function dumps(x, sorted = false) {
  if (x === null || typeof x !== 'object') return JSON.stringify(x);
  if (Array.isArray(x)) return `[${x.map((v) => dumps(v, sorted)).join(', ')}]`;
  const keys = Object.keys(x); if (sorted) keys.sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}: ${dumps(x[k], sorted)}`).join(', ')}}`;
}

/* ---- the stamp: HMAC with SHA-256, as in hmac.new(secret, text, "sha256").hexdigest() ---- */
const primes = []; for (let n = 2; primes.length < 64; n++) if (primes.every((p) => n % p)) primes.push(n);
const part = (x) => Math.floor((x % 1) * 2 ** 32), ROUND = primes.map((p) => part(Math.cbrt(p))), START = primes.slice(0, 8).map((p) => part(Math.sqrt(p)));
export function sha256(bytes) {
  const n = bytes.length, all = [...bytes, 128]; while (all.length % 64 !== 56) all.push(0); for (let i = 7; i >= 0; i--) all.push(Math.floor(n * 8 / 2 ** (8 * i)) & 255);
  const turn = (x, r) => (x >>> r) | (x << (32 - r)), h = [...START], w = [];
  for (let at = 0; at < all.length; at += 64) {
    for (let i = 0; i < 64; i++) w[i] = i < 16 ? (all[at + 4 * i] << 24) | (all[at + 4 * i + 1] << 16) | (all[at + 4 * i + 2] << 8) | all[at + 4 * i + 3]
      : (w[i - 16] + (turn(w[i - 15], 7) ^ turn(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (turn(w[i - 2], 17) ^ turn(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0;
    let [a, b, c, d, e, f, g, z] = h;
    for (let i = 0; i < 64; i++) {
      const t = (z + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + ROUND[i] + w[i]) | 0, u = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      z = g; g = f; f = e; e = (d + t) | 0; d = c; c = b; b = a; a = (t + u) | 0;
    }
    [a, b, c, d, e, f, g, z].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
  }
  return h.flatMap((v) => [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
}
export function hmac(secret, text) {
  const bytes = (s) => [...s].map((c) => c.charCodeAt(0)), key = bytes(secret).length > 64 ? sha256(bytes(secret)) : bytes(secret), pad = (v) => Array.from({ length: 64 }, (_, i) => (key[i] || 0) ^ v);
  return sha256([...pad(0x5c), ...sha256([...pad(0x36), ...bytes(text)])]).map((v) => v.toString(16).padStart(2, '0')).join('');
}

/* ---- messages (protocol.py) ---- */
class Refused { constructor(code, message, data) { this.error = data === undefined ? { code, message } : { code, message, data }; } }
class Question { constructor(text, stamp) { this.result = { resultType: 'input_required', inputRequests: { sure: { method: 'elicitation/create', params: { mode: 'form', message: text, requestedSchema: { type: 'object', properties: {} } } } }, requestState: stamp }; } }
const answer = (message, result) => ({ jsonrpc: '2.0', id: message.id, result: { resultType: 'complete', ...result, _meta: WHO } });
const refusal = (message, refused) => ({ jsonrpc: '2.0', ...('id' in message ? { id: message.id } : {}), error: refused.error });
export function request(id, method, params, can, token = null) {
  const meta = { [MCP + 'protocolVersion']: VERSION, [MCP + 'clientInfo']: { name: 'lab-client', version: '1.0.0' }, [MCP + 'clientCapabilities']: can }; if (token !== null) meta.progressToken = token;
  return { jsonrpc: '2.0', id, method, params: { ...params, _meta: meta } };
}
/* what the app says in the headers of a POST */
export const headers = (message, origin = null) => ({ 'MCP-Protocol-Version': VERSION, 'Mcp-Method': message.method, ...(message.params.name ? { 'Mcp-Name': message.params.name } : {}), ...(origin ? { Origin: origin } : {}) });

/* ---- the GPU cluster and its tools (cluster.py) ---- */
export const cluster = () => ({ running: { 'big-model': { run: 7, hours: 214 }, 'test-run': { run: 31, hours: 2 } }, tested: 0 });
const NOTHING = { type: 'object', additionalProperties: false }, one = (name, more) => ({ type: 'object', properties: { [name]: { type: 'string', ...more } }, required: [name] });
const TOOLS = {
  jobs: { doc: 'Lists the jobs that are running', schema: NOTHING, * run(c) { return Object.entries(c.running).map(([name, job]) => `${name}: run ${job.run}, ${job.hours} hours`).join('\n'); } },
  check_gpus: { doc: 'Tests all GPUs one after the other. Takes a while.', schema: NOTHING, * run(c, call) { for (let gpu = 1; gpu <= GPUS; gpu++) { call.print(`testing GPU ${gpu}`); yield gpu; c.tested += 1; call.progress(gpu, GPUS); } return `all ${GPUS} GPUs work`; } },
  stop_job: { doc: 'Stops a job. What it has computed is lost.', schema: one('job'), * run(c, call, { job }) {
    const now = c.running[job]; if (!now) throw new Error(`no job '${job}', there are: ${Object.keys(c.running).join(', ')}`);
    if (!call.ask(`Stop ${job}, run ${now.run}? ${now.hours} hours of work are lost.`)) return `${job} goes on, the user said no`;
    delete c.running[job]; return `${job} is stopped`;
  } },
  read_log: { doc: 'Reads the log file of a job', schema: one('file', { format: 'path' }), * run() { throw new Error('the page has no files'); } },
};

/* ---- one running server program ---- */
export class Copy {
  constructor(version, c, { secret = SECRET, printsIntoPipe = false } = {}) { Object.assign(this, { version, c, secret, printsIntoPipe }); }

  /* the door of v1 (check_door): the status that the caller gets, or null */
  door(head) { return this.version > 0 && head.Origin !== undefined ? 403 : null; }

  /* A message has come in: the work on it. go() runs to the next wait, stop() ends it for good */
  open(message) {
    const { version, c, secret } = this, params = message.params, work = { message, gpu: null, news: [], printed: [], answer: undefined, over: false };
    const call = {
      print: (line) => work.printed.push(line),
      progress: (done, total) => { if (version >= 2 && params._meta.progressToken !== undefined) work.news.push({ jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken: params._meta.progressToken, progress: done, total } }); },
      ask: (question) => {
        if (version < 3) return true; const can = params._meta[MCP + 'clientCapabilities'].elicitation; if (!can || (Object.keys(can).length && !can.form)) throw new Refused(-32021, 'this tool has to ask the user, and the app cannot do that', { requiredCapabilities: { elicitation: { form: {} } } });
        const stamp = work.stamp = hmac(secret, dumps([params.name, params.arguments, question], true)), said = params.inputResponses?.sure;
        if (said && params.requestState === stamp) return said.action === 'accept'; throw new Question(question, stamp);
      },
    };
    const run = (function* () {
      try {
        if (message.method === 'tools/list') return answer(message, { tools: Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.doc, inputSchema: t.schema })), ...KEEP });
        const tool = TOOLS[params.name]; if (!tool) throw new Refused(-32602, `no tool '${params.name}'`); let text, failed = false;
        try { text = yield* tool.run(c, call, params.arguments); } catch (e) { if (!(e instanceof Error)) throw e; text = e.message; failed = true; }
        return answer(message, { content: [{ type: 'text', text }], isError: failed });
      } catch (e) { if (e instanceof Refused) return refusal(message, e); if (e instanceof Question) return answer(message, e.result); throw e; }
    })();
    work.go = () => { if (work.over) return work; const { value, done } = run.next(); work.gpu = done ? null : value; if (done) { work.answer = value; work.over = true; } return work; };
    work.stop = () => { if (!work.over) run.return(); work.over = true; work.gpu = null; return work; };
    work.end = () => { while (!work.over) work.go(); return work.answer; };
    return work;
  }
}

/* ---- the app (client.py): numbers its messages, and sends a call again when the server has asked ---- */
export class App {
  constructor(version) { this.version = version; this.number = 0; this.can = { elicitation: { form: {} } }; }
  send(method, params) { this.number += 1; return request(this.number, method, params, this.can, this.version >= 2 ? this.number : null); }
  tool(name, args = {}) { return this.send('tools/call', { name, arguments: args }); }
  again(message, reply, yes) { const { _meta, ...params } = message.params; return this.send('tools/call', { ...params, inputResponses: { sure: yes ? { action: 'accept', content: {} } : { action: 'decline' } }, requestState: reply.result.requestState }); }
}
export const asked = (reply) => (reply?.result?.resultType === 'input_required' ? reply.result.inputRequests.sure.params.message : null);
export const said = (reply) => reply?.error?.message ?? reply?.result?.content?.[0].text ?? null;
