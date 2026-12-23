/* Copied from pushkar1005.github.io, system-design/src/lib/chapters.ts.
   Turns the rendered HTML of a lab's text into chapters, at build time.
   Every h2 starts a chapter. Inside a chapter the blocks stay in the order of the article; they are only
   grouped into units, so that a big monitor can show text beside the code, table or diagram it is about.
   On smaller screens, in print and without JavaScript the units are plain blocks under each other. */

export interface Chapter { id: string; name: string; heading: string; body: string; parts: { id: string; name: string }[] }
/* not in the original: what the panel beside the machine shows of the first chapter, and how long the texts take to read */
export interface Article { chapters: Chapter[]; bookmark: string; scripts: string; idea: string; minutes: { first: number; all: number } }

type Kind = 'text' | 'media' | 'wide' | 'note' | 'ask';
interface Block { kind: Kind; tag: string; cls: string; html: string; h: number }

const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;
const LANG: Record<string, string> = { rust: 'Rust', go: 'Go', c: 'C', toml: 'TOML', console: 'Terminal', java: 'Java', sql: 'SQL', json: 'JSON', http: 'HTTP', python: 'Python', yaml: 'YAML', lua: 'Lua', bash: 'Terminal', xml: 'XML', nginx: 'Nginx' };
/** More lines than this and the block shows only its start, with a button for the rest */
const LONG_CODE = 24;

const plain = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

/** OperationTransformService.java: a long name in a heading may break before its capitals and its dot */
const soft = (html: string) => html.replace(/<[^>]+>|[A-Za-z][\w.]{15,}/g, (t) => (t[0] === '<' ? t : t.replace(/([a-z\d])(?=[A-Z.])/g, '$1<wbr>')));

/** The outermost elements of a piece of HTML */
function outer(html: string): { tag: string; cls: string; html: string }[] {
  const out: { tag: string; cls: string; html: string }[] = [];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
  let depth = 0, start = 0, tag = '', cls = '';
  for (let m; (m = re.exec(html)); ) {
    if (!m[2]) continue;
    const name = m[2].toLowerCase(), single = VOID.test(name) || m[3].endsWith('/');
    if (m[1]) { depth--; } else {
      if (depth === 0) { start = m.index; tag = name; cls = m[3].match(/\bclass="([^"]*)"/)?.[1] ?? ''; }
      if (!single) depth++;
    }
    if (depth === 0) out.push({ tag, cls, html: html.slice(start, re.lastIndex) });
  }
  return out;
}

/** Roughly how many lines of text a block is as high as, in half the width of a big monitor */
function height(tag: string, cls: string, html: string): number {
  const lines = (s: string, w = 84) => Math.max(1, Math.ceil(plain(s).length / w));
  if (tag === 'h3' || tag === 'h4') return 2.4;
  if (cls.includes('code-box')) return Math.min(+(html.match(/data-lines="(\d+)"/)?.[1] ?? 1), LONG_CODE) * 0.75 + 3;
  if (cls.includes('mermaid-figure') || tag === 'figure') return 15;
  if (tag === 'ul' || tag === 'ol') return (html.match(/<li[\s\S]*?<\/li>/g) ?? []).reduce((n, li) => n + lines(li, 80) + 0.35, 0.6);
  if (html.includes('<table')) {
    const cols = Math.max(1, count(html, /<th\b/g));
    return (html.match(/<tr[\s\S]*?<\/tr>/g) ?? []).reduce((n, tr) => n + 0.7 + Math.max(1, ...(tr.match(/<td[\s\S]*?<\/td>/g) ?? ['']).map((td) => lines(td, 76 / cols))), 0);
  }
  return lines(html) + 0.75;
}

function kind(tag: string, cls: string, html: string): Kind {
  if (/\b(practice|curveball)\b/.test(cls)) return 'ask';
  if (/\bpitfall\b/.test(cls)) return 'note';
  if (/\b(capacity|tradeoff-table)\b/.test(cls)) return 'wide';
  if (/\bcode-box\b/.test(cls)) return +(html.match(/data-lines="(\d+)"/)?.[1] ?? 0) < 5 ? 'text' : 'media';   // a line or two stays in the text
  if (/\b(tldr|mermaid-figure|diagram|look)\b/.test(cls)) return 'media';
  if (/\bwords\b/.test(cls)) return 'wide';
  if (/\btable-box\b/.test(cls)) return count(html, /<th\b/g) > 3 ? 'wide' : 'media';
  return 'text';
}

/** A block that announces the next one: "Write path:", a small heading. They stay together. */
const announces = (b?: Block) => !!b && (/^h\d$/.test(b.tag) || b.html.startsWith('<p class="mini"') || (b.tag === 'p' && /:$/.test(plain(b.html))));

const sum = (b: Block[]) => b.reduce((n, x) => n + x.h, 0);
const join = (b: Block[]) => b.map((x) => x.html).join('\n');

const textCell = (b: Block[]) => (b.length ? `<div class="u-t">${join(b)}</div>` : '');

