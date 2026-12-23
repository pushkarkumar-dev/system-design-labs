/* Which lines of the lab the page shows. The lines themselves are read from the Python files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. A line that is missing or not unique stops the build. */
export const CODE = {
  'v0-quantize': { file: 'src/v0_int8.py', after: 'def quantize(', lines: ['def quantize(weights)', 'scale = largest(weights) / np.float32(127)', 'levels = np.round(weights / scale)', 'return scale.tobytes() + levels.astype(np.int8)'] },
  'v0-restore': { file: 'src/v0_int8.py', after: 'def restore(', lines: ['def restore(data, count)', 'scale = np.frombuffer(data[:4], np.float32)', 'levels = np.frombuffer(data[4:], np.int8)', 'return (levels * scale)[:count]'] },
  'v0-largest': { file: 'src/v0_int8.py', after: 'def largest(', lines: ['def largest(weights)', 'size = np.abs(weights).max()', 'return size if size > 0 else np.float32(1)'] },
  'v1-quantize': { file: 'src/v1_int4.py', after: 'def quantize(', lines: ['def quantize(weights)', 'scale = largest(weights) / np.float32(7)', 'levels = np.round(weights / scale)', 'return scale.tobytes() + pack(levels)'] },
  'v1-pack': { file: 'src/v1_int4.py', after: 'def pack(', lines: ['def pack(levels)', 'if len(levels) % 2:', 'levels = np.append(levels, 0)', 'halves = levels.astype(np.int8).view(np.uint8)', 'first = halves[0::2]', 'second = halves[1::2]', 'return (first | second << 4).tobytes()'] },
  'v2-quantize': { file: 'src/v2_groups.py', after: 'def quantize(', lines: ['groups = in_groups(weights)', 'size = np.abs(groups).max(axis=1)', 'size[size == 0] = 1', 'scales = size / np.float32(7)', 'levels = np.round(groups / scales[:, None])', 'return scales.tobytes() + pack(levels.ravel())'] },
  'v2-restore': { file: 'src/v2_groups.py', after: 'def restore(', lines: ['number = -(-count // GROUP)', 'scales = np.frombuffer(data[: 4 * number]', 'levels = unpack(data[4 * number :])', 'groups = levels.reshape(number, GROUP)', 'return (groups * scales[:, None]).ravel()[:count]'] },
  'v3-scale': { file: 'src/v3_blocks.py', after: 'def quantize(', lines: ['groups = in_groups(weights)', 'farthest = np.abs(groups).argmax(axis=1)', 'peak = groups[np.arange(len(groups)), farthest]', 'scales = peak / np.float32(-8)'] },
  'v3-levels': { file: 'src/v3_blocks.py', after: 'steps = np.where', lines: ['steps = np.where(scales == 0, 1, scales)', 'levels = np.floor(groups / steps[:, None] + 8.5)', 'levels = levels.clip(max=15)', 'levels = levels.astype(np.uint8)'] },
  'v3-block': { file: 'src/v3_blocks.py', after: 'blocks = np.empty', lines: ['blocks = np.empty(len(groups), BLOCK)', 'blocks["scale"] = scales', 'blocks["levels"] = levels[:, :16]', 'return blocks.tobytes()'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-quantize', 'Weights to bytes'], ['v0-restore', 'Bytes to weights'], ['v0-largest', 'How far the ruler reaches']],
  [['v1-quantize', 'Weights to bytes'], ['v1-pack', 'Two weights in one byte']],
  [['v2-quantize', 'A ruler for every group'], ['v2-restore', 'Back again']],
  [['v3-scale', 'The scale of a block'], ['v3-levels', 'The levels'], ['v3-block', 'The block']],
];
