# How a lab page is made

The Write-Ahead Log is the pattern: `src/live/labs/wal/` and `src/content/labs/wal.mdx`. Read it before you start.

## What we want

A visitor opens the page and something happens at once. They guess what comes next, they are wrong, and they want to know why. Then they break it themselves.

- **One idea for each lab, and it is visible.** For the log it is "depth is safety": a record falls through three floors, and only the lowest one stays without power. Find the one picture that makes your lab click. The words only name what the eye has seen already.
- **Every step moves something.** No step where only the sentence changes. Cause first, then effect. Things don't jump: they fall, travel along a cable, split off from the thing they come from, or break.
- **One change for each step, one short sentence** in plain English. A person who has never heard of the topic understands it. Say what happens, not what it is called; give the technical name right after.
- **Every version ends with a problem you can see, and the next version solves exactly that one.** The versions are positions of one switch: the same machine, the same input.
- **Every lab looks like itself.** The board, the controls and the colours are the same everywhere, the picture is not. If your picture could belong to another lab, it is not the right one yet. Draw at least one thing for this lab alone (`under`, `over`, `kinds`, see below): the ring of consistent hashing, the tree that splits, the glass that fills up.
- **The first three seconds decide.** Step 1 shows somebody who wants something, or something that is about to go wrong. No definition, no overview.
- **Things have weight.** Something heavy falls and settles, something quick arrives softly, a crash is sudden. One thing moves at a time, 300 to 900 ms, and what belongs together follows 60 ms apart. Nothing blinks, nothing moves without a reason.
- **It is honest.** The picture does what the code does. Times in the simulation are settings, and the page says so.

## The files of a lab

| File | What is in it |
|---|---|
| `src/live/labs/<slug>/lab.js` | `export const lab`: names, sentences, controls, missions. No logic |
| `src/live/labs/<slug>/<thing>.js` | The system itself in small, with the same rules as the lab's code. No pictures. Name it after what it is: `log.js`, `ring.js`, `pages.js` |
| `src/live/labs/<slug>/story.js` | One episode for each version, step by step. Uses the system, so that nothing is made up |
| `src/live/labs/<slug>/live.js` | The same system under traffic, and what breaks it |
| `src/live/labs/<slug>/code.js` | Which lines of the lab's source the page shows |
| `src/live/labs/<slug>/check.mjs` | Cases that the lab's real code has to agree with |
| `src/content/labs/<slug>.mdx` | The text: the idea from zero, then everything about building it |

Each JavaScript file starts with a comment that says what it is for. Compact code is fine, as in the log's files.

## lab.js

```js
export const lab = {
  one: 'One sentence for the top: what goes wrong without this, and what it does about it.',            // 40 to 135 letters
  versions: [{ name: 'memory only', say: 'A list in the memory of the program.' }, …],                 // the switch v0, v1, …
  code: CODE, pieces: PIECES,                                                                          // code.js
  stage: createStage,                                                                                  // from ../../board.js
  stories,                                                                                             // story.js: one function for each version
  picture: 'What a blind visitor should know about the picture.',

  live: createLive, cell,                                                                              // live.js
  made: 'A message takes 20 ms here, shown 50 times slower.',                                          // which settings the simulation has
  dials: [                                                                                             // at most one without `pane`: it stands under the picture
    { id: 'rate', name: 'requests a second', from: 10, to: 1000, start: 100, log: true, show: (v) => v.toLocaleString('en-US') },
    { id: 'size', name: 'Places in the cache', from: 1, to: 20, start: 5, pane: true, versions: [1, 2], show: String, hint: 'What changes when you move it.' },
    { id: 'text', name: 'Your own words', type: 'text', start: 'the cat sat', max: 40, pane: true, hint: '…' },
    { id: 'mode', name: 'Who comes', type: 'choice', start: 'even', options: [['even', 'Evenly'], ['rush', 'All at once']], pane: true, hint: '…' },
  ],
  meters: ['waiting', 'answers a second'],                                                             // two or three numbers under the picture
  harm: [{ id: 'kill', name: 'Kill the leader', sub: 'Its memory is gone.' }, …],                      // 2 to 5 rows of the table
  harmHead: 'Lost writes',                                                                             // what the numbers in the table count
  harmHint: 'Try every version, and fill the table.',
  found: (r) => (r.broken === 1 ? 'One lost write' : `${r.broken} lost writes`),                       // the same in words

  missions: [{                                                                                         // two
    name: 'The fast one', version: 1, how: { sync: false },                                            // `how` goes to createLive and changes the machine
    story: 'Somebody took one line out of v1. Every test is still green.',
    cut: ['v1-append', 'sync_all()'], near: 2, put: 'optional: the line that stands there instead',    // the line, struck out, with 2 lines around it
    solve: ['plug'],                                                                                   // what breaks it, for the checker: harm ids, seconds to wait, { press }, { dial: [id, value] }
    hint: '…', lesson: '…',
  }, …],
  missionHarm: ['kill', 'plug'],                                                                       // the buttons in a mission. A mission can have its own list: harm: ['kill']
  lead: 'One line is missing in the code, and it looks fine. Show that it is not: …',
  next: { slug: 'lsm-kv', name: 'LSM-Tree KV Store', say: 'A question that this lab leaves open.' },    // the order is in PATH.md
};
```

