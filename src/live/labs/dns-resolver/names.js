/* The resolver of the lab in small, with the same rules as labs/dns-resolver/pkg: the tiny world of pkg/world, the three
   ways to find an address (v0.go, v1.go, v2.go), what a reply means (reply.go) and the check of the number. No pictures.
   Every question writes down what happened, so that the page can play it. Time is in seconds and is passed in.
   how: what a mission changed in the code: anyNumber (the number of a reply is not checked), fullTime (a line goes out
   with the time it came with). */
export const within = (name, zone) => zone === '.' || name === zone || name.endsWith('.' + zone);
export const OLD = '192.0.2.80', NEW = '192.0.2.99', FALSE = '203.0.113.66';
const NS = 172800, KEEP = 86400, NO = 60;

export function createWorld() {
  const z = (name, server, records) => ({ name, server, records: records.map(([n, ttl, type, value]) => ({ name: n, ttl, type, value })) });
  const zones = [
    z('.', '198.51.100.1', [['com.', NS, 'NS', 'ns.com.'], ['ns.com.', NS, 'A', '198.51.100.2'], ['test.', NS, 'NS', 'ns.test.'], ['ns.test.', NS, 'A', '198.51.100.3'], ['org.', NS, 'NS', 'ns.org.'], ['ns.org.', NS, 'A', '198.51.100.4']]),
    z('com.', '198.51.100.2', [['example.com.', NS, 'NS', 'ns1.example.com.'], ['ns1.example.com.', NS, 'A', '192.0.2.53']]),
    z('org.', '198.51.100.4', []),
    z('example.com.', '192.0.2.53', [['example.com.', 300, 'A', OLD], ['www.example.com.', 300, 'A', OLD], ['mail.example.com.', 300, 'A', '192.0.2.25'], ['mail.example.com.', 300, 'A', '192.0.2.26'], ['ns1.example.com.', NS, 'A', '192.0.2.53']]),
    z('test.', '198.51.100.3', [['shop.test.', NS, 'NS', 'ns1.example.com.'], ['bank.test.', NS, 'NS', 'ns.bank.test.'], ['ns.bank.test.', NS, 'A', '203.0.113.53']]),
    z('shop.test.', '192.0.2.53', [['www.shop.test.', 300, 'CNAME', 'www.example.com.'], ['a.shop.test.', 300, 'CNAME', 'b.shop.test.'], ['b.shop.test.', 300, 'CNAME', 'a.shop.test.']]),
    z('bank.test.', '203.0.113.53', [['www.bank.test.', 60, 'A', '203.0.113.80']]),
  ];
  const world = {
    down: new Set(), asked: 0,
    zone: (name) => zones.find((x) => x.name === name),
    move(name, address) { for (const x of zones) for (const r of x.records) if (r.name === name && r.type === 'A') r.value = address; },
    address: (name) => zones.flatMap((x) => x.records).find((r) => r.name === name && r.type === 'A')?.value,
    /* what the name server at this address says about a name; null: nobody answers */
    reply(server, name) {
      world.asked++;
      const mine = zones.filter((x) => x.server === server && within(name, x.name)).sort((a, b) => b.name.length - a.name.length)[0];
      if (!mine || world.down.has(mine.name)) return null;
      let exists = false; const answer = [], authority = [], extra = [];
      for (const r of mine.records) {
        if (r.type === 'NS' && r.name !== mine.name && within(name, r.name)) { authority.push(r); extra.push(...mine.records.filter((a) => a.type === 'A' && a.name === r.value)); }
        else if (r.name === name && (r.type === 'A' || r.type === 'CNAME')) answer.push(r);
        else if (within(r.name, name)) exists = true;
      }
      if (authority.length) return { zone: mine.name, referral: authority, extra };
      return { zone: mine.name, answer: answer.map((r) => ({ ...r })), no: answer.length ? null : exists ? 'empty' : 'nx' };
    },
  };
  return world;
}

