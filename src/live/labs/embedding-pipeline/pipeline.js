/* The pipeline of the lab in small, with the rules of its Python files: v0_single.py (one text, one run), v1_batched.py
   (a tray and a memory) and v2_versioned.py (a map for each model, and a switch). No model runs here: how close a question
   is to a sentence comes from run.json, which a real run of two models wrote (labs/embedding-pipeline/scripts/page_run.py).
   Times are settings, in milliseconds of the machine. */
import RUN from './run.json' with { type: 'json' };

export { RUN };
export const DOCS = RUN.texts.map(([text, short, topic], i) => ({ i, text, short, topic }));
export const BASE = DOCS.length - RUN.late, TOPICS = ['pets', 'travel', 'cooking', 'computers', 'money'];
const SHORT = ['my dog?', 'train?', 'bread?', 'crash?', 'save?', 'kitten?', 'plane?', 'page?', 'passport?', 'breakfast?', 'sale?', 'taxes?', 'restart?', 'river?', 'fish?', 'car?', 'pancakes?', 'printer?', 'pay day?', 'horse?'];
export const QUESTIONS = RUN.questions.map(([text, want], q) => ({ q, text, want, short: SHORT[q] }));
/* a run of the model: what it costs to start, and what each text adds. From the lab's measured rows: 8.3 ms for one short
   text and 46 ms for 32 of them, on a CPU */
export const START = 7.1, EACH = 1.2, WAIT = 5, TRAY = 8, LIMIT = 100;
export const cost = (n) => START + EACH * n;

/* how close a question, turned into numbers by model `by`, is to a sentence whose numbers model `kept` made */
export const score = (by, q, i, kept) => (by === kept ? RUN.scores[by ? 'new' : 'old'][q][i] : RUN.scores.across[q][i]);
/* the closest sentences among [sentence, model that made its numbers] pairs. Nothing here asks who made them */
export const nearest = (by, q, entries, k = 3) => [...entries].map(([i, kept]) => ({ i, score: score(by, q, i, kept) })).sort((a, b) => b.score - a.score).slice(0, k);

/* v1: the numbers of the texts used last. `bare` forgets the name of the model in the key: the lab does not do that */
export function createMemory(size = 10000) {
  const kept = new Map(), key = (model, text) => `${model}|${text}`;
  return {
    get(model, text) { const k = key(model, text); if (!kept.has(k)) return false; kept.delete(k); kept.set(k, true); return true; },
    put(model, text) { const k = key(model, text); kept.delete(k); kept.set(k, true); if (kept.size > size) kept.delete(kept.keys().next().value); },
    get size() { return kept.size; },
  };
}

/* v0 (tray 1, no waiting) and v1: one worker. It takes the first text that waits, then waits until the tray is full or
   `wait` ms are over, then runs the model once. job: { model, text, at, ... }. Times are exact, however big the step */
export function createBatcher({ tray = TRAY, wait = WAIT, memory = null, model = 0 } = {}) {
  const b = { tray, wait, queue: [], running: null, opened: null, free: 0, runs: 0, done: 0 };
  /* a text that the memory knows needs no run: it is answered at once */
  b.push = (job) => { if (memory?.get(model, job.text)) return true; b.queue.push(job); return false; };
  /* what happened until `now`: a list of ['run', run] when the model starts and ['done', run] when it is over */
  b.step = (now) => {
    const out = [];
    for (;;) {
      if (b.running) {
        if (b.running.end > now) return out;
        const r = b.running; b.running = null; b.free = r.end; for (const j of r.jobs) memory?.put(model, j.text); b.done += r.jobs.length; out.push(['done', r]); continue;
      }
      if (!b.queue.length || b.queue[0].at > now) return out;
      b.opened ??= Math.max(b.free, b.queue[0].at);
      const full = b.queue.length >= b.tray && b.queue[b.tray - 1].at <= b.opened + b.wait, leave = full ? Math.max(b.opened, b.queue[b.tray - 1].at) : b.opened + b.wait;
      if (leave > now) return out;
      const jobs = b.queue.filter((j) => j.at <= leave).slice(0, b.tray); b.queue.splice(0, jobs.length);
      b.running = { jobs, start: leave, end: leave + cost(jobs.length), n: ++b.runs }; b.opened = null; out.push(['run', b.running]);
    }
  };
  /* the texts on the tray now, and how far the 5 ms are */
  b.loading = (now) => (b.running || b.opened === null ? null : { jobs: b.queue.filter((j) => j.at <= now).slice(0, b.tray), clock: b.wait ? Math.min(1, (now - b.opened) / b.wait) : 1 });
  return b;
}

/* v2: a map carries the name of the model that made its numbers */
export class WrongModel extends Error {}
export class NotReady extends Error {}
export function createIndex(model) {
  const kept = new Map(); // sentence -> the model that made its numbers
  return {
    model, kept,
    put(i, by) { kept.set(i, by); },
    search(by, q, k = 3) { if (by !== this.model) throw new WrongModel(`map of model ${this.model}, asked by ${by}`); return nearest(by, q, kept, k); },
  };
}

/* v2: the live map answers, the next one is filled beside it. `how.thrifty` computes a new sentence once, with the model
   that answers now, and puts those numbers into both maps. `how.loose` turns the switch when one in ten is missing */
export function createStore(how = {}) {
  const texts = []; let live = createIndex(0), next = null;
  const s = {
    texts,
    get live() { return live; }, get next() { return next; },
    add(i) { if (!texts.includes(i)) texts.push(i); for (const index of [live, next]) if (index) index.put(i, how.thrifty ? live.model : index.model); },
    upgrade(model = 1) { if (model === live.model) throw new NotReady(`model ${model} answers already`); next = createIndex(model); },
    missing() { return next ? texts.filter((i) => !next.kept.has(i)) : []; },
    fill(atMost = TRAY) { const docs = s.missing().slice(0, atMost); for (const i of docs) next.put(i, next.model); return s.missing().length; },
    switch() {
      if (!next) throw new NotReady('no new map is being filled');
      const left = s.missing().length, allowed = how.loose ? Math.floor(texts.length / 10) : 0;
      if (left > allowed) throw new NotReady(`${left} texts are still missing`);
      live = next; next = null;
    },
    /* the question in the numbers of the model that answers */
    ask(q, k = 3) { return live.search(live.model, q, k); },
  };
  return s;
}
