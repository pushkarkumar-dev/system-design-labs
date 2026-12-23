/* MCP server, as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The server is in mcp.js, the drawing in
   rack.js, where things stand in picture.js, the four episodes in story.js, the accidents in live.js. */
import { createRack } from './rack.js';
import { stories } from './story.js';
import { cell, createLive, found } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A language model can only write text. An MCP server is where its words become work: how the calls travel, and who has to say yes.',
  versions: [
    { name: 'a pipe', say: 'The app starts the server as its own program. One line in, one line out.' },
    { name: 'an address', say: 'The server runs on its own. Every message is a POST, checked at the door.' },
    { name: 'a stream', say: 'The answer stays open: progress comes back, and hanging up stops the tool.' },
    { name: 'ask first', say: 'A tool ends its call with a question. The app sends the call again with the yes.' },
  ],
  code: CODE, pieces: PIECES, stage: createRack, stories,
  picture: 'On the left an app with a chat. In the middle the messages on their way to the server. On the right eight GPUs and two jobs with their hours.',

  live: createLive, cell,
  made: 'The cluster is invented and the times are settings. The messages and stamps are real.',
  dials: [{ id: 'copies', name: 'copies of the server', from: 1, to: 3, start: 1, show: (v) => String(v), versions: [1, 2, 3] }],
  meters: ['calls waiting', 'tested for nobody', 'hours running'],
  harm: [
    { id: 'print', name: 'A tool prints', sub: 'A line for a person, in the middle of a call.' },
    { id: 'slow', name: 'A slow tool', sub: 'Two quick calls come right behind it.' },
    { id: 'hang', name: 'Ana hangs up', sub: 'After three of eight GPUs.' },
    { id: 'wrong', name: 'The wrong job', sub: 'The model names the big one to stop.' },
    { id: 'web', name: 'A web page calls', sub: 'Some page in the same browser.' },
  ],
  found,
  harmHead: 'Damage done',
  harmHint: 'Calls kept waiting, GPUs tested for nobody, hours of work lost. Try every version.',

  missions: [
    {
      name: 'The line that did nothing', version: 0, how: { printsIntoPipe: true },
      story: 'Somebody tidied up v0. One line in main() seemed to do nothing, so it was taken out. The jobs are still listed fine.',
      cut: ['v0-main', 'sys.stdout = sys.stderr'], near: 2, solve: ['print'], harm: ['print', 'web'],
      hint: 'Which calls write something for a person while they work?',
      lesson: 'In this pipe every line is a message. One print() in a tool breaks the conversation, so the server sends print() to the log before it starts.',
    },
    {
      name: 'A better secret', version: 3, how: { ownSecret: true },
      story: 'Somebody found one secret for all copies too risky. Now every copy of v3 makes a secret of its own. The tests stay green.',
      cut: ['serve-secret', 'secret = os.environ.get("MCP_SECRET")'], near: 2, put: 'secret = secrets.token_hex(32)', solve: [{ dial: ['copies', 2] }, 'wrong'],
      hint: 'With one copy of the server everything works. A busy team runs more than one.',
      lesson: 'Only the secret that made a stamp can check it. If the copies do not share one, a yes to the question of one copy means nothing to the next.',
    },
  ],
  missionHarm: ['print', 'slow', 'wrong'],
  lead: 'One line of the code was changed, and it looks fine. Show that it is not: make something go wrong.',
  next: { slug: 'agent-framework', name: 'Agent Framework', say: 'The model can call one tool. What if it needs ten, and has to decide when it is done?' },
};
