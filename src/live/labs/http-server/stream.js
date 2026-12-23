/* The server in small, with the rules of labs/http-server. No pictures in here.
   A connection is a stream of letters. The reader takes one at a time and decides which request it belongs to.
   v0 one request, then the door is shut. v1 counts Content-Length and goes on. v2 reads like v1 and works on
   several at once. v3 reads with limits and a clock. check.mjs writes cases that the Go code has to agree with.
   how: what a mission changed in the code. perRead: the clock starts again with every read. lastWins: a header
   that comes twice keeps the last value. */

export const HEAD_TIME = 5, BODY_TIME = 30, IDLE = 5, BODY_SIZE = 1 << 20;          // seconds and bytes, as in pkg/v3
export const WAY = 25, WORK = 100;                                                  // ms, the settings of cmd/demo's ten pictures

const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
export const STATUS = { 200: 'OK', 400: 'Bad Request', 404: 'Not Found', 405: 'Method Not Allowed', 408: 'Request Timeout', 413: 'Request Entity Too Large', 501: 'Not Implemented', 505: 'HTTP Version Not Supported' };

/* ---------- what a client writes ---------- */
export const get = (path) => `GET ${path} HTTP/1.1\r\nHost: shop\r\n\r\n`;
export const post = (path, body, said = body.length) => `POST ${path} HTTP/1.1\r\nHost: shop\r\nContent-Length: ${said}\r\n\r\n${body}`;
/* one upload that says twice how long it is. By the first length it is one request, by the last one it is two */
export const HIDDEN = post('/add', 'salt');
export const twice = () => { const body = 'milk' + HIDDEN; return `POST /add HTTP/1.1\r\nHost: shop\r\nContent-Length: ${body.length}\r\nContent-Length: 4\r\n\r\n${body}`; };
/* the letters of a text as the picture shows them: the two signs at the end of a line are one */
export const letters = (text) => text.replace(/\r\n/g, '\n').split('');

/* ---------- the shop: pkg/list ---------- */
export function createShop() {
  const items = [];
  return {
    items,
    handle(req) {
      const reading = req.method === 'GET' || req.method === 'HEAD', picture = req.path.startsWith('/picture/');
      if (req.path === '/list' && reading) return { status: 200, body: items.join(', ') };
      if (req.path === '/add' && req.method === 'POST') { items.push(req.body); return { status: 200, body: 'added ' + req.body }; }
      if (picture && reading) return { status: 200, body: 'picture ' + req.path.slice(9) };
      if (req.path === '/list' || req.path === '/add' || picture) return { status: 405, body: req.method + ' does not work here' };
      return { status: 404, body: 'there is no ' + req.path };
    },
  };
}

