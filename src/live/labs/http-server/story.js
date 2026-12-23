/* The four episodes of the page. The server is the real one of stream.js, so every letter lands where the rules put it.
   The times of the ten pictures are the settings of cmd/demo: 25 ms each way, 100 ms to make a picture. */
import { HIDDEN, createHouse, createReader, get, post, tenPictures, twice } from './stream.js';
import { dia, photo } from './scene.js';

function episode() {
  const steps = [], base = { heard: null, time: null, places: null, outside: null, closed: false, idle: null, why: null, dead: false };
  let h = null, on = { ...base };
  const e = {
    steps,
    house(version) { h = createHouse({ version }); on.ep = steps.length; return h; },
    show(more) { Object.assign(on, more); },
    step(say, at = null, { ask = null, sound = 'step', key = false } = {}) { steps.push({ say, at, view: photo(h, { ...on }), sound, key, ...(ask ? { ask } : {}) }); },
  };
  return e;
}
const sent = (h, ...nos) => h.jobs.forEach((j) => { if (!nos.length || nos.includes(j.no)) j.state = 'sent'; });
const state = (h, no, s) => { h.jobs.find((j) => j.no === no).state = s; };
const clock = (version, n, title = { long: 'ten pictures, so far', short: '10 pictures' }) => ({ parts: tenPictures(version).slice(0, n), title });
const ALL = { long: 'ten pictures, from the first knock to the last answer', short: '10 pictures' };
const phone = (text, bad = false) => [{ name: "Ana's phone", text, bad }];

/* the places of the server with Ana and four strangers. letters: what each stranger has sent */
export const strangers = (letters, clock = null) => [{ name: 'Ana', short: 'Ana', state: 'you', text: 'connected', tiny: 'in', clock: null },
  ...[1, 2, 3, 4].map((i) => (letters === null ? { name: 'free', short: 'free', state: 'free', text: '', clock: null } : { name: 'stranger', short: '?', state: 'slow', text: letters, clock }))];

function v0() {
  const e = episode(), { house, show, step } = e; let h = house(0);
  show({ heard: phone('wants 10 pictures'), idle: 'knock, knock: the phone waits', time: clock(0, 1) });
  step("Ana's phone wants ten pictures from a shop. First it knocks on the shop, and waits for an answer to the knock.", null, { sound: 'soft' });
  h.send('Ana', get('/picture/1')); show({ idle: null, time: clock(0, 2) });
  step('Then it writes into a pipe. A request is plain text, and it arrives one letter after the other.', ['v0-serve', 'http1.ReadHead(', 'ReadHead'], { key: true });
  h.readLine();
  step('The server takes one letter at a time, to the end of the line. Ana wants **GET /picture/1**.', ['v0-head', 'readLine(in)', 'readLine(in)']);
  h.readLine(); h.readLine(); show({ time: clock(0, 3) });
  step('It goes on, line by line, until a line is empty. The empty line says: that was everything.', ['v0-head', 'if line == ""', 'line == ""'], { key: true });
  sent(h); show({ closed: true, heard: phone('1 picture of 10'), time: clock(0, 4) });
  step('It sends the picture and shuts the pipe. For the phone, the end of the pipe is the end of the answer.', ['v0-serve', 'defer conn.Close()', 'conn.Close()'], { key: true, sound: 'off',
    ask: { text: 'The answer does not say how long it is. **How does the phone know that it has all of it?**', options: [['It counts 100 letters', 'count'], ['The pipe is shut', 'shut'], ['It waits one second', 'wait']], truth: h.reader.closed ? 'shut' : 'wait' } });
  h = house(0); show({ closed: false, idle: 'knock, knock: the phone waits again', time: clock(0, 5) });
  step('Picture 2 needs a new pipe. The phone knocks again, and waits again.', ['v0-serve', 'defer conn.Close()', 'conn.Close()'], { sound: 'soft' });
  h.send('Ana', get('/picture/2')); h.readAll(); sent(h); show({ idle: null, closed: true, heard: phone('2 pictures of 10'), time: clock(0, 8) });
  step('The same again: read to the empty line, send the picture, shut the pipe.', ['v0-serve', 'answer = s.Handle(req)', 's.Handle(req)']);
  show({ time: clock(0, 40, ALL), heard: phone('10 pictures, 10 knocks') });
  step('Ten pictures are ten knocks. **A quarter of the whole time** goes into knocking.', null, { key: true, sound: 'no' });
  return { steps: e.steps, end: { bad: true, say: '<b>Ten pictures, ten knocks.</b> The pipe is thrown away after every answer.', go: 'Next: v1, keep the pipe' } };
}

