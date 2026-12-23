/* The four episodes, step by step. Every answer comes out of the four locks in lock.js, so nothing here is made up. */
import { createBank } from './lock.js';
import { scene } from './picture.js';

function episode(version, make = createBank, ids = ['ana', 'ben']) {
  const steps = [], state = {}, slip = {};
  let bank = make(version), sends = [], n = 0;
  /* a light from one thing to another; each one starts after the one before */
  const fly = (from, to, text, tone = 'ask', short) => sends.push({ k: `s${++n}`, from, to, text, short, tone, ms: 520, wait: sends.length * 480 });
  const step = (say, at, { sound = 'step', key, ask, ...extra } = {}) => {
    const keys = bank.keys(), now = { keys: () => keys, value: bank.value, chips: bank.chips.slice(), newest: bank.newest, last: bank.last };
    const people = ids.map((id) => ({ id, state: state[id], slip: slip[id], bad: slip[id]?.[2] }));
    steps.push({ say, at, sound, key, ask, view: scene({ v: version, bank: now, people, sends, ...extra }) }); sends = [];
  };
  return {
    steps, step, fly, state, slip, get bank() { return bank; },
    fresh(tokens = 0) { bank = make(version); for (let i = 0; i < tokens; i++) { bank.acquire('bank'); bank.release('bank'); } for (const id in state) delete state[id]; for (const id in slip) delete slip[id]; },
    /* ask the lock server for the key, and show the answer */
    take(w) { const ok = bank.acquire(w); fly(w, 'hook', 'may I?', 'ask', '?'); if (!ok) fly('hook', w, 'no', 'fail'); return ok; },
    read(w, takes) { const r = bank.read(w); if (r.ok) { fly('amount', w, String(r.value), 'back'); slip[w] = [`save ${r.value - takes}`, String(r.value - takes)]; this.plan = { ...this.plan, [w]: r.value - takes }; } else fly(version > 1 ? 'door' : 'amount', w, 'too old', 'fail', 'old'); return r; },
    save(w) { const to = this.plan[w], r = bank.save(w, to); fly(w, 'amount', `save ${to}`, r.ok ? 'gold' : 'fail', String(to)); if (r.ok) delete slip[w]; else slip[w] = [`save ${to}`, String(to), 1]; return r; },
  };
}

/* v0: a plain lock */
function v0(make) {
  const e = episode(0, make), { step, state, slip, fly } = e;
  slip.ana = ['take 10', '−10']; slip.ben = ['take 20', '−20'];
  step('**Ana** wants to take 10 from the account, and **Ben** wants to take 20. There is 100 in it.', null, { sound: 'soft' });
  e.take('ana'); step('A key hangs on a hook, and only one can have it. **Ana takes it.**', ['v0-take', 'l.holder[key] = worker', 'l.holder[key] = worker']);
  e.take('ben'); step('Ben asks for the key too. **The hook is empty**, so Ben has to wait.', ['v0-take', 'if _, taken := l.holder[key]; taken {', 'taken'], { sound: 'no' });
  e.read('ana', 10); e.save('ana'); step('Ana reads 100, takes 10 off and **saves 90.**', ['v0-save', 'd.values[key] = value', 'value'], { key: true, sound: 'yes' });
  e.bank.release('ana'); fly('ana', 'hook', 'back', 'back'); e.take('ben'); step('Ana hangs the key back, and **now Ben gets it.**', ['v0-give', 'delete(l.holder, key)', 'delete']);
  e.read('ben', 20); e.save('ben'); e.bank.release('ben'); step('Ben reads 90 and saves 70. Both are in: **nothing got lost.**', ['v0-save', 'd.values[key] = value', 'value'], { sound: 'yes' });
  e.fresh(); slip.ben = ['take 20', '−20']; e.take('ana'); e.read('ana', 10); step('A new day with 100. Ana takes the key and reads the balance.', ['v0-take', 'l.holder[key] = worker', 'l.holder[key] = worker']);
  state.ana = 'crashed'; step('Then Ana\'s program **crashes**, with the key in its hand.', null, { key: true, sound: 'off', jolt: 1, focus: 'hook' });
  e.bank.sleep(3600000); const late = e.take('ben') ? 'soon' : 'never';
  step('**Never.** Ben asks again an hour later, and the answer is still no.', ['v0-take', 'return false', 'false'], { key: true, sound: 'no', ask: { text: 'Ana has crashed. **When does Ben get the key?**', options: [['After a few seconds', 'soon'], ['Right away', 'now'], ['Never', 'never']], truth: late } });
  return { steps: e.steps, end: { say: '<b>One dead worker locks everybody out.</b> Somebody has to take the key away by hand.', go: 'Next: v1, a key that runs out', bad: true } };
}

