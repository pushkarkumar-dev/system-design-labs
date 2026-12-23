/* Reads the lines a lab page shows from the lab's own source, when the site is built. A line that is not there any
   more, or that could be meant twice, stops the build. tools/labs_check.mjs uses the same file.
   The colours follow the code panel of dsa.html (pushkar1005.github.io, dsa-assets/run/app.js). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const WORDS = {
  rs: 'as|break|const|continue|crate|else|enum|fn|for|if|impl|in|let|loop|match|mod|move|mut|pub|ref|return|self|Self|static|struct|trait|type|unsafe|use|where|while|true|false|None|Some|Ok|Err',
  go: 'break|case|chan|const|continue|default|defer|else|for|func|go|if|import|interface|map|nil|package|range|return|select|struct|switch|type|var|true|false',
  py: 'and|as|assert|async|await|break|class|continue|def|del|elif|else|except|False|finally|for|from|if|import|in|is|lambda|None|nonlocal|not|or|pass|raise|return|self|True|try|while|with|yield',
  java: 'abstract|boolean|break|byte|case|catch|class|continue|default|do|double|else|enum|extends|final|finally|for|if|implements|import|int|interface|long|new|null|private|protected|public|record|return|static|super|switch|this|throw|throws|true|false|try|var|void|while',
  c: 'break|case|char|const|continue|default|do|else|enum|for|if|int|long|return|sizeof|static|struct|switch|typedef|uint8_t|uint16_t|uint32_t|unsigned|void|while',
};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** A line without the comment at its end. A mark inside quotes is no comment, and `a // b` divides in Python */
export function bare(text, kind) {
  const py = kind === 'py'; let q = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '\\' && q !== '`') i++; else if (c === q) q = ''; continue; }
    if (c === '"' || (c === '`' && kind === 'go') || (c === "'" && (py || /^'(\\.|[^'\\])'/.test(text.slice(i))))) { q = c; continue; }
    if (py ? c === '#' : c === '/' && (text[i + 1] === '/' || /^\/\*((?!\*\/).)*\*\/\s*$/.test(text.slice(i)))) return text.slice(0, i).trimEnd();
  }
  return text.trimEnd();
}
/** The lines of a Python file that are text between three quotes: they are no code */
function docs(all) {
  const out = new Set(); let open = '';
  all.forEach((l, i) => { const t = l.trim(); if (open) { out.add(i); if (t.includes(open)) open = ''; return; } const m = /^[rRbBuU]?(\"{3}|'{3})/.exec(t); if (m) { out.add(i); if (!t.slice(m[0].length).includes(m[1])) open = m[1]; } });
  return out;
}
/** A line of code as HTML: comments, words in quotes, keywords and numbers get their colour */
export function paint(text, kind) {
  const py = kind === 'py', note = py ? '#.*$' : '\\/\\/.*$', letter = py ? '[bfruBFRU]{0,2}' : 'b?', single = py ? "[bfruBFRU]{0,2}'(?:\\\\.|[^'\\\\])*'" : "'(?:\\\\.|[^'\\\\])'", raw = kind === 'go' ? '|`[^`]*`' : '';
  const re = new RegExp(`(${note})|(${letter}"(?:\\\\.|[^"\\\\])*"|${single}${raw})|\\b(${WORDS[kind] || WORDS.c})\\b|\\b(\\d[\\d_]*(?:\\.\\d+)?|0x[0-9a-fA-F]+)\\b`, 'g');
  let out = '', i = 0; text.replace(re, (m, c, s, k, n, at) => { out += `${esc(text.slice(i, at))}<span class="${c ? 'c' : s ? 's' : k ? 'k' : 'n'}">${esc(m)}</span>`; i = at + m.length; return m; }); return out + esc(text.slice(i));
}

/** { id: { id, file, from, to, lines: [{ n, text, tab, html, gap }] } }. `gap`: the lab has more code before this line */
export function readCode(slug, code, root = process.cwd()) {
  const files = new Map(), out = {};
  for (const [id, { file, after, lines: wanted }] of Object.entries(code)) {
    const where = `labs/${slug}/${file}`, all = files.get(where) ?? readFileSync(join(root, where), 'utf8').split('\n'); files.set(where, all);
    const stop = (t) => { throw new Error(`${where}, piece "${id}": ${t}`); }, starts = all.flatMap((l, i) => (l.includes(after) ? [i] : [])); if (starts.length !== 1) stop(`"${after}" stands there ${starts.length} times, not once`);
    const kind = file.split('.').pop(), py = kind === 'py', text3 = py ? docs(all) : new Set(), code1 = (l, i) => { const t = l.trim(); return t && !text3.has(i) && !(py ? /^#/ : /^(\/\/|#|\*|\/\*)/).test(t); }, base = starts[0]; let at = after === wanted[0] || all[base].includes(wanted[0]) ? base - 1 : base; const lines = [];
    /* the piece ends with the block it starts in: at its closing bracket, in Python before the next line that stands as far left */
    const tabs = (l) => l.match(/^ */)[0].length + 4 * l.match(/^\t*/)[0].length; let end = all.length - 1, head = base; while (py && /^\s*@/.test(all[head])) head++;
    if (!py || /^\s*(async|def|class|if|for|while|with|try|match)\b/.test(all[head])) for (let i = head + 1; i < all.length; i++) {
      if (!all[i].trim() || tabs(all[i]) > tabs(all[base])) continue; const shut = /^[})\]]/.test(all[i].trim());
      if (py ? code1(all[i], i) && !shut && !/^\s*(elif|else|except|finally)\b/.test(all[i]) : shut) { end = py ? i - 1 : i; break; }
    }
    for (const want of wanted) {
      const hit = []; for (let i = at + 1; i <= end && hit.length < 2; i++) if (/^[}\])]+[,;]?$/.test(want) ? all[i].trim() === want : all[i].includes(want)) hit.push(i);
      if (!hit.length) stop(`"${want}" is not there, or not in this order`);
      const text = bare(all[hit[0]], kind); lines.push({ n: hit[0] + 1, text: text.trim(), tab: tabs(text), gap: lines.length > 0 && all.slice(at + 1, hit[0]).some((l, i) => code1(l, at + 1 + i)) }); at = hit[0];
    }
    const least = Math.min(...lines.map((l) => l.tab)), steps = [...new Set(lines.map((l) => l.tab - least).filter(Boolean))].sort((a, b) => a - b), unit = steps[0] || 4;
    for (const l of lines) { l.tab = Math.round((l.tab - least) / unit); l.html = paint(l.text, kind); }
    out[id] = { id, file, from: lines[0].n, to: lines.at(-1).n, lines };
  }
  return out;
}
