/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built
   (src/lib/live/code.ts), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of exactly one line, in order. A line that is missing or not unique stops the build. */
const CI = 'pkg/cicd/';
export const CODE = {
  'v0-run': { file: CI + 'v0.go', after: 'func (v *Sequential) Run(', lines: ['order, err := TopoSort(p.Steps)', 'for _, step := range order {', 'needs := report.outputs(step.Needs)', 'report.add(v.exec(ctx, step, needs))', 'if report.Status != Passed {', 'break // the rest is skipped', 'return report, nil'] },
  'v0-order': { file: CI + 'dag.go', after: 'func TopoSort(', lines: ['for len(free) > 0 {', 'step := free[0]', 'free = free[1:]', 'order = append(order, step)', 'for _, next := range neededBy[step.Name] {', 'waitsFor[next.Name]--', 'if waitsFor[next.Name] == 0 {', 'free = append(free, next)'] },
  'v1-start': { file: CI + 'v1.go', after: 'func (v *Parallel) Run(', lines: ['for running < v.workers {', 'step, ok := report.next(&waiting)', 'if !ok {', 'break', 'needs := report.outputs(step.Needs)', 'running++', 'go func() {', 'finished <- v.exec(ctx, step, needs)'] },
  'v1-wait': { file: CI + 'v1.go', after: 'func (v *Parallel) Run(', lines: ['if running == 0 {', 'return report, nil', 'report.add(<-finished)', 'running--', 'if report.Status == Failed {', 'stopAll()'] },
  'v1-ready': { file: CI + 'step.go', after: 'func (r *Report) ready(', lines: ['for _, need := range step.Needs {', 'if r.find(need).Status != Passed {', 'return false', 'return true'] },
  'v2-look': { file: CI + 'v2.go', after: 'func (v *Cached) lookFirst(', lines: ['key := Key(step, needs)', 'if old, ok := v.load(key); ok {', 'return fromCache(step, old)', 'result := v.exec(ctx, step, needs)', 'if result.Status == Passed {', 'v.save(key, result.Output)', 'return result'] },
  'v2-key': { file: CI + 'v2.go', after: 'func Key(', lines: ['add("command", step.Command)', 'addAll("env", step.Env)', 'addAll("file", step.Files)', 'addAll("result", needs)', 'return hex.EncodeToString(h.Sum(nil))'] },
};
/* the pieces of each version, and what stands above each in the panel */
export const PIECES = [
  [['v0-run', 'One step after the other'], ['v0-order', 'Put the steps in an order']],
  [['v1-start', 'Fill the free workers'], ['v1-wait', 'Wait for one to finish'], ['v1-ready', 'May this step start?']],
  [['v2-look', 'Look on the shelf first'], ['v2-key', 'What the key is made of'], ['v1-ready', 'May this step start?']],
];
