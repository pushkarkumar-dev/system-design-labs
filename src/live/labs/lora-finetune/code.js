/* Which lines of the lab the page shows. The lines themselves are read from the Python files when the site is built, so
   they are always the lab's. `after` says where to start, each entry of `lines` is a piece of exactly one line, in order.
   A line that is missing or not unique stops the build. */
export const CODE = {
  'v0-finetune': { file: 'src/v0_full.py', after: 'def finetune(', lines: ['def finetune(', 'model = copy.deepcopy(base)', 'for weight in model.parameters():', 'weight.requires_grad = True', 'run = train(model, rows', 'return model, run'] },
  'v0-train': { file: 'src/training.py', after: 'def train(', lines: ['optimizer = torch.optim.AdamW(', 'for _ in range(steps):', 'loss = summed_loss(', 'loss.backward()', 'optimizer.step()'] },
  'v0-answer': { file: 'src/v0_full.py', after: 'class WholeModels:', lines: ['def answer(self', 'model = self.models[customer]', 'return write('] },
  'v0-numbers': { file: 'src/v0_full.py', after: 'class WholeModels:', lines: ['def numbers_in_memory(', 'return sum(count_weights(model)'] },
  'v1-inject': { file: 'src/v1_lora.py', after: 'def inject_lora(', lines: ['def inject_lora(', 'for weight in model.parameters():', 'weight.requires_grad = False', 'for name in find_layers(', 'layer = model.get_submodule(name)', 'replace(model, name, LoraLayer(', 'return model'] },
  'v1-layer': { file: 'src/v1_lora.py', after: 'class LoraLayer(', lines: ['A = torch.zeros(rank, d_in)', 'A.uniform_(', 'B = torch.zeros(d_out, rank)', 'self.lora_A = nn.Parameter(', 'self.lora_B = nn.Parameter(', 'self.scaling = alpha / rank'] },
  'v1-forward': { file: 'src/v1_lora.py', after: 'class LoraLayer(', lines: ['def forward(self, x', 'narrow = x @ self.lora_A.T', 'update = narrow @ self.lora_B.T', 'return self.base(x)'] },
  'v1-merge': { file: 'src/v1_lora.py', after: 'def merge_lora(', lines: ['for name, layer in lora_layers(model)', 'update = layer.lora_B @ layer.lora_A', 'merged = copy.deepcopy(layer.base)', 'merged.weight.data =', 'replace(model, name, merged)'] },
  'v2-answer': { file: 'src/v2_swap.py', after: 'class AdapterServer:', lines: ['def answer(self', 'with self.lock:', 'self.wear(customer)', 'return write('] },
  'v2-wear': { file: 'src/v2_swap.py', after: 'class AdapterServer:', lines: ['def wear(self', 'if customer != self.wearing:', 'put_on(self.layers', 'self.wearing = customer', 'self.swaps += 1'] },
  'v2-numbers': { file: 'src/v2_swap.py', after: 'class AdapterServer:', lines: ['def numbers_in_memory(', 'return self.base_numbers + sum('] },
  'v3-forward': { file: 'src/v3_batch.py', after: 'class BatchLoraLayer(', lines: ['def forward(self, x', 'A = self.A[self.slots]', 'B = self.B[self.slots]', 'scaling = self.scaling[self.slots]', 'narrow = torch.bmm(x, A.mT)', 'update = torch.bmm(narrow, B.mT)', 'return self.base(x) + scaling * update'] },
  'v3-pass': { file: 'src/v3_batch.py', after: 'def one_pass(self)', lines: ['while self.waiting and len(self.active)', 'self.active.append(', 'layer.slots = slots', 'words = next_words(', 'for answer, word in zip(active, words):', 'self.take(answer, word)', 'self.active = [answer for answer in active'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-finetune', 'Teach a copy'], ['v0-train', 'One step of the training'], ['v0-answer', 'Answer a question'], ['v0-numbers', 'Count what is on the card']],
  [['v1-inject', 'Freeze, and put strips beside it'], ['v1-layer', 'The two strips'], ['v1-forward', 'One pass'], ['v1-merge', 'Press the strips into a copy'], ['v0-numbers', 'Count what is on the card']],
  [['v2-answer', 'Answer a question'], ['v2-wear', 'Change the strips'], ['v1-forward', 'One pass, as in v1'], ['v2-numbers', 'Count what is on the card']],
  [['v3-pass', 'The next word for everybody'], ['v3-forward', 'One pass, every row its own strips'], ['v1-layer', 'The two strips, as in v1']],
];
