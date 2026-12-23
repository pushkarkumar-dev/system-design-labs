/* Copied from pushkar1005.github.io, system-design/src/scripts/reader.ts.
   The text part of a lab page: opens one chapter at a time and draws its diagrams.
   Links to a heading stay ordinary links. The browser does the history and the scrolling;
   this file only opens the right chapter a moment before it. */

let reader: HTMLElement | null = null, current: HTMLElement | null = null;

const chapters = () => Array.from(reader!.querySelectorAll<HTMLElement>('.chapter'));
const target = (hash: string) => {
  let id = hash.slice(1);
  try { id = decodeURIComponent(id); } catch { /* a stray % in the address */ }
  return id ? document.getElementById(id) : null;
};
const chapterOf = (hash: string) => target(hash)?.closest<HTMLElement>('.chapter') ?? null;

function open(chapter: HTMLElement) {
  if (!reader) return;
  current = chapter;
  const all = chapters(), i = all.indexOf(chapter);
  for (const c of all) {
    if (c === chapter) c.removeAttribute('hidden');
    else if (!c.hidden) (c as any).hidden = 'until-found';
  }
  const links = Array.from(reader.querySelectorAll<HTMLAnchorElement>('.chapters li a'));
  links.forEach((a, n) => (n === i ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  reader.querySelector('.chapters-open b')!.textContent = links[i]?.textContent ?? '';
  reader.querySelector('.chapters-open span')!.textContent = `${i + 1} of ${all.length}`;
  for (const [turn, n] of [['back', i - 1], ['next', i + 1]] as const) {
    const a = reader.querySelector<HTMLAnchorElement>(`[data-turn=${turn}]`)!, to = links[n];
    a.hidden = !to;
    if (to) { a.href = to.hash; a.querySelector('b')!.replaceChildren(...all[n].querySelector('h2')!.cloneNode(true).childNodes); }
  }
  /* after the last chapter comes the next lab (not in the original) */
  const lab = reader.querySelector<HTMLElement>('[data-turn=lab]');
  if (lab) lab.hidden = i < all.length - 1;
  menu(false);
  draw();
}

function menu(show: boolean) {
  const box = reader?.querySelector('.chapters');
  if (!box) return;
  box.classList.toggle('is-open', show);
  box.querySelector('.chapters-open')!.setAttribute('aria-expanded', String(show));
}

/* ── Diagrams ── */
const inks = {
  light: { paper: '#ECEEEF', panel: '#F7F8F8', raised: '#E1E5E8', ink: '#15202B', ink2: '#4A5560', rule: '#7D8994' },
  dark:  { paper: '#121A22', panel: '#18222C', raised: '#202B36', ink: '#E6EAED', ink2: '#9AA6B1', rule: '#5A6773' },
};
let library: Promise<any> | null = null, serial = 0, drawing: Promise<void> = Promise.resolve();
const narrow = matchMedia('(max-width: 700px)');
let printing = false;   // a sheet of paper is narrow too, but nothing is drawn again for it
/** What a drawing depends on: when this changes, it is drawn again */
const look = () => `${document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'}${narrow.matches ? ' narrow' : ''}`;

function draw(all = false) {
  drawing = drawing.then(() => drawNow(all)).catch(() => {});
  return drawing;
}

async function drawNow(all: boolean) {
  const place: ParentNode | null = all ? reader : current;
  const waiting = Array.from(place?.querySelectorAll<HTMLElement>('.mermaid') ?? []).filter((el) => el.dataset.drawn !== look());
  if (!waiting.length || printing) return;
  for (const el of waiting) el.dataset.source ??= el.textContent ?? '';
  library ??= import(/* @vite-ignore */ 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs').then((m) => {
    m.default.initialize({ startOnLoad: false });   // at once, or it draws by itself when the page's load event comes
    return m.default;
  });
  const mermaid = await library.catch((e) => { library = null; waiting.forEach((el) => el.setAttribute('data-drawn', 'failed')); throw e; });
  await document.fonts?.ready;
  const now = look(), dark = now.startsWith('dark'), p = dark ? inks.dark : inks.light, font = 'Archivo, system-ui, sans-serif';
  mermaid.initialize({
    startOnLoad: false, suppressErrorRendering: true, theme: 'base', fontFamily: font,
    ...(narrow.matches && { flowchart: { nodeSpacing: 16, rankSpacing: 34, wrappingWidth: 110, padding: 8 }, sequence: { actorMargin: 16, width: 110, wrap: true } }),
    themeVariables: {
      darkMode: dark, fontFamily: font, fontSize: '16px', background: p.panel,
      primaryColor: p.paper, primaryTextColor: p.ink, primaryBorderColor: p.ink,
      secondaryColor: p.raised, secondaryTextColor: p.ink, secondaryBorderColor: p.rule,
      tertiaryColor: p.paper, tertiaryTextColor: p.ink, tertiaryBorderColor: p.rule,
      lineColor: p.ink2, textColor: p.ink, mainBkg: p.paper, nodeBorder: p.ink, clusterBkg: p.raised, clusterBorder: p.rule,
      titleColor: p.ink, edgeLabelBackground: p.panel,
      actorBkg: p.paper, actorBorder: p.ink, actorTextColor: p.ink, actorLineColor: p.ink2, signalColor: p.ink, signalTextColor: p.ink,
      labelBoxBkgColor: p.raised, labelBoxBorderColor: p.rule, labelTextColor: p.ink, loopTextColor: p.ink,
      noteBkgColor: p.raised, noteTextColor: p.ink, noteBorderColor: p.rule,
      activationBkgColor: p.raised, activationBorderColor: p.ink, sequenceNumberColor: p.paper,
    },
  });
  for (const el of waiting) {
    // colours written into a diagram belong to neither theme; and a phone reads from top to bottom
    let source = el.dataset.source!.replace(/^\s*style .*$/gm, '');
    if (narrow.matches) source = source.replace(/^(\s*(?:graph|flowchart)\s+)(?:LR|RL)\b/m, '$1TB');
    try {
      const { svg } = await mermaid.render(`diagram-${++serial}`, source);
      el.innerHTML = svg;
      el.dataset.drawn = now;
      fit(el);
    } catch (e) {
      el.textContent = el.dataset.source!;
      el.dataset.drawn = 'failed';
      console.warn('Diagram not drawn', e);
    }
  }
}

/** As wide as the panel, a tall one not much higher than the window, and never so small that its words can't be read */
function fit(el: HTMLElement) {
  const svg = el.querySelector('svg'), size = svg?.viewBox.baseVal;
  if (!svg || !size?.width) return;
  const most = Math.min(1, Math.max(0.75, (innerHeight * 0.85) / size.height / (parseFloat(getComputedStyle(document.documentElement).fontSize) / 16)));
  svg.removeAttribute('height');
  svg.style.cssText = `width: 100%; min-width: ${Math.round(size.width * 0.6)}px; max-width: ${(size.width * most / 16).toFixed(2)}rem;`;
  const box = el.parentElement!, more = box.scrollWidth - box.clientWidth;
  if (more > 1) box.tabIndex = 0; else box.removeAttribute('tabindex');
  if (narrow.matches) box.scrollLeft = more / 2;   // drawn from top to bottom: it starts in the middle
}

/* ── Set up ── */
reader = document.querySelector<HTMLElement>('.reader.is-live');
if (reader) open(chapterOf(location.hash) ?? reader.querySelector<HTMLElement>('.chapter:not([hidden])')!);

// Capture: this runs before the browser follows the link, which then finds the heading visible and scrolls to it
document.addEventListener('click', (e) => {
  if (!reader || !(e.target instanceof Element)) return;
  const link = e.target.closest<HTMLAnchorElement>('a[href*="#"]');
  if (link && !e.metaKey && !e.ctrlKey && !e.shiftKey && link.pathname === location.pathname && link.host === location.host) {
    const chapter = chapterOf(link.hash);
    if (chapter && chapter !== current) {
      // keep the page as high as it was until the browser has saved the old position and scrolled
      const { style } = reader;
      style.minHeight = `${reader.offsetHeight}px`;
      requestAnimationFrame(() => { style.minHeight = ''; });
      open(chapter);
    }
    if (chapter) menu(false);
    return;
  }
  if (e.target.closest('.chapters-open')) return menu(!reader.querySelector('.chapters')!.classList.contains('is-open'));
  if (!e.target.closest('.chapters')) menu(false);

  const copy = e.target.closest<HTMLButtonElement>('.code-copy');
  if (copy) {
    navigator.clipboard?.writeText(copy.closest('.code-box')!.querySelector('code')!.textContent ?? '').then(() => {
      copy.textContent = 'Copied';
      copy.classList.add('copied');
      setTimeout(() => { copy.textContent = 'Copy'; copy.classList.remove('copied'); }, 1800);
    }, () => {});
  }
  e.target.closest('.code-all')?.closest('.code-box')!.classList.add('is-open');
}, true);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && reader?.querySelector('.chapters.is-open')) {
    menu(false);
    reader.querySelector<HTMLElement>('.chapters-open')!.focus();
  }
  // printing shows every chapter, so its diagrams have to exist first
  if (reader && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key === 'p' && reader.querySelector('.mermaid:not([data-drawn])')) {
    e.preventDefault();
    draw(true).then(() => print());
  }
});