/* v1: the key is only lent */
function v1(make) {
  const e = episode(1, make), { step, state, slip, fly } = e;
  slip.ben = ['take 20', '−20']; e.take('ana'); step('Now a key lasts 5 seconds. Ana takes it, and **its ring of time starts to run.**', ['v1-take', 'l.leases[key] = lease{worker, l.now().Add(ttl)}', 'ttl']);
  e.bank.sleep(3000); state.ana = 'crashed'; step('Ana\'s program crashes. Nothing is given back, but **the ring runs on.**', ['v1-has', 'return taken && lease.worker == worker && l.now()', 'l.now()'], { sound: 'off', jolt: 1 });
  e.bank.sleep(2100); step('After 5 seconds **the key melts**, and a new one hangs on the hook.', ['v1-take', 'if old, taken := l.leases[key]; taken &&', 'taken'], { key: true, sound: 'hit' });
  e.take('ben'); e.read('ben', 20); e.save('ben'); e.bank.release('ben'); step('Ben takes it, reads 100 and saves 80. **A crash stops nobody now.**', ['v1-save', 'd.values[key] = value', 'value'], { sound: 'yes' });
  e.fresh(); slip.ben = ['take 20', '−20']; e.take('ana'); e.read('ana', 10); step('A new day with 100. Ana takes the key, reads 100 and wants to save 90.', ['v1-take', 'l.leases[key] = lease{worker, l.now().Add(ttl)}', 'ttl']);
  e.bank.sleep(3000); state.ana = 'asleep'; step('Then Ana\'s program **stands still**: it stops to clean up its memory. Ana does not notice.', null, { key: true, sound: 'off', jolt: 1 });
  e.bank.sleep(3000); e.take('ben'); step('The ring runs out. The key in Ana\'s hand melts, and **Ben takes a new one.**', ['v1-take', 'l.leases[key] = lease{worker, l.now().Add(ttl)}', 'lease{worker'], { key: true });
  e.read('ben', 20); e.save('ben'); e.bank.release('ben'); fly('ben', 'hook', 'back', 'back'); step('Ben reads 100, saves 80 and gives the key back.', ['v1-give', 'delete(l.leases, key)', 'delete'], { sound: 'yes' });
  const lost = e.bank.chips.map((c) => `chip${c.id}`); delete state.ana; e.save('ana'); e.bank.release('ana');
  step('Ana\'s old sum lands on top. **Ben\'s 20 are gone**, and nobody notices.', ['v1-save', 'd.values[key] = value', 'value'], { key: true, sound: 'no', hurt: true, crash: lost, jolt: 1, ask: { text: 'Now Ana wakes up and saves 90. **What does the account say after that?**', options: [['70', 70], ['80, Ana is refused', 80], ['90', 90]], truth: e.bank.value } });
  return { steps: e.steps, end: { say: '<b>Two had the key, one after the other.</b> The first one never heard that the time was over.', go: 'Next: v2, a number on the key', bad: true } };
}

/* v2: a number with every key, and a door that compares */
function v2(make) {
  const e = episode(2, make, ['ana', 'ben', 'cem']), { step, state, slip, fly } = e;
  e.fresh(5); slip.ana = ['take 10', '−10']; slip.ben = ['take 20', '−20'];
  e.take('ana'); step('Now every key has a number, one higher than the last. **Ana gets number 6.**', ['v2-take', 'l.lastToken++', 'l.lastToken++'], { focus: 'counter' });
  e.read('ana', 10); step('The account has a door now. Ana reads through it, and **the door keeps the 6.**', ['v2-check', 'd.newest[key] = token', 'd.newest[key]'], { shown: { n: 6 }, focus: 'door' });
  e.bank.sleep(5100); state.ana = 'asleep'; step('Ana\'s program stands still again. The ring runs out, and **the key melts.**', null, { key: true, sound: 'off', jolt: 1 });
  e.take('ben'); step('Ben takes the next key, **number 7**, but has not read anything yet.', ['v2-take', 'l.leases[key] = lease{l.lastToken,', 'l.lastToken']);
  delete state.ana; const early = e.save('ana'); e.bank.release('ana');
  step('**90 is saved.** The door has not seen a 7 yet. That is fine, because Ben reads after this.', ['v2-check', 'if token < d.newest[key] {', '<'], { key: true, sound: 'yes', shown: { n: 6 }, ask: { text: 'Ana wakes up, before Ben has read, and saves 90 with number 6. **What happens?**', options: [['It is refused', false], ['90 is saved', true]], truth: early.ok } });
  e.read('ben', 20); e.save('ben'); e.bank.release('ben'); step('Ben reads 90 through the door, which **keeps the 7 now**, and saves 70. Nothing is lost.', ['v2-check', 'd.newest[key] = token', 'd.newest[key]'], { sound: 'yes', shown: { n: 7 } });
  slip.ana = ['take 10', '−10']; e.take('ana'); e.read('ana', 10); state.ana = 'asleep'; e.bank.sleep(5100); slip.ben = ['take 20', '−20']; e.take('ben'); e.read('ben', 20); e.save('ben'); e.bank.release('ben');
  step('Again: Ana gets 8, reads 70 and stands still. Ben gets **9**, and this time reads and saves first.', ['v2-save', 'd.values[key] = value', 'value'], { shown: { n: 9 } });
  delete state.ana; e.save('ana'); step('Ana wakes up with number 8. The door has seen 9, so **the save bounces off.**', ['v2-check', 'if token < d.newest[key] {', 'token < d.newest[key]'], { key: true, sound: 'no', shown: { n: 8, no: true }, shut: true, focus: 'door', jolt: 1 });
  e.bank.release('ana'); e.take('ana'); e.read('ana', 10); e.save('ana'); e.bank.release('ana'); step('Ana starts again: key 10, reads 50 and saves 40. **Nothing is lost.**', ['v2-save', 'd.values[key] = value', 'value'], { sound: 'yes', shown: { n: 10 } });
  e.bank.restart(); step('Now the lock server starts again. Its counter was **only in memory**, so it counts from zero.', ['v2-take', 'l.lastToken++', 'lastToken'], { key: true, sound: 'off', jolt: 1, counterLost: true, focus: 'counter' });
  slip.cem = ['take 5', '−5']; e.take('cem'); e.read('cem', 5); step('Cem gets key number 1. The door has seen 10, so **Cem is turned away**, though Cem did nothing wrong.', ['v2-check', 'return fmt.Errorf(', 'fmt.Errorf'], { sound: 'no', shown: { n: 1, no: true }, shut: true, focus: 'door' });
  return { steps: e.steps, end: { say: '<b>The door is right, and the counter is wrong.</b> Now good work is refused.', go: 'Next: v3, keep the count safe', bad: true } };
}

