/* The four episodes of the page, one for each version. Four friends plan where to meet, and the room of room.js carries their
   messages, so what a phone shows is what the rules of the code give it. The way of a message and the time a line needs are
   settings, and so is the small size of the tubes and of the shelf. */
import { createRoom } from './room.js';
import { PEOPLE, look, photo } from './scene.js';

/* one episode: step() writes down a sentence, a line of code and the picture after it */
function episode(version, settings = {}) {
  const w = createRoom({ version, up: .8, hop: version ? 0 : .5, take: .25, down: .9, ...settings }), steps = [];
  for (const user of PEOPLE) w.enter(user);
  w.tick(20); w.take();
  const t0 = w.t, has = (user, text) => w.phone(user).chat.some((e) => e.event === 'message' && e.text === text), all = (users, text) => users.every((u) => has(u, text));
  /* the friends have agreed on the park before the story begins */
  w.say('Ann', 'park'); w.until(() => all(PEOPLE, 'park')); w.tick(3); w.take();
  const step = (say, at, { ask, sound = 'step', key = false, change = (x) => x, ...more } = {}) => {
    const shot = change({ ...photo(w), t0 }); steps.push({ say, at, view: (room) => look(shot, room, more), ask, sound, key });
  };
  return { w, steps, step, has, all };
}
const lineOf = (w, user) => w.phone(user).line;

function v0() {
  const { w, steps, step, has, all } = episode(0), S = 'v0-say', T = 'v0-tell';
  step('Four friends want to meet. Where? They will change their mind all the time. Right now it is the park.', null, { gold: 'phone:Ann' });
  w.say('Ann', 'lake'); w.tick(.25); step('Ann wants to meet at the lake. All four have to hear it.', [S, 'tell(chat.Message', 'tell('], { sound: 'ride', key: true });
  w.until(() => w.cart?.line.user === 'Ann' && lineOf(w, 'Ann').hand === null && !w.flights.length, 3); w.until(() => !!w.cart, 3); w.tick(.2);
  w.until(() => w.cart?.line.user === 'Bob', 8); step('The gateway takes a copy to one phone after the other. It waits at each line.', [T, 'for _, m := range r.members {', 'r.members'], { gold: 'cart' });
  w.until(() => all(PEOPLE, 'lake'), 12); w.tick(1); step('All four have read it. Everybody goes to the lake.', [T, 'm.conn.Write(event)', 'Write(event)'], { sound: 'yes', key: true });
  w.tunnel('Cat'); w.tick(1); step('Cat sits in a train, and the train goes into a tunnel. Nothing gets through to the phone now.', null, { sound: 'off', key: true, gold: 'phone:Cat' });
  w.say('Bob', 'zoo'); w.until(() => w.cart?.line.user === 'Ann', 3); step('Bob changes the plan: the zoo. The gateway starts its round again, at Ann.', [T, 'for _, m := range r.members {', 'r.members'], { sound: 'ride' });
  w.until(() => w.cart?.line.user === 'Cat' && lineOf(w, 'Cat').hand !== null, 20); w.tick(2);
  const got = PEOPLE.filter((u) => has(u, 'zoo')).length;
  step('Only Ann and Bob. The gateway waits at the line of Cat, and Dan stands behind Cat in the round.', [T, 'm.conn.Write(event)', 'Write(event)'], {
    sound: 'no', key: true, gold: 'cart', wrong: ['Dan'], ask: { text: 'The line of Cat takes nothing. **Who will read about the zoo now?**', options: [['All but Cat', 3], ['Only Ann and Bob', 2], ['Nobody', 0]], truth: got } });
  w.say('Ann', 'pier'); w.tick(1.6); step('Ann wants the pier now. That message waits at the door, because the gateway is still busy with Cat.', [S, 'r.mu.Lock()', 'Lock()'], { wrong: ['Dan'], sound: 'no' });
  w.light('Cat'); w.until(() => all(PEOPLE, 'pier'), 30); w.tick(1); step('The train comes out. Only now Cat and Dan read the zoo, and after that everybody reads the pier.', [T, 'm.conn.Write(event)', 'Write(event)'], { sound: 'yes' });
  return { steps, end: { bad: true, say: '<b>One slow phone holds up the whole room.</b> Nobody should have to wait for Cat.', go: 'Next: v1, a tube for each phone' } };
}

