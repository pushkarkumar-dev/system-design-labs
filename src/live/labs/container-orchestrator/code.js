/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of one line, in order. A line that is missing stops the build. */
const at = 'pkg/orchestrator/';
export const CODE = {
  v0: { file: at + 'v0.go', after: 'func (r *V0) Run(', lines: ['changes, err := r.cluster.Watch(ctx)', 'if err != nil {', 'time.Sleep(time.Second)', 'continue', '}', 'for change := range changes {', 'r.handle(change)', '}'] },
  'v0-die': { file: at + 'v0.go', after: 'func (r *V0) handle(', lines: ['case change.Status == Failed:', 'if r.cluster.Stop(change.Pod) {', 'r.cluster.Start(want)', '}'] },
  'v0-new': { file: at + 'v0.go', after: 'func (r *V0) handle(', lines: ['case change.Pod == "":', 'for _, pod := range r.cluster.Pods(want.Name) {', 'r.cluster.Stop(pod.Name)', '}', 'for range want.Replicas {', 'r.cluster.Start(want)', '}'] },
  v1: { file: at + 'v1.go', after: 'func (r *V1) reconcile(', lines: ['want := r.cluster.Wanted(name)', 'have := r.cluster.Pods(name)', 'stay, leave := split(have, want)', 'for _, pod := range leave {', 'r.cluster.Stop(pod.Name)', '}', 'for range want.Replicas - len(stay) {', 'r.cluster.Start(want)', '}'] },
  split: { file: at + 'v1.go', after: 'func split(', lines: ['for _, pod := range have {', 'good := pod.Image == want.Image && pod.Status != Failed', 'if good && len(stay) < want.Replicas {', 'stay = append(stay, pod)', '} else {', 'leave = append(leave, pod)', '}', '}'] },
  'v2-stop': { file: at + 'v2.go', after: 'func (r *V2) stopOld(', lines: ['needed := want.Replicas - want.MaxUnavailable', 'spare := countReady(have) - needed', 'for _, pod := range leave {', 'if pod.Status == Ready {', 'if spare <= 0 {', 'continue', '}', 'spare--', '}', 'r.cluster.Stop(pod.Name)'] },
  'v2-start': { file: at + 'v2.go', after: 'func (r *V2) startNew(', lines: ['have := r.cluster.Pods(want.Name)', 'stay, _ := split(have, want)', 'missing := want.Replicas - len(stay)', 'allowed := want.Replicas + want.MaxSurge', 'room := allowed - len(have)', 'for range min(missing, room) {', 'r.cluster.Start(want)', '}'] },
  'v3-listen': { file: at + 'v3.go', after: 'func (r *V3) listen(', lines: ['changes, err := r.cluster.Watch(ctx)', 'if err != nil {', 'time.Sleep(time.Second)', 'continue', '}', 'r.queue.Add(r.cluster.Names()...)', 'for change := range changes {', 'r.queue.Add(change.Deployment)', '}'] },
  'v3-work': { file: at + 'v3.go', after: 'func (r *V3) work(', lines: ['name, ok := r.queue.Take()', 'if !ok {', 'return', '}', 'r.reconcile(name)', 'r.queue.Done(name)'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0', 'Listen, and do what each message says'], ['v0-die', 'A pod has died'], ['v0-new', 'The wish has changed']],
  [['v1', 'Every five seconds, for each name'], ['split', 'Which pods may stay?']],
  [['v2-stop', 'Stop only what is not needed'], ['v2-start', 'Start only what may exist']],
  [['v3-listen', 'A message gives a name to look at'], ['v3-work', 'Take a name, and compare'], ['v2-stop', 'Stop only what is not needed'], ['v2-start', 'Start only what may exist']],
];
