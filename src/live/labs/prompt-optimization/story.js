/* The four episodes of the page, one for each version. Every card, lamp, dot and score comes out of shop.js with seed 0,
   the same shop as in the terminal. Only the sentences are written here. */
import { FEW, INSTRUCTION, answer, bestOf, copies, createRandom, honestSearch, marks, optimize, quick, search, shop, share, toyLlm, winner } from './shop.js';
import { chart, percent, scene, ticketLine } from './scene.js';

const data = shop(0), truth = quick(data, 'hidden'), nina = data.validation[0], five = data.validation.slice(0, FEW);
const places = (prompt) => prompt.demos.map((d) => data.pool.indexOf(d));
const promptOf = (set) => ({ instruction: INSTRUCTION, demos: set.map((i) => data.pool[i]) });
const says = (set, ticket = nina) => answer(toyLlm, promptOf(set), ticket.ticket);
const asks = (set, more, ticket = nina, who = 'Nina') => ({ k: ticket.ticket, ...ticketLine(who, ticket), ...(set ? { says: says(set, ticket), right: says(set, ticket) === ticket.team } : {}), ...more });
const lamps = (k, list, more) => ({ k, list, n: list.length, words: list.length > 10 ? undefined : five.map((e) => e.topic), ...more });
const none = [null, null, null, null, null];
const of = (history) => history.map((t) => truth.score(places(t.prompt)));
const times = (v) => `${percent(v)}`;

function teller() {
  const steps = [];
  const step = (say, at, view, { sound = 'step', key = false, ask } = {}) => steps.push({ say, at, view: scene({ data, ...view }), sound, key, ask });
  return { steps, step };
}

function v0() {
  const { steps, step } = teller(), set = [], got = marks(toyLlm, promptOf(set), five), mine = share(got), really = truth.score(set), wrong = says(set);
  const dot = chart([{ score: mine }], { slots: 1 });
  const side = { teams: 'side' }, sent = { ...side, got: wrong };
  step('**Nina** wants money back for a blanket. A model has to send her message to one of four teams.', null, { teams: 'front', ticket: asks(null) }, { key: true, sound: 'soft' });
  step('**Tom** writes a **prompt**: the text that the model reads. So far it is one instruction, with her ticket under it.', ['v0-text', 'parts = [self.instruction]'], { ...side, ticket: asks(null), sends: [{ k: 'r1', from: 'sheet', ms: 800 }] }, { sound: 'ride' });
  step(`It says **${wrong}**. In this shop a refund goes to **returns**, and nothing on the sheet says so.`, ['v0-text', 'parts.append(f"Ticket: {ticket}'], { ...sent, want: nina.team, ticket: asks(set) }, { sound: 'no', key: true, ask: { text: 'Nina asks about a refund. **Which team will the model name?**', options: [['returns', 'returns'], ['billing', 'billing'], ['account', 'account']], truth: wrong } });
  step('Tom tries the prompt on five tickets whose team he knows. A white lamp is right, a red one is wrong.', ['v0-score', 'said = answer('], { ...sent, want: nina.team, ticket: asks(set), lamps: lamps('v0', got) });
  step(`${got.filter(Boolean).length} of 5 is right, so this prompt scores **${times(mine)}**. It is the first dot on Tom's board.`, ['v0-score', 'return right / len(examples)'], { ...sent, want: nina.team, lamps: lamps('v0', got), ticket: asks(set), field: dot });
  step(`Five tickets say little. On **1,000** new ones it is right ${times(really)} times in 100. A real shop can't see this.`, ['v0-score', 'def score('], { ...sent, want: nina.team, lamps: lamps('v0', got), ticket: asks(set), field: { ...dot, real: [really] }, legend: [[`It says ${times(mine)}`, `Says ${times(mine)}`, 'says'], [`Really ${times(really)}`, `Real ${times(really)}`, 'real']] }, { key: true, sound: 'soft' });
  return { steps, end: { say: "<b>The model can't know the rules of this shop.</b> Nina's refund goes to billing, every time.", go: 'Next: v1, show examples', bad: true } };
}

