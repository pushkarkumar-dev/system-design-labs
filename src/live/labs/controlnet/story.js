/* The four episodes, one for each version. Mira draws where a shape should be, Ravi draws where the floor is.
   Every picture is painted by the model of model.js when the step is shown, and every answer to a question comes out of
   that painting. */
import { DRAWN, RUN, STEPS, changed, floorAt, floorDrawing, onLines, outlineAfter, sample } from './model.js';
import { scene } from './scene.js';

const MIRA = DRAWN.box, TENT = DRAWN.tent, FLOOR = 9;      // Ravi's floor begins in row 9 of 16
const copy = (which, more = {}) => ({ who: 'mira', which, joins: true, read: true, scale: 1, ...more });
const ravi = (more = {}) => ({ who: 'ravi', which: 'depth', joins: true, read: true, scale: 1, ...more });

/* what the model is told: the drawings that have a copy */
const parts = (copies, drawing, floor) => copies.filter((c) => c.joins).map((c) => ({ which: c.which, scale: c.scale, drawing: c.who === 'ravi' ? floorDrawing(floor) : drawing.bits }));

/* one picture of the story: the drawing, the copies, and the model after `step` of its 20 steps */
function paint({ copies = [], drawing = MIRA, floor = null, seed = 0, word = 0, step = 0, mark = false, floorMark = false, says, more, focus, note, lost = false }) {
  const run = sample({ word, seed, parts: parts(copies, drawing, floor ?? FLOOR) });
  const picture = run.at(step), done = step === STEPS, ok = mark && done ? onLines(picture, drawing, word) : undefined;
  return (room) => scene(room, {
    sheet: { bits: drawing.bits },
    floor: floor === null ? null : { bits: floorDrawing(floor), lost, note: lost ? (room.narrow ? 'not read' : 'nothing reads it') : undefined },
    copies, step, picture, word, look: step ? run.look(step) : null, focus,
    lines: done && mark ? drawing.bits : null,
    floorRow: done && floorMark ? floor : undefined,
    verdict: ok,
    says: says ?? (done && mark ? (ok ? (room.narrow ? 'on her lines' : 'on Mira’s lines') : (room.narrow ? 'off her lines' : 'not on Mira’s lines')) : step ? `step ${step} of ${STEPS}` : 'pure noise'),
    more: room.narrow ? undefined : more,
  });
}

/* a step: what is said, and the picture, which is painted when it is first shown */
const step = (say, look, more = {}) => ({
  say, at: null, sound: 'step', ...more,
  get view() { return (this.made ??= paint(look)); },
});
const last = (copies, more = {}) => sample({ seed: 0, parts: parts(copies, MIRA, FLOOR), ...more }).picture;

function v0() {
  return {
    steps: [
      step('Mira drew a box, top left. She asks a picture model for a **red** shape, exactly there.', { focus: 'sheet' }, { sound: 'soft', key: true }),
      step('The model is told one word, red. It starts from a picture of **pure noise**.', { focus: 'picture' }, { at: ['v0-guess', 'clue = base.clue', 'word'], sound: 'soft' }),
      step('The model says which part of the picture is noise. A little of that is taken away.', { step: 5 }, { at: ['v0-draw', 'guess = guess_noise', 'guess_noise'] }),
      step('And again, twenty times in all. Something is coming.', { step: 11 }, { at: ['v0-draw', 'x = left.sqrt()'] }),
      step('**Chance chose the place.** Nothing leads from her drawing into the model.', { step: STEPS, mark: true }, {
        at: ['v0-guess', 'bridges = base.encoder', 'x'], sound: 'no', key: true,
        ask: { text: 'Only the word goes into the model. **Where will the red shape be?**', options: [['In Mira’s box', true], ['Somewhere else', false]], truth: onLines(last([]), MIRA, 0) },
      }),
      step('Other noise at the start, and the shape lands somewhere else.', { step: STEPS, mark: true, seed: 1 }, { at: ['v0-draw', 'x = noise', 'noise'], sound: 'no', key: true }),
    ],
    end: { say: '<b>The drawing is not read.</b> The word says what. Nothing says where.', go: 'Next: v1, a copy reads it', bad: true },
  };
}

function v1() {
  const c = copy('random'), ruined = () => {
    const p = last([c]);
    if (onLines(p, MIRA, 0)) return 1;
    return changed(p, last([])) === 0 ? 0 : 2;
  };
  return {
    steps: [
      step('To read her drawing, the left half of the model is **copied**. It is called the encoder.', { copies: [copy('random', { joins: false, read: false, inside: true })] }, { at: ['v1-copy', 'deepcopy', 'deepcopy'], sound: 'soft', key: true }),
      step('The copy starts with the same numbers, so it already knows how to look at pictures.', { copies: [copy('random', { joins: false })], focus: 'copy0' }, { at: ['v1-copy', 'self.read = conv'], sound: 'ride' }),
      step('Three **joins** lead into the model. A new layer starts with random numbers. These too.', { copies: [c], focus: 'joins' }, { at: ['v1-copy', 'nn.Conv2d(width', 'nn.Conv2d'], key: true }),
      step('**Ruined.** Noise pours through the joins into a model that was good.', { copies: [c], step: STEPS, mark: true }, {
        at: ['v1-guess', 'bridges = [h + more', 'h + more'], sound: 'no', key: true,
        ask: { text: 'Nothing is trained yet. **What does Mira get now?**', options: [['The same picture as before', 0], ['A shape in her box', 1], ['A ruined picture', 2]], truth: ruined() },
      }),
      step('Look at the pipes from the joins: **as thick** as the model’s own, and nothing in them is learned.', { copies: [c], step: STEPS, mark: true, focus: 'joins' }, { at: ['v1-guess', 'extra = control(', 'extra'], sound: 'off' }),
    ],
    end: { say: '<b>Worse than no copy at all.</b> And the training has not even begun.', go: 'Next: v2, joins of zeros', bad: true },
  };
}

