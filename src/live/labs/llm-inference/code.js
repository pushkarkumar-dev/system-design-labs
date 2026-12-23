/* Which lines of the lab the page shows. The lines themselves are read from the Python files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. A line that is missing or not unique stops the build. */
export const CODE = {
  'v0-plan': { file: 'src/v0_naive.py', after: 'def plan(self)', lines: ['def plan(self)', 'if self.waiting and self.seat_free():', 'self.running.append(self.waiting.popleft())', 'return self.running'] },
  'v0-read': { file: 'src/v0_naive.py', after: 'def read(self', lines: ['def read(self', 'for request in requests:', 'text = request.prompt + request.answer', 'rows.append(Row(request, text))', 'tokens = self.forward(rows)', 'self.hand_out(rows, tokens)'] },
  'v1-plan': { file: 'src/v1_kv_cache.py', after: 'def plan(self)', lines: ['requests = super().plan()', 'for request in requests:', 'request.slots = range(self.model.slots)', 'return requests'] },
  'v1-read': { file: 'src/v1_kv_cache.py', after: 'def read(self', lines: ['for request in requests:', 'new = request.text[request.cached :]', 'rows.append(Row(request, new))', 'tokens = self.forward(rows)', 'for request, new in rows:', 'request.cached += len(new)', 'self.hand_out(rows, tokens)'] },
  'v1-size': { file: 'src/v1_kv_cache.py', after: 'def kv_cache_size_formula(', lines: ['n_layers: int = 12,', 'n_heads: int = 12,', 'd_head: int = 64,', 'seq_len: int = 1024,', 'bytes_per_element: int = 4,', 'per_token = 2 * n_layers * kv_heads * d_head * bytes_per_element', 'return per_token * seq_len'] },
  'v2-plan': { file: 'src/v2_static_batch.py', after: 'def plan(self)', lines: ['if not self.running:', 'self.form_group()', 'return [r for r in self.running if not r.ended]'] },
  'v2-group': { file: 'src/v2_static_batch.py', after: 'def form_group(self)', lines: ['used = 0', 'for request in list(self.waiting):', 'end = used + request.longest', 'if not self.seat_free() or end > self.model.slots:', 'break', 'request.slots = range(used, end)', 'used = end', 'self.waiting.remove(request)', 'self.running.append(request)'] },
  'v2-leave': { file: 'src/v2_static_batch.py', after: 'def leave(self', lines: ['def leave(self', 'if all(r.ended for r in self.running):', 'self.running.clear()'] },
  'v3-plan': { file: 'src/v3_continuous.py', after: 'def plan(self)', lines: ['def plan(self)', 'return self.admit() or self.grow()'] },
  'v3-admit': { file: 'src/v3_continuous.py', after: 'def admit(self)', lines: ['for request in list(self.waiting):', 'need = math.ceil(len(request.text) / self.block)', 'if not self.seat_free() or need > len(self.free):', 'break', 'self.take(request, need)', 'self.waiting.remove(request)', 'self.running.append(request)', 'newcomers.append(request)', 'return newcomers'] },
  'v3-grow': { file: 'src/v3_continuous.py', after: 'def grow(self)', lines: ['while i < len(self.running):', 'request = self.running[i]', 'if request.cached < len(request.slots):', 'i += 1', 'elif self.free:', 'self.take(request, 1)', 'else:', 'self.preempt(self.running[-1])', 'return list(self.running)'] },
  'v3-preempt': { file: 'src/v3_continuous.py', after: 'def preempt(self', lines: ['self.leave(request)', 'request.cached = 0', 'self.waiting.appendleft(request)', 'self.preemptions += 1'] },
  'v3-leave': { file: 'src/v3_continuous.py', after: 'def leave(self', lines: ['self.running.remove(request)', 'self.free += request.slots[:: self.block]', 'request.slots = []'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-plan', 'Who is in the next pass?'], ['v0-read', 'One pass']],
  [['v1-plan', 'Who is in the next pass?'], ['v1-read', 'One pass'], ['v1-size', 'How big are the notes?']],
  [['v2-plan', 'Who is in the next pass?'], ['v2-group', 'Put a group together'], ['v2-leave', 'Somebody is done'], ['v1-read', 'One pass, as in v1']],
  [['v3-plan', 'Who is in the next pass?'], ['v3-admit', 'Let in whoever fits'], ['v3-grow', 'Room for one word more'], ['v3-preempt', 'Send the newest one back'], ['v3-leave', 'Somebody is done']],
];
