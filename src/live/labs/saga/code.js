/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of one line, in order. A line that is missing stops the build. */
const file = (v) => `pkg/v${v}/saga.go`, run = (v) => ({ file: file(v), after: 'func (c *Coordinator) Run(' });
export const CODE = {
  v0: { file: file(0), after: 'func Run(', lines: ['for _, step := range steps {', 'receipt, err := step.Do(ctx, order, "")', 'if err != nil {', 'return undo(ctx, steps, receipts)', '}', 'receipts = append(receipts, receipt)'] },
  'v0-undo': { file: file(0), after: 'func undo(', lines: ['for i, receipt := range slices.Backward(receipts) {', 'err := steps[i].Undo(ctx, receipt)', 'if err != nil {', 'state = shops.NeedsAPerson', '}', '}'] },
  v1: { ...run(1), lines: ['past, err := c.log.Begin(order)', 'for _, step := range c.steps {', 'if past.Failed != "" {', 'break // never go forward again', 'if past.Done[step.Name()] != "" {', 'continue', '}', 'receipt, err := step.Do(ctx, order, "")', 'err = c.log.Done(order, step, receipt, err)'] },
  'v1-undo': { file: file(1), after: 'func (c *Coordinator) undo(', lines: ['for _, step := range slices.Backward(c.steps) {', 'receipt := past.Done[step.Name()]', 'if receipt == "" || past.Undone[step.Name()] {', 'continue', '}', 'err := step.Undo(ctx, receipt)', 'err = c.log.Undone(order, step, err)'] },
  v2: { ...run(2), lines: ['for _, step := range c.steps {', 'if past.Done[step.Name()] != "" {', 'continue', '}', 'receipt, err := step.Do(ctx, order, key(order, step))', 'err = c.log.Done(order, step, receipt, err)'] },
  'v2-key': { file: file(2), after: 'func key(', lines: ['func key(order shops.Order, step shops.Step) string {', 'return order.ID + "/" + step.Name()', '}'] },
  'shop-key': { file: 'pkg/shops/shops.go', after: 'func (s *Shop) do(', lines: ['if receipt, known := s.keys[key]; known {', 'if receipt == "" {', 'this was cancelled', '}', 'return receipt, nil', '}'] },
  'v2-undo': { file: file(2), after: 'func (c *Coordinator) undo(', lines: ['for _, step := range slices.Backward(c.steps) {', 'name := step.Name()', 'asked := past.Done[name] != "" || past.Failed == name', 'if !asked || past.Undone[name] {', 'continue', '}', 'err := step.Cancel(ctx, key(order, step))'] },
  'shop-cancel': { file: 'pkg/shops/shops.go', after: 'func (s *Shop) Cancel(', lines: ['delete(s.receipts, s.keys[key])', 's.keys[key] = ""'] },
  'v3-do': { file: file(3), after: 'func (p Patient) Do(', lines: ['err = p.try(ctx, p.Tries, func() (err error) {', 'receipt, err = p.Step.Do(ctx, order, key)', 'return err', '})'] },
  'v3-cancel': { file: file(3), after: 'func (p Patient) Cancel(', lines: ['ctx = context.WithoutCancel(ctx)', 'return p.try(ctx, p.UndoTries, func() error {', 'return p.Step.Cancel(ctx, key)', '})'] },
  'v3-try': { file: file(3), after: 'func (p Patient) try(', lines: ['err := ask()', 'tries--', 'if !errors.Is(err, shops.ErrNoAnswer) || tries == 0 {', 'return err', '}', 'if p.Sleep(ctx, pause+extra) != nil {', 'return err', '}', 'pause = min(2*pause, p.MaxPause)'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0', 'One shop after the other'], ['v0-undo', 'The way back, last step first']],
  [['v1', 'Go on where the log ends'], ['v1-undo', 'The way back reads the log']],
  [['v2', 'The same steps, with a key'], ['v2-key', 'The key: order and step'], ['shop-key', 'The shop knows the key already'], ['v2-undo', 'A failed step is undone as well'], ['shop-cancel', 'The shop takes back, and blocks the key']],
  [['v3-do', 'On the way forward: three tries'], ['v3-cancel', 'On the way back: ten tries'], ['v3-try', 'Ask, wait, ask again']],
];