function v1() {
  const e = episode(), { house, show, step } = e, h = house(1);
  h.send('Ana adds', post('/add', 'cakes')); h.send('Ana asks', get('/list')); show({ heard: phone('wrote 2 requests') });
  step('Ana puts cakes on the list, and asks for the list right after. Both go into one open pipe.', ['v1-serve', 'for {', 'for'], { key: true, sound: 'soft' });
  h.readLine();
  step('Nothing in the pipe marks where the first request stops. The server starts in front and reads.', ['v1-serve', 'req, err := Read(in)', 'Read(in)']);
  h.readLine(); h.readLine(); h.readLine();
  step('Header after header, to the empty line. One header says: the body is **5 letters** long.', ['v1-read', 'said := req.Header["content-length"]', '"content-length"'], { key: true });
  for (let i = 0; i < 5; i++) h.read();
  step('Now it stops looking for lines. It counts: exactly five letters go into the body.', ['v1-read', 'io.ReadFull(in, req.Body)', 'ReadFull'], { sound: 'hit' });
  h.read();
  step('The very next letter is a G, so request 2 starts here. The pipe itself never said so.', ['v1-serve', 'req, err := Read(in)', 'Read(in)']);
  h.readAll(); sent(h); show({ heard: phone('the list: cakes') });
  step('Both are answered, and the pipe stays open. One knock was enough.', ['v1-serve', 'if !req.KeepAlive() {', 'KeepAlive()'], { sound: 'yes' });
  h.card = null; h.jobs.length = 0; h.shop.items.length = 0; h.count = 0;
  h.send('Ana adds', post('/add', 'cakes', 4)); h.send('Ana asks', get('/list')); show({ heard: phone('counted wrong') });
  step('Now the app counts wrong. The word is cakes, but the header says **4 letters**.', ['v1-read', 'strconv.Atoi(said)', 'Atoi(said)'], { key: true, sound: 'soft' });
  h.readLine(); h.readLine(); h.readLine(); h.readLine(); for (let i = 0; i < 4; i++) h.read(); sent(h);
  step('The server believes the number. It takes c, a, k, e, and stops. The s is still in the pipe.', ['v1-read', 'io.ReadFull(in, req.Body)', 'ReadFull']);
  h.readLine(); const first = h.card.lines[0].map((t) => t.ch).join('').split(' ')[0];
  step('The s sticks to the front of the next line. The server reads **sGET**.', ['v1-serve', 'req, err := Read(in)', 'Read(in)'], { key: true, sound: 'no',
    ask: { text: 'The word is cakes, and the header says 4. **What is the first word of the next request?**', options: [['GET', 'GET'], ['sGET', 'sGET'], ['cakes', 'cakes']], truth: first } });
  h.readAll(); sent(h); show({ heard: phone('an error, no list', true) });
  step('There is no word sGET. Ana gets an error and no list. One wrong number broke the next request.', ['v1-serve', 'answer := s.Handle(req)', 's.Handle(req)'], { sound: 'no' });
  h.card = null; h.jobs.length = 0; h.count = 0;
  for (const n of [1, 2, 3]) h.send(`pic ${n}`, get(`/picture/${n}`));
  h.readLine(); h.readLine(); h.readLine(); sent(h); h.readLine(); h.readLine(); h.readLine(); show({ heard: phone('asked for 10'), time: clock(1, 5) });
  step('Ana asks for ten pictures at once. The server makes one, and the others wait in the pipe, unread.', ['v1-serve', 'answer := s.Handle(req)', 's.Handle(req)'], { key: true });
  h.readAll(); sent(h); show({ heard: phone('10 pictures, 1 knock'), time: clock(1, 40, ALL) });
  step('One knock now. But the ten pictures are made **one after the other**.', ['v1-serve', 'for {', 'for'], { sound: 'soft' });
  return { steps: e.steps, end: { bad: true, say: '<b>The pipe stays, and counting works.</b> But one picture is made at a time.', go: 'Next: v2, work on all of them' } };
}

