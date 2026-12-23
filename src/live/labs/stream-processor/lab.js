/* The stream processor as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The four versions are in
   windows.js, what they look like in picture.js, the episodes in story.js, the traffic and the harms in live.js. */
import { stage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive, found } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Sales arrive late and out of order. A stream processor still adds them up for the minute in which they happened.',
  versions: [
    { name: 'on arrival', say: 'A sale counts in the minute in which the office hears of it.' },
    { name: 'by sale time', say: 'A sale counts in the minute in which it was sold. A newer one closes the column.' },
    { name: 'wait a little', say: 'A column closes when a line, a few seconds behind the newest sale, reaches its end.' },
    { name: 'on a plate', say: 'The open sums and the place in the log are saved, so a crash changes nothing.' },
  ],
  code: CODE, pieces: PIECES, stage, stories,
  picture: 'A field with two clocks. To the right is when a cup of coffee was sold, upwards when the office heard of it. Each sale is a dot, and a late one drags a thin line. Minutes are columns, a closed one has a stone lid, and its sum stands below.',

  live: createLive, cell, found,
  made: 'Settings: 1 second here is 5 on the train. A cup every 3 s, one in seven is slow.',
  dials: [
    { id: 'lag', name: 'how far the line stays behind', from: 0, to: 30, start: 5, versions: [2, 3], show: (v) => `${v} s` },
    { id: 'size', name: 'Length of a window', type: 'choice', start: '60', options: [['30', '30 seconds'], ['60', '1 minute']], pane: true, hint: 'Shorter windows: more lids, and more sales near the end of one.' },
    { id: 'overlap', name: 'Where windows start', type: 'choice', start: 'whole', options: [['whole', 'One after the other'], ['half', 'Every half window']], pane: true, versions: [2, 3], hint: 'Every half window: they overlap, and one cup counts in two of them.' },
  ],
  meters: ['wrong or thrown', 'a result waits', 'cups still open'],
  harm: [
    { id: 'tunnel', name: 'A tunnel', sub: 'No network. Then all at once.' },
    { id: 'slow', name: 'One slow sale', sub: 'It arrives after the minute has turned.' },
    { id: 'quiet', name: 'Nobody buys', sub: 'No new sale for a while.' },
    { id: 'crash', name: 'Power off', sub: 'All memory is gone, the disk is not.' },
  ],
  harmHead: 'Cups wrong or stuck',
  harmHint: 'Cups that were lost, counted for the wrong minute or left waiting. Try every version, and fill the table.',

  missions: [
    {
      name: 'Done, then told', version: 3, how: { saveFirst: true },
      story: 'Somebody moved one line: the plate is saved first, and Omar gets the result after that. The crash test turns red. What is lost?',
      cut: ['v3-step', 'p.sink.Write(last.Output)'], near: 3, put: '// moved below Save, as Write(next.Output)', solve: ['crash'],
      hint: 'The plate says that the work is done. When is that not true yet?',
      lesson: 'Between the save and the write there is a moment when the plate is ahead of Omar. A crash then means that the result is never written. Written twice can be noticed, never written can not.',
    },
    {
      name: 'Too old', version: 2, how: { oldIsLate: true }, harm: ['slow', 'tunnel'],
      story: 'Somebody changed one line: whatever is older than the line is too late now. It reads well. Three tests turn red. Why?',
      cut: ['v2-add', 'if start.Add(w.Size).After(w.Watermark()) {'], near: 2, put: 'if e.Time.After(w.Watermark()) {', solve: ['slow'],
      hint: 'A sale can be older than the line while its column is still open.',
      lesson: 'The line says how far the sales are probably complete. It does not say what to refuse. A sale is too late only when its column has a lid.',
    },
  ],
  missionHarm: ['slow', 'tunnel', 'crash'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not: lose a cup of coffee.',
  next: { slug: 'rpc-framework', name: 'RPC Framework', say: 'Events go one way. How do you call a function on another computer, and get an answer?' },
};
