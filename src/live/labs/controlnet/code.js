/* Which lines of the lab the page shows. The lines themselves are read from the Python files when the site is built, so
   they are always the lab's. `after` says where to start, each entry of `lines` is a piece of exactly one line, in order.
   A line that is missing or not unique stops the build. */
export const CODE = {
  'v0-guess': { file: 'src/v0_base.py', after: 'def guess_noise(', lines: ['def guess_noise(', 'clue = base.clue(time, word)', 'bridges = base.encoder(x, clue)', 'return base.decoder(bridges, clue)'] },
  'v0-draw': { file: 'src/diffusion.py', after: 'def draw(', lines: ['x = noise', 'for i, time in enumerate(times):', 'guess = guess_noise(x', 'clean = (x', 'x = left.sqrt() * clean'] },
  'v1-copy': { file: 'src/v1_copy.py', after: 'class Control(', lines: ['self.encoder = copy.deepcopy', 'self.encoder.requires_grad_(True)', 'self.read = conv(1', 'self.joins = nn.ModuleList([', 'nn.Conv2d(width, width, 1)', '])'] },
  'v1-guess': { file: 'src/v1_copy.py', after: 'def guess_noise(', lines: ['def guess_noise(', 'bridges = base.encoder(x, clue)', 'extra = control(', 'bridges = [h + more', 'return base.decoder(bridges, clue)'] },
  'v2-zero': { file: 'src/v2_zero.py', after: 'class ZeroControl(', lines: ['class ZeroControl(', 'super().__init__(base)', 'new = [*self.read.parameters()', 'for weight in new:', 'nn.init.zeros_(weight)'] },
  'v2-train': { file: 'src/training.py', after: 'def train(', lines: ['x = add_noise(', 'guess = guess_noise(', 'loss = F.mse_loss(', 'loss.backward()', 'optimizer.step()'] },
  'v3-add': { file: 'src/v3_many.py', after: 'def guess_noise(', lines: ['bridges = base.encoder(x, clue)', 'for control, drawing, scale in controls:', 'extra = control(x, clue, drawing)', 'bridges = [', 'h + scale * more', 'for h, more in zip', ']', 'return base.decoder(bridges, clue)'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-guess', 'One guess: which part is noise'], ['v0-draw', 'Twenty guesses make a picture']],
  [['v1-copy', 'Copy the encoder, add joins'], ['v1-guess', 'Add what the copy says']],
  [['v2-zero', 'The new layers start at zero'], ['v2-train', 'One step of the training'], ['v1-guess', 'Add what the copy says, as in v1']],
  [['v3-add', 'Add every copy, each with a scale']],
];
