/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built, so they
   are always the lab's (src/lib/live/code.mjs). */
export const CODE = {
  'v0-register': { file: 'pkg/discovery/v0.go', after: 'func (r *Registry) Register(', lines: ['func (r *Registry) Register(', 'r.mu.Lock()', 'defer r.mu.Unlock()', 'r.entries[key{inst.Service, inst.ID}] = inst', '}'] },
  'v0-lookup': { file: 'pkg/discovery/v0.go', after: 'func (r *Registry) Lookup(', lines: ['func (r *Registry) Lookup(', 'for _, inst := range r.entries {', 'if inst.Service == service {', 'list = append(list, inst)', '}', '}', 'return list'] },
  'v0-ask': { file: 'pkg/discovery/v0.go', after: 'func (c *AskingCaller) Next(', lines: ['func (c *AskingCaller) Next(', 'list, err := c.ask(c.service)', 'if err != nil {', 'return Instance{}, err', '}', 'return c.turn.pick(list)', '}'] },
  'v1-register': { file: 'pkg/discovery/v1.go', after: 'func (r *LeaseRegistry) Register(', lines: ['func (r *LeaseRegistry) Register(', 'k := key{inst.Service, inst.ID}', 'entry, known := r.leases[k]', 'if !known || entry.Addr != inst.Addr {', 'entry.Instance = inst', '}', 'entry.ends = r.clock().Add(r.ttl)', 'r.leases[k] = entry', '}'] },
  'v1-lookup': { file: 'pkg/discovery/v1.go', after: 'func (r *LeaseRegistry) Lookup(', lines: ['func (r *LeaseRegistry) Lookup(', 'now := r.clock()', 'for _, l := range r.leases {', 'if l.Service == service && now.Before(l.ends) {', 'list = append(list, l.Instance)', '}', '}', 'return list'] },
  'v2-next': { file: 'pkg/discovery/v2.go', after: 'func (c *PollingCaller) Next(', lines: ['func (c *PollingCaller) Next(', 'age := c.clock().Sub(c.fetched)', 'if age >= Refresh || len(c.list) == 0 {', 'c.fetch()', '}', 'return c.turn.pick(c.list)', '}'] },
  'v2-fetch': { file: 'pkg/discovery/v2.go', after: 'func (c *PollingCaller) fetch(', lines: ['func (c *PollingCaller) fetch(', 'c.fetched = c.clock()', 'list, err := c.ask(c.service)', 'if err != nil || len(list) == 0 {', 'return', '}', 'c.list = list', '}'] },
  'v3-watch': { file: 'pkg/discovery/v3.go', after: 'func (r *WatchRegistry) Watch(', lines: ['r.watch.Lock()', 'defer r.watch.Unlock()', 'r.tell(service)', 'first := r.told[service]', 'mine := make(chan []Instance, 1)', 'put(mine, first)', 'r.watchers[service] = append(r.watchers[service], mine)'] },
  'v3-tell': { file: 'pkg/discovery/v3.go', after: 'func (r *WatchRegistry) tell(', lines: ['func (r *WatchRegistry) tell(', 'list := r.Lookup(service)', 'told, known := r.told[service]', 'if known && slices.Equal(list, told) {', 'return', '}', 'r.told[service] = list', 'for _, caller := range r.watchers[service] {', 'put(caller, list)', '}', '}'] },
  'v3-sweep': { file: 'pkg/discovery/v3.go', after: 'func (r *WatchRegistry) Sweep(', lines: ['func (r *WatchRegistry) Sweep(', 'r.watch.Lock()', 'defer r.watch.Unlock()', 'r.LeaseRegistry.Sweep()', 'for service := range r.watchers {', 'r.tell(service)', '}', '}'] },
  'v3-update': { file: 'pkg/discovery/v3.go', after: 'func (c *WatchingCaller) Update(', lines: ['func (c *WatchingCaller) Update(', 'if len(list) == 0 {', 'return', '}', 'c.list = list'] },
};
export const PIECES = [
  [['v0-register', 'A server writes itself in'], ['v0-lookup', 'Who is there?'], ['v0-ask', 'Ask before every request']],
  [['v1-register', 'A heartbeat is a registration'], ['v1-lookup', 'A line that ran out is left out'], ['v0-ask', 'Ask before every request, as in v0']],
  [['v2-next', 'Send from the own list'], ['v2-fetch', 'Look again, keep the old list if need be']],
  [['v3-watch', 'A caller asks to be told'], ['v3-tell', 'Send the whole list'], ['v3-sweep', 'Once a second, look for dead lines'], ['v3-update', 'The caller takes it in']],
];