A mission can move a control: write the control's `id` as a field of the mission (`rate: 400`). So no control may be called like a field that every mission has (`name`, `version`, `hint` …), otherwise the title of the mission becomes its value. The checker refuses it.

A mission is a mistake that a good engineer could make. The line is really in the lab's code, the lab's tests stay green without it (or say honestly which one fails), and the damage is real: try it on a copy of the lab first. A button that breaks the version without the change too does not belong in the mission, because then somebody hears "You found it" who has not seen the mistake.

## code.js

`CODE = { 'v1-append': { file: 'src/v1.rs', after: 'impl Wal {', lines: ['pub fn append(', …] } }`: `after` says where to start, each entry of `lines` is a part of exactly one line, in order. A comment at the end of a line is not shown. `PIECES[version] = [['v1-append', 'Write a record'], …]`: 1 to 5 pieces for each version, 3 to 12 lines each. The site build reads the lines from the source and stops when one is missing. Lines over 60 letters look bad in the panel.

## story.js

`stories[v]() => { steps, end }`. 8 to 16 steps are good, 24 are the limit.

```js
step = {
  say: 'Ana hears OK. **Words in stars are bold.**',                // at most 130 letters
  at: ['v1-append', 'sync_all()', 'sync_all()'],                    // piece, part of the line, the bit that is marked in yellow; or null
  view,                                                             // the picture after this step
  sound: 'step' | 'soft' | 'ride' | 'yes' | 'no' | 'off' | 'hit',   // yes: it worked, no: it failed, off: something went dark, hit: a small win
  key: true,                                                        // something changes here: a mark on the time line, 3 to 5 in each version
  ask: { text: 'The power fails here. **What comes back?**', options: [['All three', 3], ['None', 0]], truth: back },
}
end = { say: '<b>No broken promise.</b> But the queue grows.', go: 'Next: v2, share the ride', bad: false }
```

- **`truth` comes out of the simulation**, never from a number you type. One question for each version, at the moment where most people guess wrong, and never at step 1. The sentence of that step gives the answer.
- `bad: true` when the version fails at its end. The last version has `go: null`.

## live.js

`createLive({ version, ...the dials, how = {}, same = null, random = Math.random })` gives a machine:

| | |
|---|---|
| `tick(dt)` | `dt` seconds of the visitor have passed. Fixed small steps inside, no `Date`, no timers, only `random` for chance |
| `view(room)` | the picture now. `room` is `{ W, H, k, narrow }` |
| `events()` | what happened since the last call: `['soft', 0..1]`, `['step', 0..1]`, `['yes']`, `['no']`, `['off']`, `['hit']`, `['ride']`, `['result', r]` |
| `tell({ guessing, to, task })` | `{ text, bad, acts: [[words, fn]], ask }`: the sentence on top and up to four buttons. At most 215 letters. `to(2)` switches to v2 |
| `meters()` | `[[text, isBad], …]` as in `lab.meters`, at most 14 letters each |
| `busy` | true while nothing new can be broken |
| `kill()`, `plug()`, … | one function for each id in `lab.harm` |
| `can(what)`, `press(what)` | things in the picture that can be pressed (`press: 'node:2'` in the view). A harm id works without them |
| `changed(id)` | a control has moved: `live[id]` has the new value |

- **`['result', r]`**: a harm is over, and `r.broken` says how many promises it broke (0 is a result too). `r.harm` is its id. `cell(r)` turns it into a field of the table: `[text of at most 5 letters, isBad, the same in words]`.
- A harm shows itself: something goes dark, breaks or gets stuck, the sentence says what that means, and with `guessing` the visitor guesses the damage before they see it (`ask: true`, answers as buttons).
- `same` is the machine before the switch: go on with its traffic, so that only the version changes.
- In every version something is going on within two seconds, and it never looks finished.

## The picture: board.js

`src/live/board.js` draws a plain object. Its first comment lists everything: machines, wires, messages, trays, bricks, links, marks, labels, beams, an axis, and charts (`charts.js`: tables of values, lines, bars, points).

