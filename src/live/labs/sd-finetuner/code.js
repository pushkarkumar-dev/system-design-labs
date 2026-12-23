/* Which lines of the lab the page shows. They are read from the Python files when the site is built. `after` says where to
   start, each entry of `lines` is a piece of exactly one line, in order. */
const V3 = 'src/v3_lora.py', TRAIN = 'src/training.py';
export const CODE = {
  'v0-teach': { file: 'src/v0_finetune.py', after: 'def teach(', lines: ['def teach(base, pictures', 'model = copy.deepcopy(base)', 'model.requires_grad_(True)', 'train(model, [', 'Lesson("a dog", pictures)', '], **how)', 'return model'] },
  train: { file: TRAIN, after: 'def train(', lines: ['optimizer = torch.optim.Adam(', 'for step in range(steps):', 'loss = sum(', 'lesson.weight * loss_of(', 'for lesson in lessons)', 'optimizer.zero_grad()', 'loss.backward()', 'optimizer.step()'] },
  loss: { file: TRAIN, after: 'def loss_of(', lines: ['def loss_of(', 'count = len(', 'which = torch.randint(', 'time = torch.randint(', 'noise = torch.randn(', 'noisy = add_noise(', 'guess = model(', 'return F.mse_loss('] },
  draw: { file: 'src/diffusion.py', after: 'def draw(', lines: ['x = torch.randn(', 'for i, time in enumerate(times):', 'noise = model(', 'kept = LEFT[time]', 'clean = (x -', 'x = left.sqrt() * clean'] },
  'v1-teach': { file: 'src/v1_rare_word.py', after: 'def teach(', lines: ['def teach(base, pictures', 'model = copy.deepcopy(base)', 'model.requires_grad_(True)', 'train(model, [', 'Lesson("a sks dog", pictures)', '], **how)', 'return model'] },
  'v2-teach': { file: 'src/v2_prior.py', after: 'def teach(', lines: ['model = copy.deepcopy(base)', 'model.requires_grad_(True)', 'others = draw(base, "a dog", count=200)', 'train(model, [', 'Lesson("a sks dog", pictures),', 'Lesson("a dog", others),', 'return model'] },
  'v3-teach': { file: V3, after: 'def teach(', lines: ['model = put_strips_on(base', 'others = draw(base, "a dog", count=200)', 'train(model, [', 'Lesson("a sks dog", pictures),', 'Lesson("a dog", others),', 'return model'] },
  'v3-put': { file: V3, after: 'def put_strips_on(', lines: ['model = same_weights(base)', 'model.requires_grad_(False)', 'for name in find_layers(', 'layer = model.get_submodule(name)', 'replace(model, name, Strips('] },
  'v3-strips': { file: V3, after: 'class Strips(', lines: ['A = torch.zeros(rank, base.in_features)', 'A.uniform_(', 'B = torch.zeros(base.out_features, rank)', 'self.scaling = alpha / rank', 'def forward(self, x', 'narrow = x @ self.A.T', 'update = narrow @ self.B.T', 'return self.base(x)'] },
  'v3-save': { file: V3, after: 'def save(', lines: ['def save(model', 'layers = strips_of(model)', 'torch.save({', '"base": fingerprint(layers),', '"A": {n:', '"B": {n:'] },
};
export const PIECES = [
  [['v0-teach', 'Teach it with "a dog"'], ['train', 'The training loop'], ['loss', 'What one step asks'], ['draw', 'Draw from noise']],
  [['v1-teach', 'Give the dog a name'], ['train', 'The training loop, as in v0'], ['loss', 'What one step asks'], ['draw', 'Draw from noise']],
  [['v2-teach', 'Repeat ordinary dogs beside it'], ['train', 'The training loop'], ['loss', 'What one step asks'], ['draw', 'Draw the ordinary dogs']],
  [['v3-teach', 'The same lessons, frozen model'], ['v3-put', 'Freeze, then add strips'], ['v3-strips', 'The two strips'], ['v3-save', 'The small file']],
];