function v2() {
  const e = episode(), { house, show, step } = e; let h = house(2);
  for (const n of [1, 2, 3]) h.send(`pic ${n}`, get(`/picture/${n}`)); show({ heard: phone('sent 3, waits') });
  step("Ana's phone sends three requests at once. It does not wait for any answer.", ['v2-read', 'req, err := in.Next(s.stopping)', 'in.Next'], { key: true, sound: 'soft' });
  h.readAll();
  step('The server counts through them. Each one gets a place in a line, and its own worker.', ['v2-read', 'line <- place{req, answer}', 'place{req, answer}'], { key: true });
  state(h, 1, 'ready'); state(h, 3, 'ready');
  step('Picture 2 is a big one. Pictures 1 and 3 are ready first.', ['v2-read', 'running.Go(', 'running.Go']);
  state(h, 1, 'sent'); state(h, 3, 'held'); show({ heard: phone('got picture 1') });
  const order = h.jobs.map((j) => j.no), when = order.indexOf(3) > order.indexOf(2) ? 2 : 1;
  step('Only 1 may leave. An answer carries no number, so they go in the order of the questions.', ['v2-write', 'answer := <-p.answer', '<-p.answer'], { key: true, sound: 'no',
    ask: { text: 'Picture 3 is ready before picture 2. **When does the phone get picture 3?**', options: [['At once', 1], ['After picture 2', 2], ['Never', 0]], truth: when } });
  sent(h); show({ heard: phone('got 1, 2 and 3') });
  step('Picture 2 is ready at last. Now 2 and 3 leave together.', ['v2-write', 'for p := range line {', 'range line'], { sound: 'yes' });
  show({ time: clock(2, 9, ALL), heard: phone('10 pictures, 1 knock') });
  step('Ten pictures now take hardly longer than one, because they are all made at the same time.', ['v2-read', 'running.Go(', 'running.Go'], { key: true, sound: 'hit' });
  h.card = null; h.jobs.length = 0; h.count = 0; h.send('Ana adds', post('/add', 'milk')); h.send('Ana asks', get('/list')); h.readAll(); h.jobs[1].note = 'waits for 1'; h.jobs[1].body = 'the list'; show({ time: null, heard: phone('added, then asked'), foot: 'a POST runs alone' });
  step('A POST changes the list. So it runs alone, and the request behind it starts when it is done.', ['v2-read', 'if alone || !req.Safe() {', '!req.Safe()']);
  h = house(2); h.send('stranger', 'GE'); h.read(); h.read(); show({ foot: null, heard: phone('asks for nothing'), places: strangers('GE'), outside: dia('stuck', 'cannot get in', 'no place') });
  step('Four strangers send two letters and then nothing. The server waits, for ever. **Dia cannot get in.**', ['v2-read', 'req, err := in.Next(s.stopping)', 'in.Next'], { key: true, sound: 'off' });
  return { steps: e.steps, end: { bad: true, say: '<b>One slow sender holds a place for ever.</b> Five places, and nobody else gets in.', go: 'Next: v3, a clock and limits' } };
}

function v3() {
  const e = episode(), { house, show, step } = e; let h = house(3);
  h.send('stranger', 'G'); h.read(); show({ places: strangers('G', 1), outside: dia('wait', 'waits outside', 'waits'), heard: phone('is connected') });
  step('The strangers are back. Now a clock starts with the first letter: **5 seconds** for all the headers.', ['v3-next', 'r.clock(r.limits.HeadTime)', 'HeadTime'], { key: true });
  const more = h.send('stranger', 'E', 4)[0]; more.start = false; h.read(4); show({ places: strangers('GE', .2) });
  step('After 4 seconds a second letter comes. The clock does not care, and goes on.', ['v3-clock', 'r.conn.SetReadDeadline(r.end)', 'r.end']);
  const r = createReader(3); let over = 0; r.arrive(0); r.take('G', 0); for (let t = 1; t <= 60 && !over; t++) { if (r.expired(t)) over = t; else if (t % 4 === 0) r.arrive(t); }
  h.expire(5); h.card = null; h.jobs.length = 0; show({ places: strangers(null), outside: dia('in', 'gets in') });
  step('At second 5 the server says **408** and hangs up. The places are free, and Dia gets in.', ['v3-clock', 'r.conn.SetReadDeadline(r.end)', 'r.end'], { key: true, sound: 'hit',
    ask: { text: 'A letter every 4 seconds, and 5 seconds for the headers. **When does the server hang up?**', options: [['After 5 seconds', 5], ['After 9 seconds', 9], ['Never', 0]], truth: over } });
  h = house(3); const said = 'milk'.length + HIDDEN.length; h.send('upload', twice()); h.readLine(); h.readLine(); h.readLine(); h.readLine(); show({ places: null, outside: null, heard: phone('sends an upload') });
  step(`This upload says twice how long it is: ${said} letters, and 4. v3 keeps both values.`, ['v3-head', 'value = joined(req.Header, name, value)', 'joined'], { key: true, sound: 'soft' });
  h.readLine(); show({ why: 'two lengths', heard: phone('400, hung up', true) });
  step('By one number it is one request, by the other there is a second one inside. v3 refuses: **400**.', ['v3-length', 'strconv.ParseUint(length, 10, 64)', 'ParseUint'], { key: true, sound: 'hit',
    ask: { text: 'v1 takes the last length, which is 4. **What does v3 do with this upload?**', options: [['Takes the first', said], ['Takes the last', 4], ['Refuses it', 400]], truth: h.card.refused ?? h.card.need } });
  h = house(1); h.send('upload', twice()); h.readAll(); sent(h); show({ why: null, heard: phone('2 answers for 1 upload', true) });
  step('The same upload in v1: a second request comes out of the body, and the shop **adds salt**.', ['v3-head', 'value = joined(req.Header, name, value)', 'joined'], { sound: 'no' });
  h = house(3); h.send('stranger', post('/add', '', '4611686018427387904')); h.readAll(); sent(h); show({ why: 'too big', heard: phone('is not touched') });
  step('A body of 4 exabytes? v1 makes room for it, and the whole server ends. v3 says **413**.', ['v3-length', 'size > uint64(r.limits.BodySize)', 'BodySize'], { sound: 'yes', key: true });
  return { steps: e.steps, end: { say: '<b>Count to the letter, wait with a clock, believe nothing.</b> Now break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
