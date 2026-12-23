/* The queue under traffic, for "Break it" and the missions. The queue is the one of queue.js, and what is lost, doubled or
   mixed up is read from the mailboxes, not assumed. One second of the visitor is ten seconds of the queue. */
import { createQueue } from './queue.js';
import { picture } from './picture.js';
import { COLORS, CREW, SLOW, TRIES, facts, post } from './story.js';

const SPEED = 10, DOWN = 20, BAD = 50, WAY = 3, NAMES = Object.keys(COLORS);      // seconds of the queue: a worker starts again, the mail server is slow, "done" is on its way
const some = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`, short = (no) => (no - 1) % 9 + 1;      // the picture has room for one digit: after order 9 of a person comes 1

/* more: 'ask' when a worker asks for more time. how: what a mission changed in the queue, see queue.js */
export function createLive({ version = 1, rate = 10, hide = 30, more = 'wait', how = {}, random = Math.random } = {}) {
  const live = { version, rate, hide, more, result: null }; let s = 0, next = 3, ids = 0, events = [], shown = 0, armed = null, watch = null, question = null, asked = null, crash = null, flash = null, pest = null, bounce = null, slow = 0, extra = 0, lost = 0;
  const q = createQueue({ version, hide, tries: TRIES, how }, () => Math.round(s * 1000)), air = [], people = new Map(NAMES.map((name, i) => [name, { k: name, name, tone: COLORS[name], mails: [], no: 0, at: i - 9 }])), workers = CREW.map((name, i) => ({ k: `w${i + 1}`, name, job: null, off: false, since: 0, back: 0, ask: 1 + i * 4 }));
  const open = (id) => q.list.some((m) => m.id === id) || workers.some((w) => w.job?.id === id) || air.some((a) => a.id === id), mailsOf = (who, no) => people.get(who).mails.filter((m) => m.no === no && !m.missing).length;

  /* an order comes in. Most often it is the customer who has waited longest */
  function order(name, o = {}) { const p = people.get(name), no = o.no ?? ++p.no; p.at = s; return q.send(`${name} ${short(no)}`, { who: name, no, show: short(no), group: name, key: `${name} ${no}`, tone: version === 3 ? COLORS[name] : undefined, work: 10 + random() * 4, ...o }); }
  const someone = () => { const l = NAMES.filter((n) => n !== watch?.who).sort((a, b) => people.get(a).at - people.get(b).at); return l[Math.floor(random() * 2.2)]; };

  for (let i = 0; i < 4; i++) order(NAMES[i]);

  /* ---------- the workers ---------- */
  function fall(w) {
    const job = w.job; crash = { k: `job:${job.id}:${job.receives}:${w.k}`, at: s }; w.job = null; w.off = true; w.back = s + DOWN; events.push(['off']); if (watch?.id === job.id) { watch.crashes = (watch.crashes || 0) + 1; watch.last = s; if (watch.crashes === 1) question = watch.harm; } else if (pest?.id === job.id) pest.crashes++;
    if (!version) { lost++; people.get(job.who).mails.push({ k: `gone:${job.id}`, no: job.no, text: String(job.show), missing: true }); }
  }
  function work(w) {
    if (w.off) { if (s >= w.back) { w.off = false; w.ask = s + 1; } return; } const job = w.job;
    if (!job) { if (s < w.ask) return; w.ask = s + 1; const [m] = q.take(1); if (!m) return; w.job = m; w.since = s; if (s < slow) { w.job.work = SLOW; watch?.touched?.add(m.id); } return; }
    const at = s - w.since; if (job.bad && at > job.work / 2) return fall(w); if (version && live.more === 'ask' && at < job.work && s > (w.more ?? -99) + 5) { const m = q.list.find((x) => x.receipt === job.receipt); if (m && q.rest(m) < 9) { q.more(job.receipt, live.hide); w.more = s; air.push({ k: `a${ids++}`, from: w.k, id: job.id, text: 'more time', t: 0 }); } }
    if (at < job.work) return; w.job = null; w.ask = s + 2; const { again } = post(people, job, w.k); if (again) { extra++; events.push(['no']); } else events.push(['soft', .2]); if (version) air.push({ k: `a${ids++}`, from: w.k, id: job.id, receipt: job.receipt, text: 'done', t: 0 });
  }
  function fly(dt) { for (const a of air) if ((a.t += dt / WAY) >= 1 && a.receipt && !q.done(a.receipt)) flash = { id: a.id, at: s }; for (let i = air.length - 1; i >= 0; i--) if (air[i].t >= 1) air.splice(i, 1); }

  /* ---------- breaking it ---------- */
  const finish = (r) => { live.result = { version, who: watch?.who, no: watch?.no, ...r }; watch = null; shown = 0; events.push(['result', live.result]); }, fresh = () => { live.result = null; asked = null; };
  live.kill = (i) => { fresh(); armed = { harm: 'kill', i, at: s }; };
  live.slow = () => { fresh(); slow = s + BAD; watch = { harm: 'slow', touched: new Set(), extra, dead: q.dead.length }; question = 'slow'; events.push(['off']); };
  live.poison = () => { fresh(); if (pest) { watch = pest; return finish({ harm: 'poison', crashes: pest.crashes, forever: true, broken: pest.crashes }); } const who = someone(), m = order(who, { bad: true, sub: 'no address' }); watch = { harm: 'poison', who, no: m.no, id: m.id, crashes: 0 }; };
  live.double = () => { fresh(); const who = someone(), a = order(who), b = order(who, { no: a.no }); watch = { harm: 'double', who, no: a.no, id: a.id, second: b?.id, refused: !b, at: s }; if (!b) bounce = { t: 0, name: a.body, tone: a.tone }; question = 'double'; };
  live.cancel = () => { fresh(); const who = someone(), a = order(who, { sub: 'order' }), b = order(who, { sub: 'cancel' }); watch = { harm: 'cancel', who, no: a.no, id: a.id, second: b.id }; armed = { harm: 'cancel', id: a.id, at: s }; };
  /* a crash waits until a worker is in the middle of its job */
  function strike() {
    const busy = workers.filter((w) => w.job && !w.job.bad), half = (w) => (s - w.since) / w.job.work, w = armed.id !== undefined ? busy.find((x) => x.job.id === armed.id && half(x) > .4) : armed.i !== undefined ? busy.find((x) => x === workers[armed.i]) : busy.find((x) => half(x) > .3 && half(x) < .7 && x.job.receives < 2);
    if (!w) { if (armed.i !== undefined || s - armed.at > 120) armed = null; return; } if (armed.harm === 'kill') watch = { harm: 'kill', who: w.job.who, no: w.job.no, id: w.job.id }; armed = null; watch.from = s; fall(w);
  }
  /* what became of it */
  function follow() {
    const { harm, id, who, no } = watch, mails = who && mailsOf(who, no), dead = q.dead.some((m) => m.id === id);
    if (harm === 'kill' && watch.crashes && !open(id) && s > watch.last + 6) return finish({ harm, lost: mails || dead ? 0 : 1, twice: Math.max(0, mails - 1), dead: dead && mails > 0, after: Math.round(s - watch.from), broken: mails ? Math.max(mails - 1, dead ? 1 : 0) : dead ? 0 : 1 });
    if (harm === 'cancel' && watch.crashes && !open(id) && !open(watch.second) && s > watch.last + 6) { const l = people.get(who).mails.filter((m) => !m.missing), a = l.findIndex((m) => m.no === no), b = l.findIndex((m) => m.no === no + 1); return finish({ harm, lost: a < 0 ? 1 : 0, mixed: a >= 0 && b >= 0 && b < a, broken: a < 0 || (b >= 0 && b < a) ? 1 : 0 }); }
    if (harm === 'poison') { if (!version && watch.crashes && s > watch.last + 6) return finish({ harm, crashes: 1, lost: 1, broken: 1 }); if (dead) return finish({ harm, crashes: watch.crashes, dead: true, broken: 0 }); if (version === 1 && watch.crashes >= 3 && s > watch.last + 6) { pest = watch; return finish({ harm, crashes: 3, forever: true, broken: 3 }); } }
    if (harm === 'double' && !open(id) && !(watch.second !== undefined && open(watch.second)) && s > watch.at + 12) return finish({ harm, twice: mails - 1, refused: watch.refused, broken: mails - 1 });
    if (harm === 'slow' && s > slow && ![...watch.touched].some((x) => open(x))) return finish({ harm, twice: extra - watch.extra, buried: q.dead.length - watch.dead, broken: extra - watch.extra });
  }
  /* a person takes the bad order off the belt, or sends a dead letter once more */
  const pull = () => { const i = q.list.findIndex((m) => m.id === pest.id); if (i >= 0) q.list.splice(i, 1); for (const w of workers) if (w.job?.id === pest.id) w.job = null; pest = null; live.result = null; };
  const resend = (id) => { const i = q.dead.findIndex((m) => m.id === id); if (i < 0) return; const [m] = q.dead.splice(i, 1); q.send(m.body, { who: m.who, no: m.no, group: m.group, tone: m.tone, work: 12 }); live.result = null; note = { text: `Somebody has looked at the order of ${m.who} and sent it again. It is a new job, and it counts from the start.`, at: s }; events.push(['ride']); }; let note = null;

  /* ---------- the clock ---------- */
  function step(dt) {
    s += dt; while (s > next) { next += (.5 + random()) * 60 / live.rate; order(someone()); } fly(dt); if (bounce && (bounce.t += dt / 14) >= 1) { bounce = null; crash = { k: 'bounce', at: s }; } for (const w of workers) work(w); if (armed) strike(); if (watch) follow();
    if (crash && s > crash.at + 8) crash = null; if (flash && s > flash.at + 12) flash = null; if (note && s > note.at + 60) note = null; for (const p of people.values()) if (p.mails.length > 9) p.mails.splice(0, p.mails.length - 9);
  }
  live.tick = (dt) => { shown += dt; if (live.result && shown > 13) live.result = null; if (question && live.guess) return; question = null; for (let x = dt * SPEED; x > 1e-6; x -= .2) step(Math.min(x, .2)); };
  live.events = () => { const l = events; events = []; return l; }; live.changed = (id) => { if (id === 'hide') q.hide = live.hide; };
  Object.defineProperties(live, { busy: { get: () => !!(armed || watch || question) }, time: { get: () => s }, queue: { get: () => q } });
  live.can = (what) => { const [k, i] = what.split(':'); return k === 'again' || (!live.busy && !!workers[i]?.job); }; live.press = (what) => { const [k, i] = what.split(':'); if (k === 'again') resend(+i); else live.kill(+i); };
  live.meters = () => [[String(q.waiting()), q.waiting() > 8], [String(extra), extra > 0], [String(lost), lost > 0]];

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const f = facts(version, q, workers, people, s), slot = (id) => q.list.findIndex((m) => m.id === id), last = room.narrow ? (version > 1 ? 4 : 6) : 7; Object.assign(f, { quick: true, run: true, press: !live.busy, crash: crash ? [crash.k] : undefined, shop: { act: bounce ? .9 : .4, tag: watch?.harm === 'double' && s < watch.at + 14 ? ['two clicks', 'plain'] : undefined } });
    for (const p of f.people) p.wrong = p.mails.slice(-3).some((m) => m.extra || m.missing); for (const w of f.workers) if (w.job && !w.off && s < slow + SLOW && w.done < 1 && workers.find((x) => x.k === w.k).job.work === SLOW) w.tag = null;
    f.sends = air.map((a) => ({ k: a.k, from: a.from, slot: Math.max(0, Math.min(last - 1, slot(a.id))), t: a.t, text: a.text, tone: a.text === 'done' ? 'good' : 'ask' })); f.bounce = bounce;
    const late = flash && slot(flash.id); if (flash && late >= 0 && late < last) f.marks = [{ k: 'late', to: 'p:' + flash.id, text: 'done? too late', tone: 'bad', side: 'bottom' }]; return picture(f, room);
  };

  /* ---------- in words ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    live.guess = guessing && !task; const is = (text, ...acts) => ({ text, acts }), ask = (text, ...l) => ({ text, ask: true, acts: l.map(([w, ok]) => [w, () => { question = null; asked = ok ? 'Right.' : 'Not this time.'; events.push([ok ? 'yes' : 'no']); }]) }), { who } = watch || {}, no = watch?.no && short(watch.no), enough = live.more === 'ask' || live.hide > SLOW + WAY;
    if (question && live.guess) {
      if (question === 'kill') return ask(`The worker crashes, with the job ${who} ${no} in its hands. **What becomes of the job?**`, ['It is gone', !version], ['Somebody else does it', version > 0]);
      if (question === 'poison') return ask(`${who} ${no} has no address, and the worker crashes on it. **How many workers will this job crash?**`, ['One', !version], ['Three', version > 1], ['It never stops', version === 1]);
      if (question === 'double') return ask(`${who} clicks twice, and the shop sends the same order twice. **How many mails does ${who} get?**`, ['One', version === 3], ['Two', version < 3]);
      if (question === 'cancel') return ask(`${who} orders and cancels. The worker with the order crashes. **What does ${who} read?**`, ['Ordered, then cancelled', version === 3], ['Cancelled, then ordered', version === 1 || version === 2], ['Only the cancellation', !version]);
      if (question === 'slow') return ask(`The mail server is slow, and every mail takes ${SLOW} seconds.${version ? ` A job is hidden for ${live.hide}.` : ''} **What do the customers get?**`, ['One mail, a bit later', !version || enough], ['The same mail again', version > 0 && !enough]);
    }
    if (armed) return is(armed.harm === 'cancel' ? `${watch.who} orders and cancels right after it. The worker with the order will crash.` : 'It waits until a worker is in the middle of its job.');
    if (watch) {
      if (watch.harm === 'kill') return is(version ? `The worker with ${who} ${no} has crashed. The clock of the job goes on, and nobody says done.` : `The worker with ${who} ${no} has crashed. Look at the belt: there is nothing left of the job.`);
      if (watch.harm === 'poison') return is(watch.crashes ? `${who} ${no} has no address. It has crashed ${some(watch.crashes, 'worker')} so far.` : `${who} ${no} has no address. The program that writes the mails cannot cope with that.`);
      if (watch.harm === 'double') return is(watch.refused ? `The key ${who} ${no} was here a moment ago, so the second one **bounces off.**` : `Now ${who} ${no} is on the belt twice, and to the queue these are two jobs.`);
      if (watch.harm === 'cancel') return is(version === 3 && !mailsOf(who, watch.no + 1) && !workers.some((w) => w.job?.id === watch.second) ? `The order hides behind its clock, and the cancellation **has to wait for it.**` : `The worker with the order has crashed. A free worker takes the cancellation.`);
      if (watch.harm === 'slow') return is(s < slow ? `Every mail takes ${SLOW} seconds now.${version ? ` The clock of a job runs for ${live.hide}${live.more === 'ask' ? ', but the workers ask for more time.' : '.'}` : ''}` : 'The mail server is fast again. What is left comes to its end.');
    }
    if (live.result) { const v = verdict(live.result, live); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: [...(v.pull && pest ? [['Take it out by hand', pull]] : []), ...(v.go !== undefined && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [])] }; }
    if (note) return is(note.text); if (pest) return { text: `The order without an address is still going round. It has crashed **${some(pest.crashes, 'worker')}** by now.`, bad: true, acts: [['Take it out by hand', pull]] };
    if (q.waiting() > 8 && !task) return is(`**${some(q.waiting(), 'job')} are waiting.** That is no harm: the belt keeps them until a worker is free, and the shop can go on selling.`);
    if (version && live.hide < 17 && live.more !== 'ask' && !task) return is(`A job takes up to 14 seconds, and the clock runs for ${live.hide}. Look at the mailboxes: **the same mail goes out again and again.**`);
    return is(['Every order is a job, and three workers do them. **A job that is taken leaves the belt.** Press a worker with a parcel to crash it.', 'A job that is out leaves a dark shell with a clock. **Only a "done" takes it off the belt.** Press a worker to crash it.', 'Every job counts its tries. After the third one it goes to the **dead letters**. Press a worker to crash it.', 'One colour is one person. **Only one job of each colour is out at a time.** Press a worker to crash it.'][version]);
  };
  return live;
}

const verdict = (r, live) => {
  const { who, version } = r, name = `${who} ${short(r.no || 1)}`;
  if (r.harm === 'kill') {
    if (r.lost) return { bad: true, text: `**${name} is gone.** The belt had given the job away, and the worker took it along. Nobody will ever know.`, go: 1 };
    if (r.broken) return { bad: true, text: `**${r.twice ? `${some(r.twice, 'mail')} too many${r.dead ? ', and the job is a dead letter as well' : ''}` : 'Done, and a dead letter as well'}.** When ${name} came back, several workers had it at the same time.` };
    return { text: `When the clock had run down, ${name} was back on the belt, and somebody else did it. **One mail, ${r.after} seconds after the crash.**` };
  }
  if (r.harm === 'poison') return r.forever ? { bad: true, text: `**It never stops.** ${name} has crashed ${some(r.crashes, 'worker')}, and every time it comes back.`, go: 2, pull: true } : r.dead ? { text: `Three tries, three crashes, and ${name} lies with the **dead letters**. Press it there: somebody adds the address and sends it again.` } : { bad: true, text: `**The order is gone**, and the mistake with it. Nobody knows that ${who} still waits for a mail.`, go: 1 };
  if (r.harm === 'double') return r.refused ? { text: `The second one had the same key, so it bounced off. **One order, one mail.**` } : { bad: true, text: `**Two mails for one order.** The shop sent the job twice, and nothing told the queue that they are the same.`, go: 3 };
  if (r.harm === 'cancel') return r.lost ? { bad: true, text: `**The order is lost**, and only the cancellation was done. ${who} reads about something that nobody ever confirmed.`, go: 1 } : r.mixed ? { bad: true, text: `**First the cancellation, then the order.** While the order waited for its clock, another worker did the cancellation.`, go: version === 3 ? undefined : 3 } : { text: `The cancellation waited until the order was done. **First the order, then the cancellation**, although a worker crashed.` };
  if (!r.broken) return { text: version ? 'Everything was slower, but there is **one mail for each order**: the clock never ran down while somebody worked.' : 'Everything was slower, but there is **one mail for each order**. What is gone from the belt cannot come back.' };
  return { bad: true, text: `**${some(r.twice, 'mail')} too many.** A mail took ${SLOW} seconds, and the clock ran for ${live.hide}. Turn the clock up, or let the workers ask for more time.` };
};

/* one field of the table: [what stands there, is it bad, the same in words] */
export const cell = (r) => (r.none ? null : [r.forever ? 'no end' : String(r.broken), r.broken > 0, found(r)]);
export const found = (r) => (!r.broken ? 'One mail for each order' : r.forever ? 'It comes back for ever' : r.lost ? 'One lost order' : r.mixed ? 'Two mails in the wrong order' : r.twice ? `${some(r.twice, 'mail')} too many` : 'Done, and a dead letter as well');