// Back and forward
addEventListener('popstate', () => {
  if (!reader || (target(location.hash) && !chapterOf(location.hash))) return;
  open(chapterOf(location.hash) ?? chapters()[0]);
}, true);

// Find in page opened a hidden chapter
document.addEventListener('beforematch', (e) => {
  const chapter = (e.target as Element).closest<HTMLElement>('.chapter');
  if (!reader || !chapter || chapter === current) return;
  open(chapter);
  const id = chapter.querySelector('h2')?.id;
  if (id && chapterOf(location.hash) !== chapter) history.replaceState(history.state, '', `#${id}`);
});
// ... or a word in the hidden part of a long code block, which the browser scrolls into view
document.addEventListener('scroll', (e) => {
  const pre = e.target;
  if (pre instanceof HTMLElement && pre.scrollTop > 0 && pre.matches('.code-box.is-long:not(.is-open) pre')) pre.parentElement!.classList.add('is-open');
}, true);

new MutationObserver(() => draw()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
narrow.addEventListener('change', () => { menu(false); draw(); });

let closed: HTMLDetailsElement[] = [];
addEventListener('beforeprint', () => {
  printing = true;
  closed = Array.from(reader?.querySelectorAll<HTMLDetailsElement>('details:not([open])') ?? []);
  closed.forEach((d) => { d.open = true; });
});
addEventListener('afterprint', () => { printing = false; closed.forEach((d) => { d.open = false; }); });