function v1() {
  const { steps, step } = teller(), set = [0, 1, 2, 3, 4], got = marks(toyLlm, promptOf(set), five), mine = share(got), really = truth.score(set), right = got.filter(Boolean).length;
  const customs = five.find((e) => e.topic === 'customs'), copied = copies(data, set, customs.ticket), refund = data.pool.findIndex((e) => e.topic === 'refund'), dot = chart([{ score: mine }], { slots: 1 });
  step('Tom has **20 old tickets**, each with the team it belonged to. Nina still waits at billing.', null, { ticket: asks([]) }, { sound: 'soft' });
  step('He takes the **first five** and puts them on the sheet, above the new ticket. Nothing is trained.', ['v1-first', 'return Prompt('], { sheet: set, ticket: asks(null) }, { key: true, sound: 'ride' });
  step("This ticket shares words with a card on the sheet, so the model copies that card's team. Right.", ['v1-copy', 'shared = len('], { sheet: set, focus: [copied], ticket: asks(set, {}, customs, 'Ben') });
  step(`${right} of 5. Both refunds and the voucher are still wrong: **no card on the sheet is about them**.`, ['v1-copy', 'return best'], { sheet: set, ticket: asks(set), lamps: lamps('v1', got) }, { sound: 'no', key: true, ask: { text: 'Five examples are on the sheet now. **How many of the five test tickets does the model get right?**', options: [['All 5', 5], ['4 of 5', 4], ['2 of 5', 2]], truth: right } });
  step('The card that could have told it about refunds lies in the pile. The first five are there by accident.', ['v1-first', 'return Prompt('], { sheet: set, ticket: asks(set), lamps: lamps('v1', got), marks: [{ k: 'm', to: `c${refund}`, text: 'refund', side: 'top' }], focus: [refund] });
  step(`Tom would say **${times(mine)}**. On 1,000 new tickets it is **${times(really)}**. Better than v0, and still far from good.`, ['v1-first', 'def first_demos('], { sheet: set, ticket: asks(set), lamps: lamps('v1', got), field: { ...dot, real: [really] }, legend: [[`It says ${times(mine)}`, `Says ${times(mine)}`, 'says'], [`Really ${times(really)}`, `Real ${times(really)}`, 'real']] }, { key: true, sound: 'soft' });
  return { steps, end: { say: "<b>Examples teach the model the rules.</b> But which five? Tom's were picked by accident.", go: 'Next: v2, try many', bad: true } };
}

/* ten prompts that are all right in 75 of 100 cases, each on five tickets: dice alone decide the scores */
function equals(seed) { const dice = createRandom(seed); return Array.from({ length: 10 }, () => ({ score: Array.from({ length: 5 }, () => dice.random() < .75).filter(Boolean).length / 5 })); }

