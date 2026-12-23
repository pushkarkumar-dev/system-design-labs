/* The first chapter of a lab's text: it explains the idea to somebody who has never heard of it. Used by labs_check.mjs.
   Asked for: the question as its name, the answer in a few sentences, the same five headings in every lab, a list of words,
   pictures from the lab's own machine that exist and fit, short sentences, and no abbreviation that nobody explains. */
const HEADS = ['Why you need it', 'How it works', 'What each version solves', 'Words you need', 'Where you meet it'];
const KNOWN = /^(OK|OKs|ID|IDs|CPU|CPUs|GPU|GPUs|PC|URL|URLs|HTTP|HTTPS|SQL|JSON|HTML|CSV|PDF|USB|MB|GB|KB|TB|AI|IT|US|UK|EU|TV|A|B|I|II|FAQ|AB|HELLO)$/;
/* the picture in the text: beside it on a big screen, under it on a laptop */
const ROOMS = [[712, 399], [800, 400]];
const count = (s) => s.split(/\s+/).filter((w) => /\w/.test(w)).length;
const plain = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*`]/g, '');

export function idea(fail, lab, body, { painter, picture }) {
  const at = 'text, first chapter', [start, ...chapters] = body.split(/^## /m), first = chapters[0] ?? '', name = first.split('\n')[0].trim();
  if (!/^What (is|are|does) .{3,40}\?$/.test(name)) return fail(at, `it is called "${name}", wanted a question like "What is a write-ahead log?"`); if (start.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').trim()) fail(at, 'something stands before it');
  const parts = first.split(/^### /m), lead = plain(parts[0].split('\n').slice(1).join('\n')).trim(), heads = parts.slice(1).map((p) => p.split('\n')[0].trim()), n = count(lead);
  if (n < 28 || n > 80) fail(at, `the answer before the first small heading has ${n} words, wanted 28 to 80`); if (/^\s*([-|]|<)/m.test(parts[0].split('\n').slice(1).join('\n'))) fail(at, 'the answer before the first small heading is plain sentences only, because it also stands beside the machine');
  const order = HEADS.map((h) => heads.indexOf(h)); HEADS.forEach((h, i) => { if (order[i] < 0) fail(at, `the part "${h}" is missing`); }); if (order.every((i) => i >= 0) && order.some((x, i) => i && x < order[i - 1])) fail(at, `the parts stand in another order: ${heads.join(', ')}`); if (heads.length > HEADS.length + 2) fail(at, `${heads.length} parts, wanted at most ${HEADS.length + 2}`);

  const list = first.match(/<Words>([\s\S]*?)<\/Words>/)?.[1], entries = [...(list ?? '').matchAll(/^- (.*)$/gm)].map((m) => m[1]); if (!list) fail(at, 'there is no <Words>'); else { if (entries.length < 5 || entries.length > 14) fail(at, `${entries.length} words are explained, wanted 5 to 14`); for (const e of entries) { if (!/^\*\*[^*]+\*\*: \S/.test(e)) fail(at, `write a word like this: "- **Record**: one line in the log." and not "${e.slice(0, 50)}"`); if (count(e) > 34) fail(at, `the explanation of ${e.match(/\*\*(.+?)\*\*/)?.[1]} has ${count(e)} words, wanted at most 34`); } }
  if (!/<Tldr>[\s\S]*<\/Tldr>\s*$/.test(first)) fail(at, '<Tldr> does not stand at its end');

  /* the prose: what is left without tables, tags and code */
  const prose = first.split('\n').slice(1).filter((l) => !/^\s*(\||<|#|```)/.test(l)).join('\n').replace(/<Tldr>[\s\S]*?<\/Tldr>/, ''), total = count(plain(first.replace(/<Tldr>[\s\S]*?<\/Tldr>/, ''))), sentences = plain(prose).split(/(?<=[.?!:])\s+|\n+/).map(count).filter((x) => x > 1), long = plain(prose).split(/(?<=[.?!])\s+|\n\n+/).filter((s) => count(s) > 30);
  if (total < 450 || total > 1200) fail(at, `${total} words, wanted 450 to 1,200`); const mean = sentences.reduce((a, b) => a + b, 0) / Math.max(1, sentences.length); if (mean > 14) fail(at, `a sentence has ${mean.toFixed(1)} words on average, wanted at most 14`); for (const s of long) fail(at, `a sentence of ${count(s)} words: "${s.trim().slice(0, 70)}"`);
  for (const l of first.split('\n')) if (/^\|/.test(l) && l.split('|').length - 2 > 3) { fail(at, `a table with ${l.split('|').length - 2} columns, wanted at most 3: on a phone the rest is out of sight`); break; }
  const said = lab.stories.flatMap((s) => s().steps.map((x) => x.say)).join(' '), explained = entries.join(' '); for (const w of new Set((plain(prose) + ' ' + said).match(/\b[A-Z][A-Za-z]*[A-Z]+[a-z]{0,1}\b/g) ?? [])) if (!KNOWN.test(w) && !/[a-z]{2}/.test(w) && !new RegExp(`\\b${w.replace(/s$/, '')}s?\\b`).test(explained)) fail(at, `nobody explains ${w}: put it into <Words>`);

  /* the pictures: these steps exist, and they fit */
  const looks = [...first.matchAll(/^<Look v=\{(\d)\} from="([^"]+)"(?: to="([^"]+)")? \/>$/gm)], tags = (first.match(/<Look/g) ?? []).length; if (looks.length !== tags) fail(at, 'write a picture on a line of its own, like this: <Look v={1} from="Cem pays 12" to="The torn piece" />'); if (looks.length < 2 || looks.length > 6) fail(at, `${looks.length} pictures, wanted 2 to 6`); if (looks.length > 1 && new Set(looks.map((l) => l[1])).size < 2) fail(at, 'all pictures show the same version');
  const painters = ROOMS.map((r) => painter(lab, r));
  for (const [tag, v, from, to = from] of looks) {
    const steps = lab.stories[v]?.().steps; if (!steps) { fail(at, `there is no v${v}`); continue; } const find = (w) => { const l = steps.flatMap((s, i) => (s.say.replace(/\*\*/g, '').startsWith(w) ? [i] : [])); if (l.length !== 1) fail(at, `${l.length} steps of v${v} begin with "${w}"`); return l.length === 1 ? l[0] : -1; }, a = find(from), b = find(to); if (a < 0 || b < 0) continue;
    if (b < a) fail(at, `the picture of v${v} ends before it begins`); if (b - a > 7) fail(at, `the picture from "${from}" has ${b - a + 1} steps, wanted at most 8`); for (let i = a; i <= b; i++) painters.forEach((p, k) => picture(fail, `picture in the text, v${v} step ${i + 1} at ${ROOMS[k].join('x')}`, p.look(steps[i].view), ROOMS[k]));
    const before = first.slice(0, first.indexOf(tag)).trimEnd().split('\n').at(-1); if (/:$/.test(before)) fail(at, `"${before.slice(-60)}": no colon before a picture, on a big screen it stands beside the text`);
  }
}
