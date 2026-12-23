/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. */
export const CODE = {
  'v0-get': { file: 'pkg/cdn/v0.go', after: 'func (v *Plain) Get(', lines: ['page := v.look(r)', 'if ahead(page.Fresh) {', 'return page, "HIT", nil', 'page, err := ask(v.origin, r)', 'if page.Keep {', 'v.store(r, page)', 'return page, "MISS", nil'] },
  'v1-get': { file: 'pkg/cdn/v1.go', after: 'func (v *Coalescing) Get(', lines: ['old := v.copies.find(name)', 'if ahead(old.Fresh) {', 'f := v.flights[name]', 'first := f == nil', 'f = v.takeOff(name, r)', 'if ahead(old.Refresh) {', 'return old, "STALE", nil', '<-f.landed', 'if f.err != nil && ahead(old.IfError) {', 'return old, "STALE-IF-ERROR", nil'] },
  'v1-off': { file: 'pkg/cdn/v1.go', after: 'func (v *Coalescing) takeOff(', lines: ['f := &flight{', 'v.flights[name] = f', 'r = r.Clone(context.WithoutCancel(r.Context()))', 'go func() {', 'f.page, f.err = ask(v.origin, r)', 'v.land(name, f, r)'] },
  'v2-new': { file: 'pkg/cdn/v2.go', after: 'func NewTiered(', lines: ['n := &Network{Region: NewCoalescing(origin, 100*room)}', 'for range cities {', 'city := NewCoalescing(n.Region, room)', 'n.Cities = append(n.Cities, city)'] },
  'v2-age': { file: 'pkg/cdn/rules.go', after: 'func newCopy(', lines: ['age, _ := seconds(answer.Header.Get("Age"))', 'born := asked.Add(-age)', 'fresh := born.Add(life)'] },
  'v2-purge': { file: 'pkg/cdn/cdn.go', after: 'func (n *Network) Purge(', lines: ['if n.Region != nil {', 'n.Region.Purge(url)', 'for _, city := range n.Cities {', 'city.Purge(url)'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-get', 'A fan asks a city']],
  [['v1-get', 'A fan asks a city'], ['v1-off', 'One question for everybody']],
  [['v2-new', 'One shared cache for all cities'], ['v2-age', 'The age of a copy counts'], ['v2-purge', 'A page has changed'], ['v1-get', 'Every machine works like v1']],
];