function v2() {
  const { steps, step } = teller(), few = five, run = search(toyLlm, data.pool, few, 100, createRandom(0)), ten = run.slice(0, 10), best = winner(ten), at = ten.indexOf(best), mine = best.score;
  const set = (i) => places(run[i].prompt), real = of(run), won = places(best.prompt), luck = bestOf(10, 5, .75), same = equals(4);
  const board = (n, now, more = {}) => chart(run.slice(0, n), { slots: 10, now, ...more });
  step('Tom stops picking by hand. He will try **ten prompts** with five cards each, and keep the best one.', ['v2-search', 'for _ in range(trials):'], { ticket: asks([]), field: board(0) }, { sound: 'soft' });
  step('**Trial 1.** Five cards are drawn by chance and fly onto the sheet.', ['v2-search', 'demos=tuple('], { sheet: set(0), lamps: lamps('t0', none), ticket: asks(null), field: board(0) }, { sound: 'ride' });
  step(`Five test tickets, five lamps. ${run[0].right.filter(Boolean).length} are white, so this prompt gets **${times(run[0].score)}**.`, ['v2-search', 'result = score('], { sheet: set(0), lamps: lamps('t0', run[0].right), ticket: asks(set(0)), field: board(1, 0) });
  step(`**Trial 2** draws other cards and gets ${times(run[1].score)}. The white line is the best score so far. It can only climb.`, ['v2-search', 'history.append('], { sheet: set(1), lamps: lamps('t1', run[1].right), ticket: asks(set(1)), field: board(2, 1) }, { key: true });
  step(`Trials 3 to 7 go by. The seventh reaches **${times(run[6].score)}**, and the line climbs.`, ['v2-search', 'history.append('], { sheet: set(6), lamps: lamps('t6', run[6].right, { pace: 70 }), ticket: asks(set(6)), field: board(7, 6, { from: 2 }) }, { sound: 'soft' });
  step(`**Trial ${at + 1}:** all five lamps are white. The prompt scores **${times(mine)}**, and Nina's refund goes to returns.`, ['v2-search', 'result = score('], { sheet: won, lamps: lamps('t7', best.right), ticket: asks(won), field: board(at + 1, at) }, { key: true, sound: 'hit' });
  step(`Two more trials get less. Tom keeps trial ${at + 1} and writes down its score: **${times(mine)}**.`, ['v2-win', 'return max('], { sheet: won, stone: true, lamps: lamps('t7', best.right), ticket: asks(won), field: board(10, -1) });
  step(`**${times(luck)}** on average, though all ten are the same. On five tickets, one of ten is nearly sure to be lucky.`, ['v2-luck', 'average += k / examples'], { faded: true, note: 'Ten equal prompts, each right in 75 of 100', noteShort: '10 equal prompts', field: { ...chart(same, { slots: 10, line: .75, title: 'Ten equal prompts' }), short: 'Equals', real: undefined } }, { key: true, ask: { text: 'Ten prompts, each right in 75 of 100 cases. Five tickets for each, the best wins. **What is its score on average?**', options: [['75 of 100', 75], ['85 of 100', 85], ['99 of 100', 99]], truth: percent(luck) } });
  step(`Tom's winner on 1,000 new tickets: **${times(truth.score(won))}**, not ${times(mine)}. The red part between the two lines is luck.`, ['v2-win', 'def winner('], { sheet: won, stone: true, ticket: asks(won), lamps: lamps('t7', best.right), field: board(10, -1, { truth: real }), legend: [[`It says ${times(mine)}`, `Says ${times(mine)}`, 'says'], [`Really ${times(truth.score(won))}`, `Real ${times(truth.score(won))}`, 'real', true]] }, { key: true, sound: 'no' });
  const many = winner(run);
  step(`100 trials instead of 10: the same winner, the same ${times(many.score)}. More searching can't add what was never there.`, ['v2-search', 'for _ in range(trials):'], { sheet: places(many.prompt), stone: true, ticket: asks(places(many.prompt)), field: chart(run, { slots: 100, truth: real }), legend: [[`It says ${times(many.score)}`, `Says ${times(many.score)}`, 'says'], [`Really ${times(truth.score(places(many.prompt)))}`, `Real ${times(truth.score(places(many.prompt)))}`, 'real', true]] }, { sound: 'soft' });
  return { steps, end: { say: `<b>The winner was picked because its score was high.</b> Some of that score was luck.`, go: 'Next: v3, honest score', bad: true } };
}

