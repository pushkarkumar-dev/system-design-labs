/* The lines of the lab that the page shows. They are read from the lab's source at build time, so they can never be old.
   `after`: search from there on. Each entry of `lines` is a piece of exactly one line. */
export const CODE = {
  'v0-order': { file: 'src/v0_dag.py', after: 'def in_order', lines: ['missing[node_id] = len(sources(node))', 'ready = [n for n in missing', 'for node_id in ready:', 'for waiting in after[node_id]:', 'missing[waiting] -= 1', 'if missing[waiting] == 0:', 'ready.append(waiting)'] },
  'v0-run': { file: 'src/v0_dag.py', after: 'def run(', lines: ['self.gpu.models.clear()', 'results = {}', 'for node_id in in_order(workflow):', 'inputs = self.collect(node, results)', 'self.load_models(inputs)', 'results[node_id] = call(node, inputs)'] },
  'v0-load': { file: 'src/v0_dag.py', after: 'def load_models', lines: ['for value in inputs.values():', 'if isinstance(value, Model):', 'self.gpu.use(value)'] },
  'gpu-use': { file: 'src/gpu.py', after: 'def move_in', lines: ['free = self.mb - self.used()', 'if model.mb > free:', 'raise OutOfMemory(', 'self.models.append(model)'] },
  'v1-recipe': { file: 'src/v1_cached.py', after: 'def recipe', lines: ['parts = [node["class_type"]]', 'for name, value in sorted(inputs.items()):', 'if is_link(value):', 'source, output = value', 'value = [keys[source], output]', 'parts.append([name, value])', 'text = json.dumps(parts)', 'return sha256('] },
  'v1-run': { file: 'src/v1_cached.py', after: 'keys, results = {}, {}', lines: ['key = recipe(node, keys)', 'if key in self.cache:', 'self.log.append(("cached", node_id))', 'else:', 'inputs = self.collect(node, results)', 'self.load_models(inputs)', 'self.cache[key] = call(node, inputs)'] },
  'v2-use': { file: 'src/v2_offload.py', after: 'def use(', lines: ['if model in self.models:', 'self.models.remove(model)', 'self.models.append(model)', 'return', 'while self.used() + model.mb > self.mb:', 'oldest = self.models[0]', 'self.move_out(oldest)', 'self.move_in(model)'] },
};
export const PIECES = [
  [['v0-order', 'Who is next'], ['v0-run', 'Run them one by one'], ['v0-load', 'Bring the models in']],
  [['v1-recipe', 'The recipe of a result'], ['v1-run', 'Look into the cache first'], ['gpu-use', 'Into the GPU, if it fits']],
  [['v2-use', 'Make room for a model'], ['v1-run', 'The cache, as in v1'], ['v1-recipe', 'The recipe, as in v1']],
];
