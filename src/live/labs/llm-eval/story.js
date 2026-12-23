/* The four episodes, one for each version: the same two models and the same 100 questions. The models are toys
   (exam.js), everything that judges them is the lab's harness written again, and every mark, score and verdict here
   comes out of it. */
import { LETTERS, NOTHING, answers, best, dice, evaluate, fairChances, prompt, readLetter, removeLeaked, sums, split, toyModel, trainingText } from './exam.js';
import { AGREE, EMPTY, GONE, KNEW, RIGHT, WRONG } from './stage.js';

/* A really knows more (75 in 100 against 68), but often talks and likes the letter A. B has read 3 in 10 of the questions */
export const SHEET = sums(100, 173);
const coin = dice('leak 173');
export const LEAKED = SHEET.questions.filter(() => coin() < .3);
export const DOCUMENTS = trainingText(LEAKED), REWORDED = trainingText(LEAKED, true);
export const PEOPLE = [{ skill: .75, chatty: .2, likesA: 1.5, seed: 'a173' }, { skill: .68, seed: 'b173', seen: LEAKED }];
export const MODELS = PEOPLE.map((m) => toyModel(SHEET.questions, m));
export const RUNS = [0, 1, 2, 3].map((v) => evaluate(v, ...MODELS, SHEET, DOCUMENTS));

const Q = SHEET.questions, EX = SHEET.examples, [R0, R1, R2, R3] = RUNS, TEXTS = MODELS.map((m) => Q.map((q) => m.write(prompt(EX, q))));
const at = (l, x) => l.indexOf(x);
/* the question where A knows the answer and says it without a letter */
const SHY = Q.findIndex((q, i) => i > 4 && 'CD'.includes(q.answer) && !R0.marks[0][i] && R1.marks[0][i] && readLetter(TEXTS[0][i]) === null && R0.marks[1][i]);
const FIRST = Q.findIndex((q, i) => 'CD'.includes(q.answer) && R0.marks[0][i] && R0.marks[1][i] && TEXTS[0][i] !== TEXTS[1][i]);
/* the question where the habit of A leads to the wrong letter */
const HABIT = Q.findIndex((q) => { const raw = MODELS[0].chances(prompt(EX, q)), fair = fairChances(MODELS[0], EX, q); return best(raw) === 'A' && best(fair) !== 'A' && best(fair) === q.answer; });
const short = (q) => q.short, num = (run, m) => `${run.marks[m].filter(Boolean).length}`;
const knew = (m, i) => !R0.marks[m][i] && R1.marks[m][i] && readLetter(TEXTS[m][i]) === null;

/* the sheets: what each square shows */
const none = () => Array(100).fill(EMPTY);
const marked = (run, m) => run.marks[m].map((right, i) => (right ? RIGHT : run === R0 && knew(m, i) ? KNEW : WRONG));
const only = (i, run) => [0, 1].map((m) => none().map((c, k) => (k === i ? marked(run, m)[k] : c)));
function view(cells, { scores, needles = [null, null], bars = [null, null], hills = [null, null], mid = null, seen = [[], []], focus, head, turn = 0, pile = false, faint = false } = {}) {
  return {
    fields: [0, 1].map((m) => ({ name: `Model ${'AB'[m]}`, cells: cells[m], score: scores?.[m]?.[0] ?? '100 questions', short: scores?.[m]?.[1] ?? '', seen: Q.map((_, i) => seen[m].includes(i)), flip: turn })),
    mid, focus, head: head ?? 'Only you know: A is the better model', turn, scale: { needles, bars, hills, pile, faint },
  };
}
const scoreOf = (run) => [0, 1].map((m) => [`${num(run, m)} of ${run.marks[m].length} right`, num(run, m)]);
const pointer = (run) => [0, 1].map((m) => 100 * run.marks[m].filter(Boolean).length / run.marks[m].length);
const card = (i, more = {}) => ({ q: `${i + 1}. ${Q[i].text}`, short: `${i + 1}. ${short(Q[i])}`, choices: Q[i].choices, answer: at(LETTERS, Q[i].answer), ...more });
const says = (i, run, shown = [true, true]) => [0, 1].map((m) => ({ who: m, text: TEXTS[m][i], mark: run && shown[m] ? [run.marks[m][i] ? 'right' : knew(m, i) ? 'no letter: wrong' : 'wrong', !run.marks[m][i]] : null }));
const bars = (i, who, { habit = false, pick = null } = {}) => {
  const raw = MODELS[who].chances(prompt(EX, Q[i])), h = MODELS[who].chances(prompt(EX, NOTHING));
  return { who, vals: LETTERS.map((x) => raw[x]), habit: habit ? LETTERS.map((x) => h[x]) : null, pick: pick === null ? null : at(LETTERS, pick), max: Math.max(.5, ...LETTERS.map((x) => raw[x])) };
};
/* the same bars after the habit is divided out: the habit is then 1 for every letter */
const fairBars = (i, who) => { const f = fairChances(MODELS[who], EX, Q[i]); return { who, vals: LETTERS.map((x) => f[x]), habit: [1, 1, 1, 1], pick: at(LETTERS, best(f)), max: 1.6 }; };
const step = (say, at_, v, more = {}) => ({ say, at: at_, view: v, sound: 'step', key: false, ...more });