export function createResolver(version, world, { how = {}, random = Math.random } = {}) {
  const notes = new Map(), ways = new Map(), root = { name: '.', servers: ['198.51.100.1'], until: Infinity };
  let now = 0, trip = null;
  const ahead = (until) => now < until, say = (e) => trip.trace.push(e), number = () => Math.floor(random() * 65536);
  const line = (key, more) => ({ key, ...more });
  const answerLine = (name, found) => line(`a|${name}`, { name, kind: found.code === 'nx' ? 'no' : found.records[0]?.type === 'CNAME' ? 'alias' : 'a', says: found.code === 'nx' ? 'no such name' : found.records[0]?.value, until: found.until, ttl: found.ttl });
  const wayLine = (z) => line(`w|${z.name}`, { name: z.name, kind: 'way', says: z.servers[0], until: z.until, ttl: z.ttl });

  const look = (name) => { const n = notes.get(name); return n && ahead(n.until) ? n : null; };
  const write = (name, found) => { notes.delete(name); notes.set(name, found); say({ t: 'write', line: answerLine(name, found) }); };
  const good = (records, most) => { const ttl = Math.min(most, ...records.map((r) => r.ttl)); return { ttl, until: now + ttl }; };

  function askZone(z, name) {
    if (trip.left === 0) return { error: true };
    trip.left--; const id = number(); trip.sent++; say({ t: 'ask', zone: z.name, name, id });
    const reply = world.reply(z.servers[0], name);
    if (trip.lie) {
      const guess = (id + 1 + Math.floor(random() * 65535)) % 65536; trip.lie = false; say({ t: 'liar', zone: z.name, name, id: guess, real: id, value: FALSE });
      if (how.anyNumber) { say({ t: 'believed', zone: z.name, name }); return { found: { code: 'ok', records: [{ name, type: 'A', ttl: KEEP, value: FALSE }], ...good([], KEEP) } }; }
      say({ t: 'thrown', zone: z.name, name });
    }
    if (!reply) { say({ t: 'lost', zone: z.name, name }); return { error: true, silent: true }; }
    if (reply.referral) {
      const to = reply.referral[0].name, glue = reply.extra.filter((r) => r.name === reply.referral[0].value);
      say({ t: 'reply', zone: z.name, name, kind: 'refer', to });
      const next = { name: to, servers: glue.map((r) => r.value), ...good([...reply.referral, ...glue], KEEP) };
      if (!next.servers.length) {
        const a = resolve(reply.referral[0].value);
        if (a.code !== 'ok' || !a.records.length) return { error: true };
        next.servers = a.records.filter((r) => r.type === 'A').map((r) => r.value); next.ttl = Math.min(next.ttl, ...a.records.map((r) => r.ttl)); next.until = now + next.ttl;
      }
      return { next };
    }
    if (reply.answer.length) {
      const found = { code: 'ok', records: reply.answer, ...good(reply.answer, KEEP) };
      say({ t: 'reply', zone: z.name, name, kind: reply.answer[0].type === 'CNAME' ? 'alias' : 'answer', value: reply.answer[0].value });
      return { found };
    }
    say({ t: 'reply', zone: z.name, name, kind: 'no' });
    return { found: { code: reply.no === 'nx' ? 'nx' : 'ok', records: [], ttl: NO, until: now + NO } };
  }
  /* v0: from the root to the answer */
  function walk(name) {
    let zone = root;
    for (;;) { const r = askZone(zone, name); if (r.error) return null; if (r.found) return r.found; zone = r.next; }
  }
  /* v1: look first; only answers are written down */
  function walkOnce(name) {
    const known = look(name); if (known) { say({ t: 'hit', line: answerLine(name, known) }); return known; }
    const found = walk(name); if (found && found.records.length) write(name, found);
    return found;
  }
  const nearest = (name) => { for (let rest = name, dot; rest; rest = dot < 0 ? '' : rest.slice(dot + 1)) { const z = ways.get(rest); if (z && ahead(z.until)) return z; dot = rest.indexOf('.'); } return root; };
  /* v2: the way and a "no" too */
  function walkTheRest(name) {
    const known = look(name); if (known) { say({ t: 'hit', line: answerLine(name, known) }); return known; }
    let zone = nearest(name); if (zone !== root) say({ t: 'from', line: wayLine(zone) });
    for (;;) {
      const r = askZone(zone, name);
      if (r.error && r.silent && zone !== root) { ways.delete(zone.name); say({ t: 'cross', key: `w|${zone.name}` }); zone = nearest(name); continue; }
      if (r.error) return null;
      if (r.found) { write(name, r.found); return r.found; }
      ways.set(r.next.name, r.next); say({ t: 'write', line: wayLine(r.next) }); zone = r.next;
    }
  }
  function resolve(first) {
    const records = []; let name = first, code = 'ok';
    for (let i = 0; i < 10; i++) {
      const found = (version === 0 ? walk : version === 1 ? walkOnce : walkTheRest)(name);
      if (!found) return { code: 'fail', records: [] };
      code = found.code;
      /* the time that is left, and not the time at the beginning */
      records.push(...found.records.map((r) => ({ ...r, ttl: how.fullTime ? r.ttl : Math.max(0, Math.floor(found.until - now)) })));
      if (!found.records.length || found.records[0].type !== 'CNAME') return { code, records };
      name = found.records[0].value;
    }
    return { code: 'fail', records: [] };
  }

  return {
    version,
    /* one question of a client at the time t */
    ask(name, t, { lie = false } = {}) {
      now = t; trip = { trace: [], left: 40, sent: 0, lie };
      const a = resolve(name), ips = a.records.filter((r) => r.type === 'A');
      return { name, code: a.code, address: ips[0]?.value ?? null, seconds: ips.length ? Math.min(...a.records.map((r) => r.ttl)) : 0, sent: trip.sent, trace: trip.trace };
    },
    /* what is written down and still good: the signposts first, then the answers, oldest first */
    lines(t) {
      const all = [...[...ways.values()].map(wayLine), ...[...notes].map(([n, f]) => answerLine(n, f))];
      return all.filter((l) => t < l.until);
    },
    forget() { notes.clear(); ways.clear(); },
  };
}