type Unit = { type: 'text' | 'spread' | 'stack' | 'note' | 'wide' | 'ask'; h: number; html: string };

/** Groups the blocks of one h3 section (or of the start of a chapter) */
function units(blocks: Block[]): Unit[] {
  const out: Unit[] = [];
  let text: Block[] = [];
  const flush = () => {
    while (text.length) {
      // a very long text is cut into pieces of about one screen, so its two columns never need scrolling back up
      const part = [text.shift()!];
      while (text.length && (sum(part) + text[0].h < 44 || sum(text) < 14 || announces(part.at(-1)))) part.push(text.shift()!);
      out.push({ type: 'text', h: sum(part), html: join(part) });
    }
  };
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.kind === 'text') { text.push(b); continue; }
    if (b.kind !== 'media') { flush(); out.push({ type: b.kind as Unit['type'], h: b.h, html: b.html }); continue; }
    // the text right before it that fits beside it, then the text after it as long as there is room
    const lead: Block[] = [], tail: Block[] = [];
    while (text.length && (!lead.length || sum(text) + sum(lead) < b.h + 9 || sum(lead) + text.at(-1)!.h <= b.h)) lead.unshift(text.pop()!);
    if (text.every(announces)) lead.unshift(...text.splice(0)); else while (announces(text.at(-1))) lead.unshift(text.pop()!);
    flush();
    let end = i + 1;
    while (blocks[end]?.kind === 'text') end++;
    const after = blocks.slice(i + 1, end), room = b.h * 1.1 - sum(lead);
    // the last lines before the next picture or code introduce that one
    if (blocks[end]?.kind === 'media') { do after.pop(); while (announces(after.at(-1))); }
    if (sum(after) > room + 9) { while (after.length && (sum(after) > room || announces(after.at(-1)))) after.pop(); }
    tail.push(...after);
    i += after.length;
    const beside = sum(lead) + sum(tail);
    if (beside >= b.h * 0.3 && beside >= 3.5) out.push({ type: 'spread', h: Math.max(beside, b.h), html: `${textCell(lead)}<div class="u-m">${b.html}</div>${textCell(tail)}` });
    else out.push({ type: 'stack', h: beside + b.h, html: join([...lead, b, ...tail]) });
  }
  flush();
  return out;
}

/** Short units stand side by side; a long text on its own runs over two columns */
function arrange(blocks: Block[]): string {
  const sections: Block[][] = [[]];
  for (const b of blocks) { if (b.tag === 'h3') sections.push([]); sections.at(-1)!.push(b); }
  // two units may share a row when they follow each other in one section, or when each is a whole section
  const all = sections.map(units).flatMap((s, n) => s.map((u) => ({ ...u, section: n, whole: s.length === 1 }))), html: string[] = [];
  const half = (u?: Unit) => !!u && ['text', 'stack', 'note'].includes(u.type) && u.h < 42;
  for (let i = 0; i < all.length; i++) {
    const u = all[i], n = all[i + 1];
    if (half(u) && half(n) && (u.section === n.section || (u.whole && n.whole)) && Math.min(u.h, n.h) > Math.max(u.h, n.h) * 0.3) { html.push(`<div class="u u-half">${u.html}</div><div class="u u-half">${n.html}</div>`); i++; continue; }
    html.push(`<div class="u u-${u.type}${(u.type === 'text' || u.type === 'note') && u.h > 7 ? ' u-cols' : ''}">${u.html}</div>`);
  }
  return html.join('\n');
}

/** "$5 per GB, while an SSD costs $0.10" was read as a formula between the two dollar signs.
    A formula is never followed by a digit, a price is: those go back to the words that were written. */
