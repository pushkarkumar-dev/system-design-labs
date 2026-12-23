/* Turns what names.js says has happened into lights that travel, one after the other, and into the words that go with
   them. The story and the traffic use the same film. */
export const bare = (name) => (name === '.' ? 'root' : name.replace(/\.$/, ''));
export const left = (seconds) => (seconds >= 172000 ? '2 days' : seconds >= 86000 ? '1 day' : seconds >= 3600 ? `${Math.round(seconds / 3600)} h` : `${Math.ceil(seconds)} s`);
export const SAYS = { refer: (e) => `ask ${bare(e.to)}`, answer: (e) => e.value, alias: (e) => `is ${bare(e.value)}`, no: () => 'no such name' };

/* trace: from names.js. leg: milliseconds for one way. from: when the film starts */
export function film(trace, { leg = 420, from = 0 } = {}) {
  const hops = [], at = {}; let t = from, last = from;
  for (const e of trace) {
    if (e.t === 'ask') { hops.push({ from: 'res', to: e.zone, kind: 'q', wait: t, ms: leg, id: e.id }); t += leg; }
    else if (e.t === 'reply') { hops.push({ from: e.zone, to: 'res', kind: e.kind === 'no' ? 'no' : 'a', wait: t, ms: leg, text: SAYS[e.kind](e), value: e.value }); t += leg; last = t; }
    else if (e.t === 'liar') { hops.push({ from: 'liar', to: 'res', kind: 'liar', wait: Math.max(from, t - leg * .7), ms: leg, text: `number ${e.id}`, value: e.value }); t += leg * .5; }
    else if (e.t === 'thrown') { hops.at(-1).thrown = true; }
    else if (e.t === 'believed') { hops.at(-1).believed = true; last = t; }
    else if (e.t === 'lost') { const q = [...hops].reverse().find((h) => h.kind === 'q' && h.to === e.zone); q.lost = true; t += leg; last = t; }
    else if (e.t === 'write') at[e.line.key] = last;
    else if (e.t === 'hit' || e.t === 'from') at[e.line.key] = t;
  }
  return { hops, at, ms: t };
}