function v0() {
  const steps = [], k = SHY, cells = only(FIRST, R0), both = [marked(R0, 0), marked(R0, 1)], lead = R0.b.right - R0.a.right;
  const shy = [0, 1].map((m) => cells[m].map((c, i) => (i === k ? marked(R0, m)[i] : c)));
  steps.push(step('Ana has two models and an exam of 100 questions. **The shop will use the one with the higher score.**', ['v0-answers', 'for question in questions:'], view([none(), none()], { mid: { big: 'A or B?', sub: [['The shop takes one of them', 'The shop takes one']] } })));
  steps.push(step('Each model gets the question, and writes its answer.', ['v0-answers', 'text = model.write('], view([none(), none()], { mid: card(FIRST, { says: says(FIRST) }), focus: FIRST }), { sound: 'soft' }));
  steps.push(step('The harness looks for a letter in the text. Found, and right: **a white square.**', ['v0-read', 'found = form.search(line)', 'form.search'], view(cells, { mid: card(FIRST, { says: says(FIRST, R0), showAnswer: true }), focus: FIRST }), { sound: 'yes' }));
  steps.push(step(`Question ${k + 1}. A writes a whole sentence, and the sentence has the right number in it.`, ['v0-answers', 'text = model.write('], view(cells, { mid: card(k, { says: says(k) }), focus: k }), { sound: 'soft' }));
  steps.push(step('There is no letter to find. **v0 marks it wrong,** although A knew the answer.', ['v0-read', 'return None'], view(shy, { mid: card(k, { says: says(k, R0), showAnswer: true }), focus: k }), {
    sound: 'no', key: true, ask: { text: `The right choice is ${Q[k].answer}, which is ${Q[k].choices[at(LETTERS, Q[k].answer)]}. **What does v0 write down for A?**`, options: [['Right', true], ['Wrong', false]], truth: R0.marks[0][k] },
  }));
  const lost = Q.filter((_, i) => knew(0, i)).length;
  steps.push(step(`All 100. A dot marks a square where A knew the answer and wrote no letter. **There are ${lost}.**`, ['v0-check', 'return [letter == question.answer'], view(both, { scores: scoreOf(R0), needles: pointer(R0), turn: 1, mid: { big: `${lost}`, sub: [['squares with a dot:', 'with a dot:'], ['known, and no point', 'no point']] } }), { sound: 'hit', key: true }));
  steps.push(step(`B is ahead by ${lead}. **v0 says: take B.** The better model is A.`, ['better', 'return "a is better" if a > b', 'else "b is better"'], view(both, { scores: scoreOf(R0), needles: pointer(R0), turn: 1, mid: { big: 'take B', bad: true, sub: [['What v0 says', 'v0 says']] } }), { sound: 'no', key: true }));
  return { steps, end: { bad: true, say: '<b>The wrong model won.</b> A talks in sentences, and v0 only reads letters.', go: 'Next: v1, ask for the chances' } };
}

/* a second exam, of the same kind: new questions, and again some of them on the forum */
function another() {
  for (let seed = 1; ; seed++) {
    const sheet = sums(100, 1000 + seed), d = dice(`leak ${1000 + seed}`), leaked = sheet.questions.filter(() => d() < .3);
    const m = [toyModel(sheet.questions, { ...PEOPLE[0] }), toyModel(sheet.questions, { ...PEOPLE[1], seen: leaked })], run = evaluate(1, ...m, sheet);
    if (run.said === 'a') return { run, seed };
  }
}
export const SECOND = another().run;