function v2() {
  const [first, far] = Object.keys(RUN.snapshots).map(Number);
  const zero = copy('zero'), at = (steps) => copy(outlineAfter(steps)), done = copy('outline'), much = (n) => n.toLocaleString('en-US');
  const moved = () => changed(last([zero]), last([]));
  return {
    steps: [
      step('The same copy. This time every number in the joins starts at **zero**.', { copies: [zero], focus: 'joins' }, { at: ['v2-zero', 'nn.init.zeros_(weight)', 'zeros_'], sound: 'soft', key: true }),
      step('**Not one pixel.** Zero times anything is zero, so nothing comes through the joins.', { copies: [zero], step: STEPS, says: '0 pixels changed', focus: 'picture' }, {
        at: ['v2-zero', 'for weight in new', 'new'], sound: 'yes', key: true,
        ask: { text: 'Nothing is trained yet, and Mira’s drawing goes in. **What changes in the picture?**', options: [['Not one pixel', 0], ['The shape moves a little', 1], ['It is ruined', 2]], truth: moved() === 0 ? 0 : moved() < 120 ? 1 : 2 },
      }),
      step('Now the training. A noisy picture, with its drawing beside it: which noise was mixed in?', { copies: [zero], focus: 'sheet' }, { at: ['v2-train', 'loss = F.mse_loss', 'mse_loss'], sound: 'soft' }),
      step(`**After ${much(first)} steps** numbers stand in the joins, and a little flows.`, { copies: [at(first)], step: STEPS, mark: true, focus: 'joins' }, { at: ['v2-train', 'optimizer.step()', 'step()'], key: true }),
      step(`After ${much(far)} steps it is on her lines. The model itself has not moved by one number.`, { copies: [at(far)], step: STEPS, mark: true }, { at: ['v2-train', 'loss.backward()'], sound: 'ride' }),
      step(`**After ${much(RUN.steps)} steps** the red shape is where Mira drew it.`, { copies: [done], step: STEPS, mark: true }, { at: ['v2-train', 'optimizer.step()', 'optimizer'], sound: 'hit', key: true }),
      step('Other noise, the word blue. A blue shape, on the same lines.', { copies: [done], step: STEPS, mark: true, seed: 3, word: 2 }, { at: ['v2-train', 'x = add_noise', 'noise'], sound: 'yes' }),
      step('Now Ravi draws how near the floor is. No copy reads that, so chance sets the floor.', { copies: [done], step: STEPS, floor: FLOOR, lost: true, floorMark: true, says: 'floor not as drawn', focus: 'floor' }, { sound: 'no', key: true }),
    ],
    end: { say: '<b>Her drawing is followed.</b> A second kind of drawing has no reader.', go: 'Next: v3, a second copy', bad: false },
  };
}

function v3() {
  const two = [copy('outline'), ravi()], off = [copy('outline'), ravi({ scale: 0 })];
  const both = () => {
    const p = last(two);
    return onLines(p, MIRA, 0) && floorAt(p, FLOOR) ? 0 : onLines(p, MIRA, 0) ? 2 : 1;
  };
  const view = (copies, more = {}) => ({ copies, floor: FLOOR, step: STEPS, mark: true, floorMark: true, says: more.says, ...more });
  return {
    steps: [
      step('Ravi’s drawing says how near each dot of the floor is. **Bright is near.**', { copies: [copy('outline')], floor: FLOOR, lost: true, focus: 'floor' }, { sound: 'soft' }),
      step('A **second copy** was trained on floor drawings, alone. It never met Mira’s.', { copies: two, floor: FLOOR, focus: 'copy1' }, { at: ['v3-add', 'for control, drawing, scale', 'control'], sound: 'ride', key: true }),
      step('**Both are followed.** What the two copies say is added into the same three pipes.', view(two, { says: 'shape and floor as drawn' }), {
        at: ['v3-add', 'h + scale * more', '+ scale * more'], sound: 'hit', key: true,
        ask: { text: 'The two copies never met, and now both speak at once. **What happens?**', options: [['Both drawings are followed', 0], ['The shape breaks', 1], ['Only Mira’s counts', 2]], truth: both() },
      }),
      step('A **scale** says how much a copy counts. Ravi’s at 0: chance sets the floor again.', view(off, { says: 'Ravi’s scale 0', focus: 'floor' }), { at: ['v3-add', 'h + scale * more', 'scale'], sound: 'off', key: true }),
      step('Ravi back at 1, and Mira draws a tent. Each drawing keeps its place.', view(two, { drawing: TENT, seed: 2, says: 'shape and floor as drawn' }), { at: ['v3-add', 'bridges = ['], sound: 'yes' }),
    ],
    end: { say: '<b>Two drawings, each in its place.</b> Each kind of drawing has its own copy.', go: null, bad: false },
  };
}

export const stories = [v0, v1, v2, v3];
