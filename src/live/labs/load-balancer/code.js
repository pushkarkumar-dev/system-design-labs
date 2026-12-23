/* Which lines of the lab the page shows. They are read from the Go files when the site is built (src/lib/live/code.mjs).
   `after` says where to start, each entry of `lines` is a piece of exactly one line, in order. */
export const CODE = {
  'v0-pick': { file: 'pkg/lb/v0.go', after: 'func (b *RoundRobin) Pick(', lines: ['s := b.servers[b.turn%len(b.servers)]', 'b.turn++', 's.Open++', 'return s'] },
  'v1-take': { file: 'pkg/lb/v1.go', after: 'func take(', lines: ['var best *Server', 'for _, s := range servers {', 'if best == nil || s.Open < best.Open {', 'best = s', '}', '}', 'best.Open++', 'return best'] },
  'v2-trip': { file: 'pkg/lb/proxy.go', after: 'func (p *Proxy) RoundTrip(', lines: ['resp, how, err := p.send(r, server)', 'if how != Bad || !canRepeat(r) {', 'return resp, err', 'other := p.ask(func() *Server {', 'return p.balancer.Again(server)', 'resp, _, err = p.send(r, other)'] },
  'v2-again': { file: 'pkg/lb/v2.go', after: 'func (b *Retry) Again(', lines: ['func (b *Retry) Again(failed *Server) *Server {', 'others := without(b.inTurn(), failed)', 'return take(others)', '}'] },
  'v3-done': { file: 'pkg/lb/v3.go', after: 'func (b *Breaker) Done(', lines: ['if s.Out && !s.Testing {', 'return', 's.Testing = false', 'if how == Good {', 's.Fails, s.Out = 0, false', 's.Fails++', 'if s.Fails >= MaxFails {', 's.Out, s.testAt = true, b.Now()+Rest'] },
  'v3-test': { file: 'pkg/lb/v3.go', after: 'func (b *Breaker) test(', lines: ['for _, s := range b.servers {', 'if s.Out && s.Open == 0 && b.Now() >= s.testAt {', 's.Testing = true', 's.Open++', 'return s'] },
  'v3-pick': { file: 'pkg/lb/v3.go', after: 'func (b *Breaker) Pick(', lines: ['b.coins = min(b.coins+CoinsPerRequest, MaxCoins)', 'if s := b.test(); s != nil {', 'return s', '}', 'return take(b.notOut())'] },
  'v3-again': { file: 'pkg/lb/v3.go', after: 'func (b *Breaker) Again(', lines: ['if b.coins < 1 {', 'return nil', '}', 'b.coins--', 'return take(without(b.notOut(), failed))'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-pick', 'Whose turn is it?']],
  [['v1-take', 'The server with the fewest open']],
  [['v2-trip', 'Ask, and ask once more'], ['v2-again', 'Somewhere else']],
  [['v3-done', 'The fuse'], ['v3-test', 'One test, and only one'], ['v3-pick', 'Every request saves'], ['v3-again', 'A second try costs a coin']],
];