function v1() {
  const steps = [], k = SHY, h = HABIT, both = [marked(R1, 0), marked(R1, 1)], old = [marked(R0, 0), marked(R0, 1)];
  const oldScores = scoreOf(R0), pick = best(fairChances(MODELS[0], EX, Q[k]));
  steps.push(step('v1 does not let the model write. It asks **how likely** each of the four letters comes next.', ['v1-habit', 'chances = model.chances(', 'model.chances'], view(old, { scores: oldScores, needles: pointer(R0), mid: card(k, { bars: bars(k, 0), note: 'The chances of model A', noteShort: 'Model A' }), focus: k })));
  steps.push(step('The tallest bar is the answer. **How the model would have said it does not matter.**', ['v1-habit', 'letters.append(max(fair', 'max(fair, key=fair.get)'], view(old.map((l, m) => l.map((c, i) => (i === k ? marked(R1, m)[i] : c))), { scores: oldScores, needles: pointer(R0), mid: card(k, { bars: bars(k, 0, { pick }), note: 'The chances of model A', noteShort: 'Model A', showAnswer: true }), focus: k }), { sound: 'yes' }));
  steps.push(step('But A likes the letter A. So v1 also asks a question that says nothing. **What comes back is habit.**', ['v1-habit', 'habit = model.chances(', 'NOTHING'], view(old, { scores: oldScores, needles: pointer(R0), mid: { q: 'The question is “N/A”, and so are all four choices.', short: 'Question: “N/A”', bars: { who: 0, vals: LETTERS.map((x) => MODELS[0].chances(prompt(EX, NOTHING))[x]), max: .5 }, note: 'The habit of model A', noteShort: 'Habit of A' } }), { sound: 'soft' }));
  steps.push(step(`Question ${h + 1}. The tallest bar is **A** again. The dashed boxes show how much of each bar is habit.`, ['v1-habit', 'chances = model.chances(', 'model.chances'], view(old, { scores: oldScores, needles: pointer(R0), mid: card(h, { bars: bars(h, 0, { habit: true }), note: 'Dashed: the habit', noteShort: 'Dashed: habit' }), focus: h }), { sound: 'soft' }));
  steps.push(step(`v1 divides every bar by its habit. Now all four start even, and the tallest one is **${Q[h].answer}.**`, ['v1-habit', 'fair = {x: chances[x] / habit[x]', 'chances[x] / habit[x]'], view(old.map((l, m) => l.map((c, i) => (i === h ? marked(R1, m)[i] : c))), { scores: oldScores, needles: pointer(R0), mid: card(h, { bars: fairBars(h, 0), note: 'Habit divided out', noteShort: 'Divided', showAnswer: true }), focus: h }), {
    key: true, sound: 'yes', ask: { text: 'A’s tallest bar is the letter A. The dashed boxes are its habit. **Which letter is its answer?**', options: [['A', 'A'], [Q[h].answer, Q[h].answer]], truth: best(fairChances(MODELS[0], EX, Q[h])) },
  }));
  steps.push(step(`All 100 again. Every lost square comes back. **A has ${R1.a.right} right, B has ${R1.b.right}.**`, ['v1-habit', 'for question in questions:'], view(both, { scores: scoreOf(R1), needles: pointer(R1), turn: 2 }), { sound: 'hit', key: true }));
  steps.push(step(`**v1 says: take B.** It is ${R1.b.right - R1.a.right} ahead, and one number looks very sure of itself.`, ['better', 'return "a is better" if a > b'], view(both, { scores: scoreOf(R1), needles: pointer(R1), turn: 2, mid: { big: 'take B', bad: true, sub: [['What v1 says', 'v1 says']] } })));
  const marks = [0, 1].map((m) => ({ [Math.round(100 * R1.marks[m].filter(Boolean).length / 100)]: 1 }));
  steps.push(step('Ana writes 100 **new** questions of the same kind, and the same two models take this exam too.', ['v1-habit', 'for question in questions:'], view([none(), none()], { hills: marks, turn: 3, mid: { big: 'Exam 2', sub: [['100 new questions', 'new questions']] } }), { sound: 'soft' }));
  const next = [marked(SECOND, 0), marked(SECOND, 1)];
  steps.push(step(`Now A has ${SECOND.a.right} and B has ${SECOND.b.right}. **Another exam, another winner.**`, ['better', 'return "a is better" if a > b', '"a is better"'], view(next, { scores: scoreOf(SECOND), needles: pointer(SECOND), hills: marks, turn: 4, mid: { big: 'take A', sub: [['v1 on the second exam', 'exam 2']] } }), { sound: 'no', key: true }));
  return { steps, end: { bad: true, say: '<b>One number looks certain, and it is not.</b> Other questions give another score.', go: 'Next: v2, error bars' } };
}

