/* The queue of labs/message-queue in the browser, with the same rules as the Go code: who gets which job, when a hidden
   one is back, when a job is a dead letter, which "done" is too late. Nothing here knows about pictures.
   labs/message-queue/pkg/queue/page_test.go asks the real queue the same questions. */

/* version 0 to 3. now(): whole milliseconds. hide: seconds that a job stays hidden. tries: how often it is handed out before it is a dead letter.
   how: what a mission changed. once: the clock starts only when a job is handed out for the first time. hiddenFirst: v3 looks
   at the clock before it looks at the group */
export function createQueue({ version, hide = 30, tries = 3, remember = 300, how = {} }, now) {
  const q = { list: [], dead: [], keys: [], ids: 0, receipts: 0, hide }, hidden = (m) => m.until > now(), at = (receipt) => q.list.findIndex((m) => receipt && m.receipt === receipt);
  /* more: what the page wants to know about a job. The answer is the new job, or null when its key was here before */
  q.send = (body, { group = '', key = '', delay = 0, ...more } = {}) => {
    if (version === 3) { while (q.keys.length && q.keys[0].at <= now() - remember * 1000) q.keys.shift(); if (key && q.keys.some((x) => x.key === key)) return null; if (key) q.keys.push({ key, at: now() }); }
    const m = { id: q.ids++, body, group: version === 3 ? group : '', receives: 0, receipt: '', until: now() + (version > 1 ? delay * 1000 : 0), ...more }; q.list.push(m); return m;
  };
  const hand = (m) => { m.receives++; m.receipt = `r${q.receipts++}`; if (!how.once || m.receives === 1) m.until = now() + q.hide * 1000; return { ...m }; };
  /* a job that is back after its last try goes to the dead letters */
  const moveDead = () => { q.list = q.list.filter((m) => { if (m.receives < tries || hidden(m)) return true; q.dead.push({ ...m, receipt: '' }); return false; }); };
  q.take = (max = 1) => {
    if (version === 0) return q.list.splice(0, max); if (version > 1) moveDead(); const busy = new Set(), taken = [];
    for (const m of q.list) {
      if (taken.length === max) break; if (how.hiddenFirst && hidden(m)) continue; if (version === 3 && m.group) { if (busy.has(m.group)) continue; busy.add(m.group); } if (hidden(m)) continue; taken.push(hand(m));
    }
    return taken;
  };
  /* false: too late, somebody else has a newer receipt */
  q.done = (receipt) => { if (!version) return true; const i = at(receipt); if (i < 0) return false; q.list.splice(i, 1); return true; };
  q.more = (receipt, seconds) => { const i = at(receipt); if (i < 0) return false; q.list[i].until = now() + seconds * 1000; return true; };
  q.hidden = hidden; q.rest = (m) => Math.max(0, (m.until - now()) / 1000); q.left = (m) => Math.min(1, q.rest(m) / q.hide); q.waiting = () => q.list.filter((m) => !hidden(m)).length;
  return q;
}