/* v3: the key and the counter live in Redis */
function v3(make) {
  const e = episode(3, make, ['ana', 'ben', 'cem']), { step, state, slip, fly } = e;
  e.fresh(5); slip.ana = ['take 10', '−10']; slip.ben = ['take 20', '−20'];
  e.take('ana'); step('The key and the counter now live in **Redis**, a store of their own. Ana gets number 6.', ['v3-take', "local token = redis.call('INCR', KEYS[2])", 'INCR'], { focus: 'counter' });
  e.read('ana', 10); step('Ana reads 100 through the door, and the door keeps the 6.', ['v3-check', 'd.newest[key] = token', 'd.newest[key]'], { shown: { n: 6 } });
  e.bank.restart(); step('The lock server starts again. **Redis keeps the key and the counter.**', ['v3-take', "redis.call('SET', KEYS[1], token, 'PX', ARGV[1])", 'SET'], { key: true, sound: 'off', jolt: 1 });
  const got = e.take('ben') ? 'two' : 'wait';
  step('Redis still has Ana\'s key, so **Ben waits.**', ['v3-take', "if redis.call('EXISTS', KEYS[1]) == 1 then", 'EXISTS'], { key: true, sound: 'hit', ask: { text: 'Right after that, Ben asks for the key. **What happens?**', options: [['Ben gets it too', 'two'], ['Ben waits', 'wait']], truth: got } });
  e.save('ana'); e.bank.release('ana'); fly('ana', 'hook', 'back', 'back'); step('Ana saves 90 and gives the key back. Redis deletes it, **because the number is Ana\'s.**', ['v3-release', "if redis.call('GET', KEYS[1]) == ARGV[1] then", 'ARGV[1]'], { sound: 'yes' });
  e.take('ben'); e.read('ben', 20); e.save('ben'); e.bank.release('ben'); step('Ben gets number 7, reads 90 and saves 70.', ['v3-take', "local token = redis.call('INCR', KEYS[2])", 'INCR'], { sound: 'yes', shown: { n: 7 } });
  slip.cem = ['take 5', '−5']; e.take('cem'); e.read('cem', 5); state.cem = 'asleep'; e.bank.sleep(5100); slip.ana = ['take 10', '−10']; e.take('ana'); e.read('ana', 10);
  step('Cem gets 8 and stands still. The ring runs out, and Ana gets **number 9.**', ['v3-take', "if redis.call('EXISTS', KEYS[1]) == 1 then", 'EXISTS'], { key: true, shown: { n: 9 } });
  delete state.cem; e.save('cem'); e.bank.release('cem'); step('Cem wakes up: **refused** at the door. And giving back key 8 leaves Ana\'s key alone.', ['v3-release', "if redis.call('GET', KEYS[1]) == ARGV[1] then", 'ARGV[1]'], { key: true, sound: 'no', shown: { n: 8, no: true }, shut: true, focus: 'door' });
  e.save('ana'); e.bank.release('ana'); step('Ana saves 60. Every save that was told OK **is still in the balance.**', ['v3-check', 'if token < d.newest[key] {', '<'], { sound: 'yes', shown: { n: 9 } });
  return { steps: e.steps, end: { say: '<b>Nothing is lost, even when the lock server starts again.</b> But all of it hangs on one Redis.', go: null } };
}
export const stories = [v0, v1, v2, v3];
