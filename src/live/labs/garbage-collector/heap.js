/* The three collectors of labs/garbage-collector in the browser: the same slots, the same order and the same looks as
   the Rust code. Nothing here knows about pictures. labs/garbage-collector/tests/page.rs repeats what this has done
   with the real code and checks that the same objects are left. */

export const OLD_AGE = 2, WHITE = 0, GREY = .5, BLACK = 1;

/* how: { version 0..2, remember: false leaves out `remembered.insert` in survived(), shade: false leaves out `shade` in link() }
   An object is { id, h, name, refs, marked, age, old, color }: `h` is the number of its slot, `id` is never used again.
   Every collection gives back its looks, in order: { what: 'root' | 'note' | 'mark' | 'turn' | 'sweep', o, h, found, gone } */
export function createHeap({ version, remember = true, shade = true }) {
  const heap = { version, slots: [], free: [], roots: [], stops: [], young: [], notes: new Set(), phase: 'idle', grey: [], toSweep: 0 };
  let ids = 0, looks = [];
  const at = (h) => heap.slots[h] || null, take = (list, h) => { const i = list.indexOf(h); if (i >= 0) list.splice(i, 1); }, see = (what, o, more) => looks.push({ what, o, ...more });
  const remove = (h) => { const o = at(h); heap.slots[h] = null; heap.free.push(h); return o; }, stop = () => { const l = looks; looks = []; heap.stops.push(l.filter((x) => x.what !== 'root').length); return l; };

  /* ---------- the program's side ---------- */
  heap.at = at;
  heap.alloc = (name, more = {}) => {
    const h = heap.free.length ? heap.free.pop() : heap.slots.length, o = { name, ...more, id: ids++, h, refs: [], marked: false, age: 0, old: false, color: WHITE }; heap.slots[h] = o; if (version === 1) heap.young.push(h);
    if (version === 2 && (heap.phase === 'mark' || h < heap.toSweep)) o.color = BLACK; return o;
  };
  heap.link = (from, to) => { from.refs.push(to.h); if (version === 1 && from.old && !to.old) heap.notes.add(from.h); if (version === 2 && shade && heap.phase === 'mark' && from.color === BLACK) found(to.h); };
  heap.unlink = (from, to) => take(from.refs, to.h);
  /* v1: an object that has been there for a long time already */
  heap.settle = (o) => { o.old = true; o.age = OLD_AGE; take(heap.young, o.h); };
  heap.root = (o) => { heap.roots.push(o.h); if (version === 2 && heap.phase === 'mark') found(o.h); };
  heap.drop = (o) => take(heap.roots, o.h);
  heap.all = () => heap.slots.filter(Boolean);
  heap.count = () => heap.slots.length - heap.free.length;
  /* everything the program can still reach: the plain search that every collector has to agree with */
  heap.held = () => { const seen = new Set(), todo = [...heap.roots]; while (todo.length) { const o = at(todo.pop()); if (!o || seen.has(o)) continue; seen.add(o); todo.push(...o.refs); } return seen; };

  /* ---------- v0 and v1: a stop from start to end ---------- */
  function mark(todo, youngOnly) { while (todo.length) { const o = at(todo.pop()); if (!o || o.marked || (youngOnly && o.old)) continue; o.marked = true; todo.push(...o.refs); see('mark', o); } }
  heap.collect = () => { mark([...heap.roots], false); for (let h = 0; h < heap.slots.length; h++) { const o = at(h); if (!o) see('sweep', null, { h }); else if (o.marked) { o.marked = false; see('sweep', o, { h }); } else { remove(h); see('sweep', o, { h, gone: true }); } } return stop(); };
  heap.small = () => {
    const todo = [...heap.roots]; for (const h of [...heap.notes].sort((a, b) => a - b)) { todo.push(...at(h).refs); see('note', at(h)); } mark(todo, true);
    const list = heap.young; heap.young = []; for (const h of list) { const o = at(h); if (o.marked) { survived(o); see('sweep', o, { h }); } else { remove(h); see('sweep', o, { h, gone: true }); } }
    for (const h of heap.notes) if (!at(h).refs.some((to) => at(to) && !at(to).old)) heap.notes.delete(h); return stop();
  };
  function survived(o) { o.marked = false; o.age++; if (o.age < OLD_AGE) heap.young.push(o.h); else { o.old = true; if (remember) heap.notes.add(o.h); } }
  heap.full = () => { mark([...heap.roots], false); for (let h = 0; h < heap.slots.length; h++) { const o = at(h); if (!o) see('sweep', null, { h }); else if (o.marked) { o.marked = false; o.old = true; see('sweep', o, { h }); } else { remove(h); see('sweep', o, { h, gone: true }); } } heap.young = []; heap.notes.clear(); return stop(); };

  /* ---------- v2: at most n looks, then the program goes on ---------- */
  const found = (h) => { const o = at(h); if (o && o.color === WHITE) { o.color = GREY; heap.grey.push(h); return o; } return null; };
  heap.step = (n) => {
    if (heap.phase === 'idle') { heap.phase = 'mark'; for (const h of [...heap.roots]) { const o = found(h); if (o) see('root', o); } }
    for (let i = 0; i < n && heap.phase !== 'idle'; i++) if (heap.phase === 'mark') markNext(); else sweepNext(); return stop();
  };
  function markNext() { if (!heap.grey.length) { heap.phase = 'sweep'; heap.toSweep = heap.slots.length; see('turn', null); return; } const o = at(heap.grey.pop()); if (!o) return see('turn', null); const more = []; for (const to of [...o.refs]) { const f = found(to); if (f) more.push(f); } o.color = BLACK; see('mark', o, { found: more }); }
  function sweepNext() { if (!heap.toSweep) { heap.phase = 'idle'; see('turn', null); return; } const h = --heap.toSweep, o = at(h); if (!o) see('sweep', null, { h }); else if (o.color === WHITE) { remove(h); see('sweep', o, { h, gone: true }); } else { o.color = WHITE; see('sweep', o, { h }); } }
  return heap;
}