function prices(html: string): string {
  let out = '', from = 0;
  for (const m of html.matchAll(/<span class="katex(?:-error)?"/g)) {
    if (m.index < from) continue;
    let depth = 0, end = m.index;
    for (const t of html.slice(m.index).matchAll(/<(\/?)span\b[^>]*>/g)) {
      depth += t[1] ? -1 : 1;
      if (!depth) { end = m.index + t.index + t[0].length; break; }
    }
    const formula = html.slice(m.index, end), words = formula.match(/<annotation[^>]*>([\s\S]*?)<\/annotation>/)?.[1] ?? formula.replace(/<[^>]+>/g, '');
    if (!/^\d/.test(html.slice(end, end + 1)) || !/^\d/.test(words)) continue;
    out += html.slice(from, m.index) + '$' + words.replace(/`([^`]+)`/g, '<code>$1</code>') + '$';
    from = end;
  }
  return out + html.slice(from);
}

export function readArticle(source: string): Article {
  let scripts = '', bookmark = '';
  let html = prices(source.replace(/<script\b[\s\S]*?<\/script>/g, (s) => { scripts += s; return ''; }));

  // a block without a language is what a program printed: nobody copies that, so it has no button (that differs from the original)
  html = html
    // words inside a formula may break where words break, or a long one would run out of its card
    .replace(/<span class="mord text">(?:<span class="mord[^>]*>[^<]*<\/span>)+<\/span>/g, (t) => t.replace(/\u00a0/g, ' '))
    .replace(/<pre\b[^>]*>[\s\S]*?<\/pre>/g, (pre) => {
      const lines = Math.max(1, count(pre, /class="line"/g)), lang = LANG[pre.match(/data-language="([^"]*)"/)?.[1] ?? ''] ?? '', long = lines > LONG_CODE;
      return `<div class="code-box${long ? ' is-long' : ''}" data-lines="${lines}">${lang ? `<div class="code-head"><span>${lang}</span><button type="button" class="code-copy">Copy</button></div>` : ''}${pre}${long ? `<button type="button" class="code-all">Show all the code (${lines} lines)</button>` : ''}</div>`;
    })
    .replace(/<table\b[\s\S]*?<\/table>/g, (t) => { const cols = count(t, /<th\b/g); return `<div class="table-box${cols > 3 ? ' is-wide' : ''}" style="--cols:${cols}"${cols > 3 ? ' tabindex="0" role="region" aria-label="Table"' : ''}>${t}</div>`; })
    // a_long_name_in_the_text may break after an underscore
    .replace(/<code>([\w:.()]{22,})<\/code>/g, (_, t) => `<code>${t.replace(/_/g, '_<wbr>')}</code>`)
    // a paragraph that is only a bold line is a small heading
    .replace(/<p>(<strong>(?:(?!<\/?strong>|<\/p>)[\s\S])*<\/strong>:?)<\/p>/g, '<p class="mini">$1</p>');

  const chapters: { id: string; name: string; heading: string; blocks: Block[] }[] = [];
  const before: Block[] = [], related: string[] = [];
  for (const o of outer(html)) {
    if (o.cls.includes('bookmark-wrap')) { bookmark = o.html; continue; }
    if (o.tag === 'nav' && o.cls.includes('related')) { related.push(o.html); continue; }
    if (o.tag === 'h2') { chapters.push({ id: o.html.match(/\bid="([^"]*)"/)?.[1] ?? '', name: plain(o.html), heading: soft(o.html), blocks: [] }); continue; }
    if (o.tag === 'h3' || o.tag === 'h4') o.html = soft(o.html);
    const block: Block = { kind: kind(o.tag, o.cls, o.html), tag: o.tag, cls: o.cls, html: o.html, h: height(o.tag, o.cls, o.html) };
    (chapters.at(-1)?.blocks ?? before).push(block);
  }
  if (!chapters.length) chapters.push({ id: 'article', name: 'Article', heading: '', blocks: [] });
  chapters[0].blocks.unshift(...before);

  // Follow-up questions are practice. When they sit at the end of another chapter they get their own.
  for (let i = chapters.length - 1; i >= 0; i--) {
    const c = chapters[i], asks = c.blocks.filter((b) => b.kind === 'ask');
    if (!asks.length) continue;
    const practice: Block = { kind: 'ask', tag: 'div', cls: 'practice', h: 20, html: `<div class="practice"><p class="practice-how" data-pagefind-ignore>Say your answer out loud first. Then open this one and compare.</p>${join(asks)}</div>` };
    const at = c.blocks.indexOf(asks[0]);
    c.blocks = c.blocks.filter((b) => b.kind !== 'ask');
    if (at === 0) c.blocks.unshift(practice);
    else chapters.splice(i + 1, 0, { id: 'interview-practice', name: 'Interview practice', heading: '<h2 id="interview-practice">Interview practice</h2>', blocks: [practice] });
  }

  const read = chapters.map((c) => ({
    id: c.id, name: c.name, heading: c.heading, body: arrange(c.blocks),
    parts: c.blocks.filter((b) => b.tag === 'h3').map((b) => ({ id: b.html.match(/\bid="([^"]*)"/)?.[1] ?? '', name: plain(b.html) })).filter((p) => p.id),
  }));
  read.at(-1)!.body += related.join('\n');
  /* before the first small heading stands the answer in a few sentences */
  const first = chapters[0].blocks, cut = first.findIndex((b) => b.tag === 'h3'), lead = chapters[0].name.endsWith('?') ? join(first.slice(0, cut).filter((b) => b.tag === 'p')) : '';
  const list = (cls: string) => html.match(new RegExp(`class="${cls}"[^>]*>\\s*<ul>([\\s\\S]*?)</ul>`))?.[1], words = list('words');
  const idea = lead ? `<h3>The idea</h3>${lead}${words ? `<div class="idea-words"><h3>Words you need</h3><ul>${words}</ul></div>` : ''}` : '';
  const time = (l: Block[]) => Math.max(1, Math.round(l.filter((b) => !/^(figure|pre)$/.test(b.tag) && !b.cls.includes('code-box')).reduce((n, b) => n + (b.html.replace(/<[^>]+>/g, ' ').match(/[A-Za-z0-9][\w'’.-]*/g)?.length ?? 0), 0) / 200));
  return { chapters: read, bookmark, scripts, idea, minutes: { first: time(first), all: time(chapters.flatMap((c) => c.blocks)) } };
}
