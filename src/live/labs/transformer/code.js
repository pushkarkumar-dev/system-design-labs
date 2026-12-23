/* Which lines of the lab the page shows. The lines themselves are read from the Python files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of exactly one line, in order. A line that is missing or not unique stops the build. */
export const CODE = {
  'v0-attention': { file: 'src/v0_attention.py', after: 'def attention(', lines: ['d_k = q.size(-1)', 'scores = q @ k.transpose(-2, -1)', 'scores = scores / math.sqrt(d_k)', 'scores = scores.masked_fill(mask, -math.inf)', 'weights = F.softmax(scores, dim=-1)', 'kept = F.dropout(weights, dropout)', 'return kept @ v, weights'] },
  'v0-forward': { file: 'src/v0_attention.py', after: 'def forward(self, ids):', lines: ['x = self.token_emb(ids)', 'q = self.query(x)', 'k = self.key(x)', 'v = self.value(x)', 'mask = future(ids.size(1), ids.device)', 'seen, weights = attention(q, k, v, mask)', 'return self.lm_head(seen), [weights.unsqueeze(1)]'] },
  'v1-forward': { file: 'src/v1_transformer_block.py', after: 'class OneBlock(', lines: ['places = torch.arange(T, device=ids.device)', 'x = self.token_emb(ids) + self.pos_emb(places)', 'mask = future(T, ids.device)', 'x, weights = self.block(x, mask)', 'return self.lm_head(self.norm(x)), [weights]'] },
  'v1-block': { file: 'src/v1_transformer_block.py', after: 'class Block(', lines: ['seen, weights = self.attn(self.norm1(x), mask)', 'x = x + self.drop(seen)', 'thought = self.mlp(self.norm2(x))', 'x = x + self.drop(thought)', 'return x, weights'] },
  'v1-heads': { file: 'src/v1_transformer_block.py', after: 'What the heads saw, side by side', lines: ['def forward(self, x, mask):', 'q, k, v = self.split(x)', 'dropout = self.dropout if self.training else 0.0', 'seen, weights = attention(q, k, v, mask, dropout)', 'return self.join(seen), weights'] },
  'v2-forward': { file: 'src/v2_gpt.py', after: 'def forward(self, ids):', lines: ['x = self.token_emb(ids) + self.pos_emb(places)', 'x = self.drop(x)', 'looks = []', 'for block in self.blocks:', 'x, weights = block(x, self.mask[:T, :T])', 'looks.append(weights)', 'return self.lm_head(self.norm(x)), looks'] },
  'v2-sample': { file: 'src/v2_gpt.py', after: 'def sample(', lines: ['if temperature == 0:', 'return logits.argmax(dim=-1, keepdim=True)', 'vocab = logits.size(-1)', 'best, words = logits.topk(min(top_k or vocab, vocab))', 'probs = F.softmax(best / temperature, dim=-1)', 'pick = torch.multinomial(probs, 1, generator=rng)', 'return words.gather(-1, pick)'] },
  'v2-generate': { file: 'src/v2_gpt.py', after: 'def generate(', lines: ['for _ in range(count):', 'seen = ids[:, -model.window:]', 'logits, _ = model(seen)', 'new = sample(logits[:, -1], **choice)', 'ids = torch.cat([ids, new], dim=1)'] },
  'v3-add': { file: 'src/v3_kv_cache.py', after: 'def add(self, layer, k, v):', lines: ['end = self.length + k.size(2)', 'self.k[layer, :, :, self.length:end] = k', 'self.v[layer, :, :, self.length:end] = v', 'all_k = self.k[layer, :, :, :end]', 'all_v = self.v[layer, :, :, :end]', 'return all_k, all_v'] },
  'v3-read': { file: 'src/v3_kv_cache.py', after: 'def read(model, ids, cache):', lines: ['start = cache.length', 'end = start + ids.size(1)', 'places = torch.arange(start, end, device=ids.device)', 'for layer, block in enumerate(model.blocks):', 'q, k, v = block.attn.split(block.norm1(x))', 'k, v = cache.add(layer, k, v)', 'seen, _ = attention(q, k, v, mask)', 'cache.length = end'] },
  'v3-generate': { file: 'src/v3_kv_cache.py', after: 'def generate(', lines: ['cache.length = 0  # forget the last text', 'new = ids[:, -model.window:]', 'for _ in range(count):', 'logits = read(model, new, cache)', 'new = sample(logits[:, -1], **choice)', 'ids = torch.cat([ids, new], dim=1)', 'if cache.length == model.window:', 'cache.length = 0  # full: every word moves to another place', 'new = ids[:, -model.window:]'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-attention', 'Look back, and take a share'], ['v0-forward', 'From the words to a guess']],
  [['v1-forward', 'Give every word a place'], ['v1-heads', 'Four looks at the same time'], ['v1-block', 'Look, then think']],
  [['v2-forward', 'One block after the other'], ['v2-generate', 'Write a text, word by word'], ['v2-sample', 'Pick the next word']],
  [['v3-generate', 'Write, and read only what is new'], ['v3-read', 'Read the new words'], ['v3-add', 'Remember them']],
];