/* many exams of the same kind: the scores of each, for the two hills */
export function hillsOf(exams = 120) {
  const hills = [{}, {}];
  for (let e = 0; e < exams; e++) {
    const sheet = sums(100, 2000 + e), d = dice(`leak ${2000 + e}`), leaked = sheet.questions.filter(() => d() < .3);
    const m = [toyModel(sheet.questions, PEOPLE[0]), toyModel(sheet.questions, { ...PEOPLE[1], seen: leaked })];
    m.forEach((model, i) => { const right = answers(1, model, sheet.questions, sheet.examples).filter((x, k) => x === sheet.questions[k].answer).length; hills[i][right] = (hills[i][right] || 0) + 1; });
  }
  return hills;
}
let HILLS = null;

function v2() {
  HILLS ||= hillsOf();
  const steps = [], both = [marked(R1, 0), marked(R1, 1)], sc = scoreOf(R2), p = pointer(R2), bars_ = [R2.a, R2.b].map((s) => [100 * s.low, 100 * s.high]);
  const gap = R2.gap, own = [0, 1].map((m) => R2.marks[m].map((x, i) => (x && !R2.marks[1 - m][i] ? i : -1)).filter((i) => i >= 0));
  const faded = [0, 1].map((m) => both[m].map((c, i) => (own[m].includes(i) ? c : AGREE))), pct = (x) => Math.round(100 * x);
  steps.push(step(`B is ${R1.b.right - R1.a.right} ahead. **v2 first asks how much of that is luck.**`, ['v2-compare', 'gaps = [int(y) - int(x)'], view(both, { scores: sc, needles: p, mid: { big: `B +${R1.b.right - R1.a.right}`, bigShort: `+${R1.b.right - R1.a.right}`, sub: [['Is it luck?', 'luck?']] } })));
  steps.push(step('If Ana could give 120 exams, the marks would pile up like this. **Two hills, and they overlap.**', ['v2-draw', 'for _ in range(draws):'], view(both, { scores: sc, needles: p, hills: HILLS, pile: true }), { key: true, sound: 'hit' }));
  steps.push(step('She has only one exam. v2 works out from it how wide such a hill is: **the error bar.**', ['v2-wilson', 'half =', 'half'], view(both, { scores: sc, needles: p, bars: bars_, hills: HILLS, faint: true })));
  steps.push(step(`A lies between ${pct(R2.a.low)} and ${pct(R2.a.high)}, B between ${pct(R2.b.low)} and ${pct(R2.b.high)}. But **both answered the same questions.**`, ['v2-wilson', 'return max(0.0'], view(both, { scores: sc, needles: p, bars: bars_ }), { sound: 'soft' }));
  steps.push(step('Where both are right, or both wrong, nothing speaks for one of them. **Those squares fade out.**', ['v2-compare', 'gaps = [int(y) - int(x)', 'int(y) - int(x)'], view(faded, { scores: sc, needles: p }), { key: true, sound: 'soft' }));
  steps.push(step('Only the squares where the two differ are left. They go onto a pair of scales.', ['v2-compare', 'gaps = [int(y) - int(x)'], view(faded, { scores: sc, needles: p, mid: { scales: [gap.onlyA, gap.onlyB], own, title: 'Where they differ', titleShort: 'They differ' } }), { sound: 'ride' }));
  const behind = gap.means.filter((m) => m <= 0).length, drawn = (more) => ({ draws: { means: gap.means, ...more } });
  steps.push(step(`v2 draws the 100 questions again, 2,000 times. **In ${behind.toLocaleString('en-US')} of those, B is not ahead.**`, ['v2-draw', 'again = dice.choice(', 'dice.choice'], view(faded, { scores: sc, needles: p, mid: { ...drawn(), title: '2,000 new draws', titleShort: '2,000 draws' } }), {
    key: true, sound: 'no', ask: { text: `Only B is right on ${gap.onlyB} questions, only A on ${gap.onlyA}. **Is B the better model?**`, options: [['Yes', 'b'], ['Nobody can tell', 'tie']], truth: R2.said },
  }));
  const zero = (100 * gap.low).toFixed(0), up = (100 * gap.high).toFixed(0);
  steps.push(step(`The lead of B lies somewhere between ${zero} and +${up} in 100. **Zero is inside,** so it can be luck.`, ['v2-judge', 'if gap.low <= 0 <= gap.high:', '<= 0 <='], view(both, { scores: sc, needles: p, bars: bars_, mid: { ...drawn({ low: gap.low, high: gap.high }), title: 'v2 says: cannot tell', titleShort: 'Cannot tell' } })));
  return { steps, end: { bad: true, say: '<b>Honest about luck.</b> But error bars know only luck, and B has seen questions before.', go: 'Next: v3, throw those out' } };
}