function v1() {
  const { w, steps, step, has, all } = episode(1, { queue: 3 }), T = 'v1-tell', S = 'v1-send', R = 'v1-serve';
  step('Every phone now has a tube of its own at the gateway, and somebody who empties it down the line.', [R, 'go send(conn, me.Queue)', 'go send'], { gold: null });
  w.say('Bob', 'zoo'); w.until(() => PEOPLE.every((u) => lineOf(w, u).hand !== null), 6); step('Bob says: the zoo. A copy falls into all four tubes at once, and the gateway is done with it.', [T, 'case m.Queue <- event:', 'm.Queue <- event'], { sound: 'ride', key: true });
  w.until(() => all(PEOPLE, 'zoo'), 8); w.tick(1); step('Each tube empties down its own line. Everybody goes to the zoo.', [S, 'err := conn.Write(event)', 'Write(event)'], { sound: 'yes' });
  w.tunnel('Cat'); w.say('Ann', 'pier'); w.until(() => all(['Ann', 'Bob', 'Dan'], 'pier'), 8); w.tick(1); step('Cat is in a tunnel again. Ann says: the pier, and the others have it at once. The copy for Cat waits.', [T, 'case m.Queue <- event:', 'case'], { sound: 'yes', key: true, gold: 'tube:Cat' });
  w.say('Dan', 'cafe'); w.tick(1.3); w.say('Bob', 'bar'); w.tick(1.3); w.say('Ann', 'hill'); w.tick(2.6);
  step('The friends go on. In the tunnel, three more plans pile up in the tube of Cat.', [T, 'case m.Queue <- event:', 'm.Queue'], { gold: 'tube:Cat' });
  w.say('Bob', 'beach'); w.tick(2.6);
  const miss = lineOf(w, 'Cat').missed[0];
  step('The new one. It drops beside the full tube, and nobody is told.', [T, 'm.missed++', 'm.missed++'], {
    sound: 'hit', key: true, lost: [{ user: 'Cat', event: miss }], gold: 'tube:Cat', ask: { text: 'The tube of Cat holds three and is full. Bob says: the beach. **Which message gets lost?**', options: [['The oldest one', 'pier'], ['The new one', 'beach'], ['None, it waits', 'none']], truth: miss?.text } });
  w.light('Cat'); w.until(() => has('Cat', 'hill'), 20); w.tick(1); step('The train comes out. Cat reads down the tube and goes to the hill. The others go to the beach.', [S, 'for event := range queue {', 'range queue'], { sound: 'no', key: true, wrong: ['Cat'] });
  w.tunnel('Dan', 'battery'); w.tick(1); step('Now the battery of Dan is empty. No goodbye comes: the line only goes quiet.', null, { sound: 'off', gold: 'phone:Dan', wrong: ['Cat'], key: true });
  w.say('Ann', 'lake'); w.until(() => all(['Ann', 'Bob', 'Cat'], 'lake'), 20); w.tick(2); step('Ann says something new. The copy for Dan waits at the end of the line, and will wait for ever.', [S, 'err := conn.Write(event)', 'Write(event)']);
  w.tick(3600);
  step('All four. A phone with an empty battery looks exactly like a phone with nothing to say.', [R, 'text, err := conn.Read()', 'Read()'], {
    sound: 'no', key: true, gold: 'chip:Dan', ask: { text: 'An hour later. **How many are in the room, says the gateway?**', options: [['Three', 3], ['All four', 4], ['Two', 2]], truth: w.members.length } });
  return { steps, end: { bad: true, say: '<b>The gateway cannot tell silence from a dead phone.</b> It has to ask.', go: 'Next: v2, ask: are you there?' } };
}

function v2() {
  const { w, steps, step, has, all } = episode(2, { queue: 3 }), C = 'v2-send', H = 'v2-deaf', D = 'v2-clock';
  w.until(() => w.flights.some((f) => f.ping), 60); w.tick(.2); step('New: every 30 seconds the gateway asks every phone whether it is still there.', [C, 'err = conn.Ping()', 'Ping()'], { key: true, sound: 'ride' });
  w.until(() => w.flights.some((f) => f.pong), 5); w.until(() => !w.flights.length, 5); w.tick(.2); step('Every phone answers by itself. Each sign of life fills the ring of its line again.', [D, 'c.conn.SetDeadline(', 'SetDeadline'], { sound: 'soft' });
  w.until(() => !w.flights.length, 5); const born = w.t; w.tunnel('Dan', 'battery'); w.tick(.5); step('A moment after the answer, the battery of Dan is empty. The line stays open.', null, { sound: 'off', gold: 'phone:Dan', key: true });
  const danLast = () => w.lines.find((l) => l.user === 'Dan');
  const last = danLast().last; w.until(() => w.flights.some((f) => f.ping), 60); w.tick(.8); step('The next ping goes out. Nothing comes back from Dan, and the ring runs down.', [H, 'conn.HangUpAfter(', 'HangUpAfter'], { gold: 'ring:Dan' });
  w.until(() => !danLast().open, 60); const after = Math.round(w.t - last); w.until(() => ['Ann', 'Bob', 'Cat'].every((u) => w.phone(u).chat.some((e) => e.event === 'left')), 10); w.tick(1);
  step('40 seconds. Then the gateway hangs up, and the others read: Dan left.', [D, 'c.conn.SetDeadline(', 'time.Now().Add(c.silence)'], {
    sound: 'yes', key: true, ask: { text: 'Dan was heard a moment before the battery died. **How long after that does Dan still count as here?**', options: [['10 seconds', 10], ['30 seconds', 30], ['40 seconds', 40]], truth: after } });
  w.phone('Cat').net = 'mobile'; w.tunnel('Cat', 'moved'); w.tick(1); step('Now Cat leaves the train. The phone goes from Wi-Fi to the mobile network, and the old line is dead.', null, { sound: 'off', gold: 'phone:Cat', key: true });
  w.say('Bob', 'zoo'); w.until(() => all(['Ann', 'Bob'], 'zoo'), 10); w.tick(.5); step('Bob says: the zoo. The copy for Cat goes into the old line. The gateway does not know that it is dead.', [C, 'err = conn.Write(event)', 'Write(event)'], { wrong: ['Cat'] });
  w.back('Cat'); w.until(() => w.lines.filter((l) => l.user === 'Cat' && l.open).length > 1, 3); w.tick(2);
  const heardNew = lineOf(w, 'Cat').heard.filter((e) => e.event === 'message').length;
  step('Nothing. The zoo is stuck in the old line, and the new one starts empty. The room has Cat twice.', [C, 'err = conn.Write(event)', 'conn.Write'], {
    sound: 'no', key: true, gold: 'chip:Cat', wrong: ['Cat'], ask: { text: 'Cat dials again, on a new line. **What does that line bring of the zoo message?**', options: [['Nothing', 0], ['The zoo', 1]], truth: heardNew } });
  w.until(() => w.lines.filter((l) => l.user === 'Cat' && l.open).length === 1, 60); w.until(() => w.phone('Cat').chat.some((e) => e.event === 'left' && e.user === 'Cat'), 10); w.tick(1);
  step('40 seconds later the old line times out, and everybody reads: Cat left. But Cat is right here.', [D, 'c.conn.SetDeadline(', 'SetDeadline'], { sound: 'no', key: true, wrong: ['Cat'] });
  return { steps, end: { bad: true, say: '<b>Who comes back has missed things, and does not know it.</b> Messages need a number.', go: 'Next: v3, numbers and a shelf' } };
}