/* ---------- one connection, one letter at a time ---------- */
export function createReader(version, how = {}) {
  let state = 'first', line = '', req = null, left = 0, wait = 0;
  const r = { version, end: null, closed: false, dead: false, need: null };
  const clock = (seconds, t) => { wait = seconds; r.end = t + seconds; };
  const reset = () => { state = 'first'; line = ''; req = null; left = 0; wait = 0; r.end = null; r.need = null; };
  const refuse = (status) => { r.closed = true; reset(); return { refuse: status }; };
  const bad = (status) => (version === 3 ? refuse(status) : ((r.closed = true), reset(), { drop: true }));
  const done = () => { const whole = req; reset(); if (version === 0) r.closed = true; return { role: 'body', req: whole }; };

  /* bytes have come from the network at time t. Only v3 looks at the time */
  r.arrive = (t) => {
    if (version !== 3) return;
    if (r.end === null) clock(HEAD_TIME, t);                                        // the first byte of a request
    else if (how.perRead) r.end = t + wait;                                         // the mistake: a new clock for every read
  };
  r.expired = (t) => version === 3 && r.end !== null && t >= r.end;
  r.started = () => state !== 'first' || line.length > 0;

  function head() {
    const h = req.header, length = h['content-length'], coding = h['transfer-encoding'];
    if (version === 0) return done();
    if (version < 3) {                                                              // v1 and v2: strconv.Atoi, and no questions
      const n = /^[+-]?\d+$/.test(length ?? '') ? Number(length) : 0;
      if (n < 0 || n > 2 ** 31) { r.dead = true; return { panic: true }; }
      r.need = left = n;
    } else {
      if ((h.host === undefined && req.version === 'HTTP/1.1') || h.host?.includes(',')) return refuse(400);
      if (length !== undefined && coding !== undefined) return refuse(400);
      if (coding !== undefined) return refuse(501);                                 // chunks are not part of this picture
      if (length !== undefined && !/^\d+$/.test(length)) return refuse(400);
      if (Number(length ?? 0) > BODY_SIZE) return refuse(413);
      r.need = left = Number(length ?? 0);
    }
    if (!left) return done();
    state = 'body'; return { role: 'blank' };
  }

  /* one letter, at time t. What it was, and whether a request is whole now */
  r.take = (ch, t = 0) => {
    if (r.closed || r.dead) return { role: 'lost' };
    if (state === 'body') {
      req.body += ch === '\n' ? '\r\n' : ch;
      left -= ch === '\n' ? 2 : 1;
      return left <= 0 ? done() : { role: 'body' };
    }
    if (ch !== '\n') { line += ch; return { role: state === 'first' ? 'first' : 'header' }; }
    const text = line; line = '';
    if (state === 'first') {
      const parts = text.split(' ');
      if (parts.length !== 3) return bad(400);
      req = { method: parts[0], path: parts[1], version: parts[2], header: {}, body: '' };
      if (version === 3 && !METHODS.includes(req.method)) return refuse(501);
      if (version === 3 && req.version !== 'HTTP/1.1' && req.version !== 'HTTP/1.0') return refuse(505);
      state = 'headers'; return { role: 'first', line: true };
    }
    if (text === '') { const out = head(); if (version === 3 && out.role === 'blank') clock(BODY_TIME, t); return { role: 'blank', line: true, ...out }; }
    const colon = text.indexOf(':'), name = (colon < 0 ? text : text.slice(0, colon)).toLowerCase();
    let value = colon < 0 ? '' : text.slice(colon + 1).trim();
    if (version === 3 && (colon < 0 || !/^[!#$%&'*+\-.^_`|~0-9a-z]+$/.test(name))) return refuse(400);
    if (version === 3 && !how.lastWins && req.header[name] !== undefined) value = `${req.header[name]}, ${value}`;
    req.header[name] = value;
    return { role: 'header', line: true };
  };
  return r;
}

/* ---------- the server's side of one connection: the letters in the pipe, the request on the desk, the answers ---------- */
let serial = 0;                                                                     // every letter keeps its own key
export function createHouse({ version, how = {}, shop = createShop() }) {
  const h = { version, shop, reader: createReader(version, how), pipe: [], card: null, jobs: [], count: 0 };
  /* a sender puts text into the pipe. who says whose it is, for the picture: the server does not know */
  h.send = (who, text, t = 0, mine = ++serial) => {
    const list = letters(text).map((ch, i) => ({ id: `l${++serial}`, ch, who, mine, start: i === 0 }));
    h.pipe.push(...list); h.reader.arrive(t); return list;
  };
  const fresh = () => ({ no: ++h.count, lines: [[]], body: [], need: null, over: false, stray: 0 });
  /* the head takes the next letter */
  h.read = (t = 0) => {
    const tile = h.pipe.shift();
    if (!tile) return null;
    if (!h.card || h.card.over) h.card = fresh();
    const card = h.card, got = h.reader.take(tile.ch, t);
    const inBody = got.role === 'body';
    if (inBody) card.body.push(tile); else card.lines.at(-1).push(tile);
    if (got.line) card.lines.push([]);
    if (h.reader.need !== null) card.need = h.reader.need;
    /* letters in front of a sender's first letter are left over from the request before */
    if (tile.start && !inBody && card.lines.length === 1 && card.lines[0].length > 1) card.stray = card.lines[0].length - 1;
    if (got.req) {
      card.over = true; card.req = got.req;
      const get = got.req.method === 'GET', head = got.req.method === 'HEAD';
      const answer = version === 0 && !get ? { status: 501, body: 'only GET works here' } : shop.handle(got.req);   // v0 takes GET only
      h.jobs.push({ no: card.no, path: got.req.path, method: got.req.method, safe: get || head, status: answer.status, body: answer.body, state: 'work', closing: version === 0 });
      if (version === 0) h.pipe.length = 0;
    }
    if (got.refuse) { card.over = true; card.refused = got.refuse; h.jobs.push({ no: card.no, status: got.refuse, body: STATUS[got.refuse], state: 'ready', closing: true }); h.pipe.length = 0; }
    if (got.drop || got.panic) { card.over = true; h.pipe.length = 0; }
    return { ...got, tile };
  };
  /* as far as the end of this line, or n letters */
  h.readLine = (t) => { let got; do got = h.read(t); while (got && !got.line && !got.req && !got.refuse && !got.drop && !got.panic); return got; };
  h.readAll = (t) => { let got, all = []; while ((got = h.read(t))) all.push(got); return all; };
  /* v3: the time of a request is over */
  h.expire = (t) => {
    if (!h.reader.expired(t)) return false;
    const begun = h.reader.started() || h.pipe.length > 0;
    h.reader.closed = true; h.pipe.length = 0;
    if (begun) h.jobs.push({ no: h.card && !h.card.over ? h.card.no : ++h.count, status: 408, body: STATUS[408], state: 'ready', closing: true });
    return true;
  };
  return h;
}

/* ten pictures, in ms: what takes how long, with the settings of cmd/demo. The Go tests measure the same three sums */
export function tenPictures(version) {
  const out = [], add = (kind, ms) => out.push({ kind, ms });
  if (version === 0) for (let i = 0; i < 10; i++) { add('knock', 2 * WAY); add('ask', WAY); add('make', WORK); add('answer', WAY); }
  else { add('knock', 2 * WAY); add('ask', WAY); if (version === 1) for (let i = 0; i < 10; i++) add('make', WORK); else add('make', WORK); add('answer', WAY); }
  return out;
}
