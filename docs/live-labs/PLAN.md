# Live labs: every lab is a running machine

A lab page has the same frame, look and controls as a problem on the DSA page or a design on the System Design page.
You run it instead of reading it. If the machine shows it, the text does not say it.

## Steps

1. **The frame, and one finished lab: the Write-Ahead Log.** It is the pattern for all others. Done.
2. One lab of each other kind: `raft` (boxes and wires), `btree-kv` (data on a grid), `llm-inference` (lanes over time), `transformer` (numbers and curves).
3. The front page. Done.
4. The other labs, one at a time. AI Foundations and Local GenAI come last. A lab's mistakes are fixed together with its page. ← now
5. Tests for every language in CI.
6. AI Interviews: the same look, and practice instead of reading.

Steps 1, 2 and 3 each end with a look at the local preview.

**Progress on 22 December 2026:** 51 of 62 labs and the front page are finished: every lab outside AI Foundations and Local GenAI. The 11 labs of these two groups come later.

## One idea for the Write-Ahead Log: depth is safety

A write falls through three floors: the program's memory, the system's memory, the disk.
From left to right is the order of the log. From top to bottom is how safe a write is.

- `flush()` drops a record one floor. That is quick.
- `sync_all()` is a lift down to the disk. The ride takes about as long for one record as for forty.
- Kill the program: the top floor is empty. Pull the plug: the two top floors are empty. The disk stays.
- The number that matters is not speed. It is **broken promises**: writes that got their OK and are gone.

The versions are positions of one switch, on the same machine with the same traffic:

| | What you see |
|---|---|
| v0, memory only | Instant, and everything is gone after a restart |
| v1, one ride for each write | Safe, but a line of people grows |
| v2, one ride for a group | The same line gets on one lift |
| v3, segments and a checkpoint | Old files disappear, a restart reads less |

Each ending asks the next question, so there is a reason to go on: v0 forgets, v1 is slow, v2 shares the ride, v3 throws old files away.
No points and no streaks.

## Files

| What | Where |
|---|---|
| The frame, for every lab | `src/components/live/LabLive.astro`, `src/styles/stage.css`, `src/live/bench.js` |
| Header, night look, fonts, reading part | `src/layouts/StudyLayout.astro`, `src/components/study/`, `src/styles/night.css`, `reader.css` |
| Drawing and sound | `src/live/ink.js` (the kit), `board.js` with `charts.js` and `machines.js` (all labs), `floors.js` (the log), `sound.js` |
| One lab | `src/live/labs/<slug>/`: the machine, its picture, its words. [How to make one](HOWTO.md) |
| The text below | `src/content/labs/<slug>.mdx`, one chapter at a time |
| The checker | `tools/labs_check.mjs` |

## Rules

- The code on the page is the lab's own. The checker fails when a line shown is not in the lab's source.
- The picture works on the same bytes as the code. What the page says comes back after a crash is tested against the Rust code.
- A number is measured (machine, date, command) or it is not there.
- Sound is off until someone asks for it. Everything works with the keyboard and with reduced motion.