function v3() {
  const { w, steps, step, has, all } = episode(3, { queue: 5, shelf: 4 }), S = 'v3-say', J = 'v3-join', H = 'v3-const';
  w.say('Ann', 'lake'); w.until(() => all(PEOPLE, 'lake'), 8); w.tick(1); step('New: every message gets a number, and the gateway keeps the last ones on a shelf.', [S, 'r.last++', 'r.last++'], { gold: 'shelf', shelfMark: [w.last], sound: 'hit', key: true });
  w.say('Bob', 'zoo'); w.until(() => all(PEOPLE, 'zoo'), 8); w.tick(1); step('Each phone remembers the last number that it has read. Everybody is at 3 now.', [S, 'r.history = append(r.history, event)', 'append'], { sound: 'soft' });
  w.phone('Cat').net = 'mobile'; w.tunnel('Cat', 'moved'); w.tick(1); step('Cat changes from Wi-Fi to the mobile network again. The old line is dead.', null, { sound: 'off', gold: 'phone:Cat', key: true });
  w.say('Ann', 'pier'); w.tick(1.3); w.say('Bob', 'cafe'); w.until(() => all(['Ann', 'Bob', 'Dan'], 'cafe'), 10); w.tick(.8); step('Two new plans, numbers 4 and 5. The copies for Cat go into the dead line.', [S, 'r.tell(event)', 'r.tell(event)'], { wrong: ['Cat'] });
  w.back('Cat'); step('Cat dials again, and shows a token from the first visit. It says who Cat is, and what Cat read last.', [J, 'r.members[i] = m', 'm'], { bubble: { user: 'Cat', text: 'I have 3' }, sound: 'ride', key: true, wrong: ['Cat'] });
  w.tick(.1); const again = lineOf(w, 'Cat').again; w.tick(.1);
  step('4 and 5 fly off the shelf into the new tube. Nothing is lost, and nothing comes twice.', [J, 'if event.Number > seen {', 'event.Number > seen'], {
    sound: 'hit', key: true, gold: 'shelf', shelfMark: [4, 5], ask: { text: 'Cat says: I have read up to 3. **What does the gateway send from its shelf?**', options: [['All of it', 4], ['Numbers 4 and 5', 2], ['Only new messages', 0]], truth: again } });
  w.until(() => has('Cat', 'cafe') && w.lines.filter((l) => l.user === 'Cat' && l.open).length === 1, 20); w.tick(1); step('The old line is closed without a word, and nobody reads that Cat left. Four friends, one cafe.', [J, 'r.members[i].conn.Close()', 'Close()'], { sound: 'yes', key: true });
  w.tunnel('Cat'); for (const [user, text] of [['Ann', 'bar'], ['Bob', 'hill'], ['Dan', 'pier'], ['Ann', 'zoo'], ['Bob', 'beach']]) { w.say(user, text); w.tick(1.4); }
  w.tick(2); w.phone('Cat').net = 'wifi'; w.back('Cat'); w.until(() => has('Cat', 'beach'), 30); w.tick(1.5);
  step('Cat was away for five messages. The shelf keeps only four here, 100 in the code. Number 6 is gone.', [H, 'History = 100', '100'], { sound: 'no', key: true, gold: 'shelf' });
  return { steps, end: { say: '<b>Never wait for one phone. Notice who is gone. Bring back what was missed.</b> Now break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
