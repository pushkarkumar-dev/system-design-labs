/* The shopping list of labs/crdt in the browser: four versions with the same rules as the Go code. Nothing here knows
   about pictures. labs/crdt/tests/page_test.go plays the same stories with the real lists and compares what is on them.
   how: what a mission changed in the code: { tidy } v2 deletes a tag and does not cross it out, { deaf } v3 does not take over the numbers */

/* a tag is 'ana:1': the phone, and a number that goes up */
export const split = (tag) => { const i = tag.lastIndexOf(':'); return [tag.slice(0, i), Number(tag.slice(i + 1))]; };

/* v0/list.go: a plain set */
class Plain {
  constructor(phone) { this.phone = phone; this.items = new Set(); }
  add(item) { this.items.add(item); }
  remove(item) { this.items.delete(item); }
  merge(other) { for (const item of other.items) this.items.add(item); }
  cards() { return [...this.items].map((item) => ({ id: item, item })); }
  size() { return this.items.size; }
  copy() { const l = new Plain(this.phone); l.items = new Set(this.items); return l; }
}

/* v1/list.go: two sets that only grow */
class Crossed {
  constructor(phone) { this.phone = phone; this.added = new Set(); this.removed = new Set(); }
  add(item) { this.added.add(item); }
  remove(item) { if (this.added.has(item)) this.removed.add(item); }
  merge(other) { for (const item of other.added) this.added.add(item); for (const item of other.removed) this.removed.add(item); }
  cards() { return [...this.added].map((item) => ({ id: item, item, dead: this.removed.has(item) })); }
  size() { return this.added.size + this.removed.size; }
  copy() { const l = new Crossed(this.phone); l.added = new Set(this.added); l.removed = new Set(this.removed); return l; }
}

/* v2/list.go: a tag for every add, and a remove crosses out the tags it can see */
class Tagged {
  constructor(phone, how = {}) { this.phone = phone; this.how = how; this.n = 0; this.added = new Map(); this.removed = new Set(); }
  add(item) { this.n++; this.added.set(`${this.phone}:${this.n}`, item); }
  remove(item) { for (const [tag, name] of [...this.added]) if (name === item) { if (this.how.tidy) this.added.delete(tag); else this.removed.add(tag); } }
  merge(other) { for (const [tag, item] of other.added) this.added.set(tag, item); for (const tag of other.removed) this.removed.add(tag); }
  cards() { return [...this.added].map(([tag, item]) => ({ id: tag, item, tag, dead: this.removed.has(tag) })); }
  size() { return this.added.size + this.removed.size; }
  copy() { const l = new Tagged(this.phone, this.how); l.n = this.n; l.added = new Map(this.added); l.removed = new Set(this.removed); return l; }
}

/* v3/list.go: tags are really deleted, and `seen` says for every phone which of its adds got here */
class Counted {
  constructor(phone, how = {}) { this.phone = phone; this.how = how; this.tags = new Map(); this.seen = {}; }
  add(item) { this.remove(item); const n = (this.seen[this.phone] || 0) + 1; this.seen[this.phone] = n; this.tags.set(`${this.phone}:${n}`, item); }
  remove(item) { for (const [tag, name] of [...this.tags]) if (name === item) this.tags.delete(tag); }
  saw(tag) { const [phone, n] = split(tag); return n <= (this.seen[phone] || 0); }
  merge(other) {
    for (const tag of [...this.tags.keys()]) if (other.saw(tag) && !other.tags.has(tag)) this.tags.delete(tag);
    for (const [tag, item] of other.tags) if (!this.saw(tag)) this.tags.set(tag, item);
    if (!this.how.deaf) for (const phone in other.seen) this.seen[phone] = Math.max(this.seen[phone] || 0, other.seen[phone]);
  }
  cards() { return [...this.tags].map(([tag, item]) => ({ id: tag, item, tag })); }
  size() { return this.tags.size + Object.keys(this.seen).length; }
  copy() { const l = new Counted(this.phone, this.how); l.tags = new Map(this.tags); l.seen = { ...this.seen }; return l; }
}
const LISTS = [Plain, Crossed, Tagged, Counted];

/* Some phones that all run the same version. `record`, when it is there, gets one line for everything that happens */
export function createPhones(version, names, how = {}, record = null) {
  const lists = Object.fromEntries(names.map((name) => [name, new LISTS[version](name, how)])), note = (...words) => record?.push(words.join(' ')); let letters = 0;
  const items = (name) => [...new Set(lists[name].cards().filter((c) => !c.dead).map((c) => c.item))].sort();
  return {
    version, names, lists, items,
    has: (name, item) => items(name).includes(item), size: (name) => lists[name].size(),
    add(name, item) { note('add', name, item); lists[name].add(item); },
    remove(name, item) { note('remove', name, item); lists[name].remove(item); },
    /* both ways, one after the other, as Sync in pkg/versions */
    sync(a, b) { note('sync', a, b); lists[a].merge(lists[b]); lists[b].merge(lists[a]); },
    /* a copy on its way: it gets there when the function is called */
    send(from, to) { const id = ++letters, copy = lists[from].copy(); note('send', id, from, to); return () => { note('arrive', id); lists[to].merge(copy); }; },
    /* a saved phone. Put back under a new name, its tags can't be mixed up with old ones */
    backup(name) { const saved = lists[name].copy(); note('backup', name); return (fresh = name) => { if (fresh === name) note('restore', name); lists[name] = saved.copy(); lists[name].phone = fresh; }; },
  };
}
