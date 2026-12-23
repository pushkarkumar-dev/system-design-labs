/* Labs that are being rebuilt. Nobody finds them: they are in no list, no text leads to them, and their address says what is going on.
   The interview pages link to their code instead. A lab that is finished comes off this list, and everything else follows.
   To see one in your own preview while you work on it: LABS_IN_PROGRESS=rag npm run dev (several with commas). */
const open = (process.env.LABS_IN_PROGRESS ?? '').split(',');
export const hidden = new Set([
  'transformer', 'llm-eval', 'sd-finetuner', 'multimodal-server', 'rag', 'controlnet', 'prompt-optimization',
  'embedding-pipeline', 'voice-assistant',
].filter((slug) => !open.includes(slug)));
export const codeUrl = (/** @type {string} */ slug) => `https://github.com/pushkarkumar-dev/system-design-labs/tree/main/labs/${slug}`;

/* For the texts of the labs (astro.config.mjs). A line of a list that starts with a link to a hidden lab goes away, and so do a list without
   lines and its heading. Inside a sentence only the link goes, the words stay. */
const leads = (n) => n?.tagName === 'a' && hidden.has(/^\/system-design-labs\/([a-z0-9-]+)\//.exec(n.properties?.href ?? '')?.[1]);
const blank = (n) => n.type === 'text' && !n.value.trim();
const start = (n) => (n && n.tagName !== 'a' && n.children ? start(n.children.find((c) => !blank(c))) : n);
export const rehypeHidden = () => function walk(/** @type {any} */ parent) {
  const out = [];
  for (const n of parent.children) {
    if (n.tagName === 'li' && leads(start(n))) continue;
    if (leads(n)) { out.push(...n.children); continue; }
    if (n.children) walk(n);
    if (/^[uo]l$/.test(n.tagName) && n.children.every(blank)) { while (out.length && blank(out.at(-1))) out.pop(); if (/^h[2-6]$/.test(out.at(-1)?.tagName)) out.pop(); continue; }
    out.push(n);
  }
  parent.children = out;
};
