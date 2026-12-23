/* Do the tokenizers on the page do what the lab's code does? This writes down what they learn and which numbers they give for
   the three sentences of the episodes, for the lines of the story and for messages with smiles and other scripts.
   labs/tokenizer/tests/test_page.py asks the Python code for the same. node tools/labs_check.mjs tokenizer --write makes the
   list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import RUN from './run.json' with { type: 'json' };
import { createTokenizer } from './bpe.js';
import { NEWS, TEXT } from './story.js';

const NEW = [NEWS, 'what a good dog 🙂', 'a lamp for my café 🙂', 'my dog, the dog, a dog', "I can't, she's 12 and we'll see", '  two  spaces \n\n and a line', 'नमस्ते 世界', 'aaaaaaa', ''];
function cases() {
  const out = [];
  /* learned on the page, step by step, as in the episodes */
  for (const text of [TEXT, 'aaaa aaaa aaa', "it's a 🙂 and a 🙂, isn't it"]) for (const version of [1, 2, 3]) {
    const T = createTokenizer({ version, training: text, size: 280 }); out.push({ learn: text, version, size: 280, rules: [...T.rules.keys()].map((k) => k.split(',').map(Number)), pairs_read: T.work, texts: [text, ...NEW].map((t) => [t, T.encode(t), T.decode(T.encode(t))]) });
  }
  /* the letters of v0, and the books of the traffic, with all their rules and with fewer */
  const lines = RUN.story.split('\n').filter((l) => l).slice(0, 12);
  RUN.books.forEach((b, book) => { for (const version of [0, 1, 2, 3]) for (const n of version && !book ? [20, 144] : [144]) {
    const T = createTokenizer(version ? { version, rules: b.rules[version === 1 ? 'v1' : 'v2'].slice(0, n) } : { version, training: RUN.story.slice(0, b.letters) });
    out.push({ book, version, size: version ? 256 + n : T.size, texts: [...lines, ...NEW].map((t) => [t, T.encode(t), T.decode(T.encode(t))]) });
  } });
  return JSON.stringify({ made_by: 'node tools/labs_check.mjs tokenizer --write', cases: out }).replace(/\{"(learn|book)"/g, '\n{"$1"') + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/tokenizer/tests/page_cases.json'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/tokenizer/tests/page_cases.json is not what the page does now: run it with --write, then pytest');
}
