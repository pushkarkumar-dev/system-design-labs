/* The table of users as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The table and the thief are in vault.js, the picture is in scene.js, the four episodes in story.js, the logins and the
   attacks in live.js. */
import { createStage } from './scene.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A thief copies your table of users. How long until the passwords are known? That depends on what you stored.',
  versions: [
    { name: 'a fast hash', say: 'The row is SHA-256 of the password. One guess tests every user at once.' },
    { name: 'salt and slow', say: 'bcrypt: a random salt in every row, and each hash is slow on purpose.' },
    { name: 'big memory', say: 'Argon2id: every try also needs 64 MB of memory.' },
    { name: 'a pepper', say: 'A second secret is mixed in. It is not stored in the table.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'The table of ten users as ten safes. A thief grinds one guess at a time, and safes that fit spring open. Beside the thief is the memory that a try needs.',

  live: createLive, cell,
  made: 'The graphics card has 24 GB and your server 4 GB. Both are settings of this page.',
  dials: [
    { id: 'places', name: 'Logins hashed at once', from: 1, to: 128, start: 8, log: true, pane: true, versions: [2, 3], show: String, hint: 'How many may hash at the same moment. Then let 100 people log in.' },
  ],
  meters: ['logins', 'safes opened', 'server memory'],
  harm: [
    { id: 'steal', name: 'Steal the table', sub: 'A copy of the backup is enough.' },
    { id: 'both', name: 'Steal the pepper too', sub: 'It lay in the same backup.' },
    { id: 'rush', name: '100 log in at once', sub: 'Every hash needs memory.' },
    { id: 'names', name: 'Ask about names', sub: 'Who has an account here?' },
    { id: 'retire', name: 'Remove the old pepper', sub: 'Pepper 1 goes, pepper 2 stays.' },
  ],
  found: (r) => (r.none ? 'No pepper in this version' : r.harm === 'rush' ? 'The server fell over' : r.harm === 'names' ? 'The thief knows who has an account' : r.harm === 'retire' ? `${r.locked} users are locked out` : `${r.found} passwords found`),
  harmHead: 'What goes wrong',
  harmHint: 'Try each one in every version, and fill the table.',

  missions: [
    {
      name: 'The open door', version: 2, how: { line: false },
      story: 'Somebody removed a small wrapper in v2. Every password still works, and every test is still green.',
      cut: ['server', 'passwords.NewLine(hasher, places)'], put: 'line := hasher', near: 1, solve: ['rush'], harm: ['rush'],
      hint: 'One hash is affordable. What about one hundred of them at the same moment?',
      lesson: 'What is hard for the thief is hard for your server too. A line in front of the hash lets a few run at once, and the others wait a moment.',
    },
    {
      name: 'The honest answer', version: 2, how: { nobody: false },
      story: 'Somebody saved work: a name that does not exist is now refused at once. Logins work as before. Only the tests that count hashes complain.',
      cut: ['login', 'row = t.nobody'], put: 'return false', near: 2, solve: ['names'], harm: ['names'],
      hint: 'The words of the answer are the same. What else does a thief get to see?',
      lesson: 'The work before an answer tells something too. For a name that nobody has, the server has to do the same work as for a real user.',
    },
  ],
  missionHarm: ['rush', 'names'],
  lead: 'One line is missing in the code, and every login still works. Show that it is not fine.',
  next: { slug: 'jwt-library', name: 'JWT Library', say: 'The password was right. How does the next request prove it without asking again?' },
};