function v3() {
  const { steps, step } = teller(), report = honestSearch(toyLlm, data, 20, createRandom(0)), run = report.history, won = places(report.prompt), at = run.findIndex((t) => t.score === report.chosenWith), real = of(run), calls = optimize(3, toyLlm, data, { trials: 20 }).calls;
  const set = (i) => places(run[i].prompt), count = (t) => t.right.filter(Boolean).length, n = data.validation.length, sealed = { name: '100 sealed tickets', short: '100 sealed' };
  const many = (k, t, pace = 22) => lamps(k, t ? t.right : Array(n).fill(null), { words: undefined, pace }), board = (m, now, more = {}) => chart(run.slice(0, m), { slots: run.length, now, ...more });
  const all = board(run.length, -1), open = { ...sealed, open: true, value: times(report.score) };
  step(`Same shop, same cards. Now each trial answers **${n} tickets**, not five.`, ['v3-search', 'history += search('], { ticket: asks([]), lamps: many('a'), field: board(0) }, { sound: 'soft' });
  step(`Tom also seals **${data.test.length} other tickets** in an envelope. No trial may see them, and their calls are put aside.`, ['v3-search', 'limited = Limited('], { ticket: asks([]), lamps: many('a'), field: board(0), env: sealed }, { key: true, sound: 'step' });
  step(`Trial 1 gets ${count(run[0])} of ${n} right: **${times(run[0].score)}**.`, ['v3-search', 'history += search('], { sheet: set(0), ticket: asks(set(0)), lamps: many('t0', run[0]), field: board(1, 0), env: sealed });
  step(`${at} trials in, the best is only ${times(Math.max(...run.slice(0, at).map((t) => t.score)))}. With ${n} tickets it is hard for a prompt to be lucky.`, ['v3-search', 'for _ in range(trials):'], { sheet: set(at - 1), ticket: asks(set(at - 1)), lamps: many(`t${at - 1}`, run[at - 1], 8), field: board(at, at - 1), env: sealed }, { sound: 'soft' });
  step(`Trial ${at + 1} gets ${count(run[at])} of ${n} right. That is a new best, far above the others.`, ['v3-search', 'history += search('], { sheet: won, ticket: asks(won), lamps: many(`t${at}`, run[at]), field: board(at + 1, at), env: sealed }, { key: true, sound: 'hit' });
  step(`${run.length} trials are done. Tom keeps the best prompt and takes the envelope in his hand.`, ['v3-test', 'best: Trial = winner(history)'], { sheet: won, stone: true, ticket: asks(won), lamps: many(`t${at}`, run[at]), field: all, env: { ...sealed, name: 'Open it once' } });
  step(`**${times(report.score)}**, almost what the choice said. These tickets had no part in the choice, so no luck is in them.`, ['v3-test', 'fresh = score('], { sheet: won, stone: true, ticket: asks(won), lamps: many(`t${at}`, run[at]), field: all, env: open, legend: [[`Envelope ${times(report.score)}`, `Env. ${times(report.score)}`, 'says']] }, { key: true, sound: 'yes', ask: { text: `The winner got ${count(run[at])} of ${n} in the choice, ${times(report.chosenWith)} of 100. **What does the envelope say?**`, options: [['100 of 100', 100], [`${times(report.score)} of 100`, percent(report.score)], ['55 of 100', 55]], truth: percent(report.score) } });
  const line = chart(run, { slots: run.length, truth: real });
  step(`On 1,000 new tickets: **${times(truth.score(won))}**. v2 promised 100 and gave 74. This promises ${times(report.score)} and keeps it.`, ['v3-test', 'return Report('], { sheet: won, stone: true, ticket: asks(won), lamps: many(`t${at}`, run[at]), field: line, env: open, legend: [[`Envelope ${times(report.score)}`, `Env. ${times(report.score)}`, 'says'], [`Really ${times(truth.score(won))}`, `Real ${times(truth.score(won))}`, 'real']] }, { sound: 'soft' });
  step('The envelope is good for one look. Change the prompt after it, and these tickets have joined the choice.', null, { sheet: won, stone: true, ticket: asks(won), field: line, env: { ...open, broken: true, name: 'Used up', short: 'Used up' }, legend: [[`Envelope ${times(report.score)}`, `Env. ${times(report.score)}`, 'says'], [`Really ${times(truth.score(won))}`, `Real ${times(truth.score(won))}`, 'real']] }, { key: true, sound: 'off' });
  return { steps, calls, end: { say: "<b>An honest score, and a better prompt.</b> Tomorrow's new rules are still not in it." } };
}

export const stories = [v0, v1, v2, v3];
