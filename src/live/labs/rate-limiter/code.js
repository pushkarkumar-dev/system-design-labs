/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. */
export const CODE = {
  'v0-allow': { file: 'pkg/ratelimit/v0.go', after: 'func (f *FixedWindow) Allow(', lines: ['minute := now.Unix() / 60', 'if minute > f.minute {', 'f.minute = minute', 'clear(f.used)', '}', 'if f.used[key] >= f.limit {', 'return no(untilNextMinute(now))', '}', 'f.used[key]++', 'return yes(f.limit - f.used[key])'] },
  'v1-allow': { file: 'pkg/ratelimit/v1.go', after: 'func (t *TokenBucket) Allow(', lines: ['b := t.bucketOf(key, now)', 'b.level += now.Sub(b.last)', 'b.level = min(b.level, t.full)', 'b.last = now', 'if b.level < t.token {', 'return no(t.token - b.level)', '}', 'b.level -= t.token', 'return yes(int(b.level / t.token))'] },
  'v2-allow': { file: 'pkg/ratelimit/v2.go', after: 'func (s *SlidingWindow) Allow(', lines: ['s.mu.Lock()', 'defer s.mu.Unlock()', 'w := s.windowOf(key)', 'second := now.Unix()', 'used, oldest := w.sum(second)', 'if used >= s.limit {', 'return no(leaves(oldest).Sub(now))', '}', 'w.add(second)', 'return yes(s.limit - used - 1)'] },
  'v2-sum': { file: 'pkg/ratelimit/v2.go', after: 'func (w *window) sum(', lines: ['oldest = second', 'for i := range counters {', 'if w.used[i] > 0 && second-w.second[i] < counters {', 'used += w.used[i]', 'oldest = min(oldest, w.second[i])'] },
  'v3-allow': { file: 'pkg/ratelimit/v3.go', after: 'func (s *SharedWindow) Allow(', lines: ['ctx, cancel := context.WithTimeout(', 'defer cancel()', 'window := []string{"window:" + key}', 'reply, err := script.Run(', 'if err != nil {', 'return Answer{Allowed: s.failOpen, Err: err}', '}'] },
  'v3-script': { file: 'pkg/ratelimit/v3.lua', after: "local time = redis.call('TIME')", lines: ["local time = redis.call('TIME')", "local counts = redis.call('HGETALL', KEYS[1])", 'used = used + tonumber(counts[i + 1])', 'if used >= limit then', 'return {0, (oldest + 61) * 1000 - now}', "redis.call('HINCRBY', KEYS[1], time[1], 1)", 'return {1, limit - used - 1}'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-allow', 'May this one in?']],
  [['v1-allow', 'May this one in?']],
  [['v2-allow', 'May this one in?'], ['v2-sum', 'Add up the last 60 seconds']],
  [['v3-allow', 'Ask Redis, but not for ever'], ['v3-script', 'The script that runs in Redis']],
];