function v3() {
  const steps = [], both = [marked(R1, 0), marked(R1, 1)], sc = scoreOf(R2), p = pointer(R2), gone = R3.gone.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
  const k = gone[0], doc = DOCUMENTS[LEAKED.indexOf(Q[k])], words = doc.split(' '), from = 4, shadow = (l) => [l, l], after = [marked(R1, 0), marked(R1, 1)].map((l) => l.map((c, i) => (R3.gone[i] ? GONE : c)));
  const forum = (run, title, text = doc) => ({ doc: text, run, title, titleShort: 'Forum' });
  steps.push(step('Ana finds a forum page in the training text of B. **It holds questions of this exam.**', ['v3-remove', 'for question in questions:'], view(both, { scores: sc, needles: p, mid: forum(null, 'A page B was trained on') }), { sound: 'off', key: true }));
  steps.push(step('v3 looks for any **13 words in a row.** Capital letters and commas do not count.', ['v3-split', 'return re.findall(', 'text.lower()'], view(both, { scores: sc, needles: p, mid: forum([from, 13], '13 words in a row'), focus: k })));
  steps.push(step(`Found. **Square ${k + 1} gets a shadow:** B has read this question before.`, ['v3-remove', 'if index[size].isdisjoint(', 'isdisjoint'], view(both, { scores: sc, needles: p, mid: forum([from, 13], 'Found'), focus: k, seen: shadow([k]) }), { sound: 'hit' }));
  steps.push(step(`It looks for all 100. **${gone.length} of them stand on the forum.**`, ['v3-remove', 'for question in questions:'], view(both, { scores: sc, needles: p, seen: shadow(gone) }), { sound: 'soft' }));
  const lead = R2.b.right - R2.a.right, now = R3.a.share - R3.b.share;
  steps.push(step('They go out **for both models.** Otherwise the two would answer different exams.', ['v3-switch', 'questions = remove_leaked(', 'remove_leaked'], view(after, { scores: scoreOf(R3), needles: pointer(R3), turn: 0 }), {
    key: true, sound: 'no', ask: { text: `B leads by ${lead}. ${gone.length} questions that B had read go out. **What is left of its lead?**`, options: [['All of it', 'b'], ['Half of it', 'half'], ['Nothing, A is ahead', 'a']], truth: now > 0 ? 'a' : 'b' },
  }));
  steps.push(step(`A is ahead now. With ${R3.a.count} questions that can still be luck, so v3 says **cannot tell.**`, ['v2-judge', 'return "cannot tell"'], view(after, { scores: scoreOf(R3), needles: pointer(R3), bars: [R3.a, R3.b].map((s) => [100 * s.low, 100 * s.high]), mid: { big: 'cannot tell', bigShort: '?', sub: [['What v3 says', 'v3 says']] } }), { sound: 'soft' }));
  const other = REWORDED[LEAKED.indexOf(Q[k])], again = removeLeaked(Q, REWORDED);
  steps.push(step('One thing v3 cannot do. Say the forum had **other words** for the same question: nothing matches.', ['v3-remove', 'clean.append(question)'], view(both, { scores: sc, needles: p, mid: forum(null, `${100 - again.length} of 100 found`, other) }), { sound: 'off', key: true }));
  return { steps, end: { bad: false, say: '<b>That is a whole harness.</b> It reads, asks, doubts and cleans. Now break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];