- **The same thing keeps its key `k`** through a whole story and under traffic. Then the board moves it by itself.
- Copies have `from: key`, so they split off from the original. New things come in with `enter: 'drop'`, or fade in. `crash: true` (or keys) shatters what is missing now.
- **Glass is not safe yet, stone is** (`solid: true`): saved, agreed, final. Use it whenever your lab has that difference.
- **Yellow is one thing only:** where it happens now (`focus: true`, `tone: 'gold'`). Never decoration, never two unrelated things. Red (`hurt`, `'bad'`) is damage. `tone: 0…5` are six quiet colours for kinds of things: use as few as you can.
- Everything that is written stays readable. Nothing glows. Names are short: `Server A`, not `consensus-node-1`.
- **Phones:** a view may be a function `(room) => view`. With `room.narrow` give fewer columns, another arrangement and short texts (`short: 'B'`). A canvas is about 930 x 480 on a laptop and 356 x 236 on a phone. A board of 14 x 7 units fits a laptop, one of 8 x 6 a phone.
- A machine takes about 2 x 2.5 units: `at` is the middle of its floor, its name hangs below, a `tag` stands above it.
- Your own drawing: `stage: (canvas, o) => createStage(canvas, { ...o, under(api) {…}, over(api) {…}, kinds: {…} })`. Use the tools of `ink.js` (`words`, `plate`, `light`, `current`, `spark`, `shatter`), never your own glow.

## The text below

1,600 to 2,600 words. Chapters (`##`), always these and in this order:

1. **What is …?** The idea from zero, see below. It is the first thing a visitor reads, and its start stands beside the machine in the tab "Idea".
2. **Run it on your computer:** clone, test, demo, with the real output.
3. **Write it yourself:** one `###` for each version: which function to write, in which file, which test turns green. One `<Pitfall title="…">` where people really fall in.
4. **Test yourself:** 4 to 6 `<Curveball question="…">`, the kind an interviewer asks next.
5. **Use it from Java:** the client, one call, and what it prints.
6. **What the toy leaves out:** a table with at least five rows.
7. **Where to go deeper:** real systems to read, and the next labs.

- After the first chapter: what the machine shows, the text does not say again.
- At most 300 words in a row without code, a table, a picture or a question.
- Plain English, short sentences. No dashes, no "just", "simply" or "obviously", no advertising.
- **A number is measured (machine, date, command) or it is not there.** Facts about real systems have a link to the source, and you have read it.
- "What surprised me" is the owner's: leave the hidden note where the log has it.
- In the front matter: true line counts, `updatedAt`, `benchmarks: []` unless a row has a machine and a date.

## The first chapter: the idea from zero

The animation is not enough. Many visitors have never heard of the topic. This chapter is for them: they read it in five minutes and can then explain the idea to a friend. The Write-Ahead Log is the pattern.

Its name is a question: `## What is a write-ahead log?` Then, 500 to 1,000 words in this order:

- **The answer first**, in two to four plain sentences without a heading: what it is, what it does, and what you get from it. No technical word that is not explained in the same sentence. The tab "Idea" shows exactly this.
- `### Why you need it`: a scene from daily life, the same one as in the machine, with the same people and numbers. First the simple way, then what goes wrong with it.
- `### How it works`: step by step, one worked example with small numbers that a reader can follow in their head. One or two more headings are fine when the lab has a second idea ("What happens after a crash").
- `### What each version solves`: a table with v0 to v3, what is new, and what is still wrong.
- `### Words you need`: `<Words>` with 5 to 14 entries, `- **Record**: one line in the log.` Every technical word of the stories and of this chapter is in it, in words that need no other technical word. It stands beside the machine too.
- `### Where you meet it`: two to four real systems, each with a link to a page that says so and that you have read. Then the interview question that this idea answers.
- `<Tldr>` with 5 to 7 points as the end.

**Pictures come from the machine:** `<Look v={1} from="Cem pays 12" to="The torn piece" />` on a line of its own shows some steps of a story, and plays them in place. `from` and `to` are the first words of the sentences of two steps. Two to five for each lab, 2 to 6 steps each, right after the paragraph that explains them. On a big screen the picture stands beside the text, so the text never says "below" and never ends with a colon before it.

Short sentences, at most 14 words on average. Tables have at most three columns here, because of the phones.

## Does the page do what the code does?

`check.mjs` writes cases from the page's simulation into `labs/<slug>/tests/` (a small text or JSON file), and a test in the lab's language runs the real code on them. See `src/live/labs/wal/check.mjs` and `labs/wal/tests/page.rs`. When the simulation changes: `node tools/labs_check.mjs <slug> --write`, then the lab's tests.

## A lab that is not ready

Its name stands in `src/lib/live/hidden.mjs`. No list shows it, no text links to it, "Next lab" goes past it, and its address says that it is being rebuilt. The interview pages link to its code. When the lab is finished, take the name off the list, and write what the interview guide may claim about it into `src/lib/interviews/labStatus.ts`. The links in the texts are still there and come back.

## Check

```bash
node tools/labs_check.mjs <slug>           # words, code, pictures on seven screens, traffic, missions, text
node tools/labs_check.mjs <slug> --prove   # breaks the lab on purpose: every mistake has to be noticed
```
