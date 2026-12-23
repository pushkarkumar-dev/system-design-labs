/* The three executors of the lab in small, with the same rules as labs/comfyui-executor/src, and the same stand-ins for the
   models. No pictures of the page here. `log` says what a run did, one entry after the other, and that is what the page
   plays. check.mjs compares the log, the keys and the finished pictures with the Python code. */

/* the default workflow of ComfyUI, as in examples/workflow_api.json. ["4", 0] is a cable: the first output of node 4 */
export const WORKFLOW = {
  3: { class_type: 'KSampler', inputs: { seed: 5, steps: 20, cfg: 8, sampler_name: 'euler', scheduler: 'normal', denoise: 1, model: ['4', 0], positive: ['6', 0], negative: ['7', 0], latent_image: ['5', 0] } },
  4: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'photo.safetensors' } },
  5: { class_type: 'EmptyLatentImage', inputs: { width: 64, height: 64, batch_size: 1 } },
  6: { class_type: 'CLIPTextEncode', inputs: { text: 'a cat on a red sofa', clip: ['4', 1] } },
  7: { class_type: 'CLIPTextEncode', inputs: { text: 'text, watermark', clip: ['4', 1] } },
  8: { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['4', 2] } },
  9: { class_type: 'SaveImage', inputs: { filename_prefix: 'cat', images: ['8', 0] } },
};
export const PARTS = { model: 5135, clip: 1635, vae: 167 }, MB = 12000;             // megabytes
/* the workflow with other settings */
export const order = ({ seed = 5, text = 'a cat on a red sofa', avoid = 'text, watermark', file = 'photo', name = 'cat' } = {}) => { const w = structuredClone(WORKFLOW); w[3].inputs.seed = seed; w[6].inputs.text = text; w[7].inputs.text = avoid; w[4].inputs.ckpt_name = file + '.safetensors'; w[9].inputs.filename_prefix = name; return w; };

/* ---------- what the nodes do ---------- */
const UTF8 = new TextEncoder(), TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xEDB88320 : n >>> 1; return n >>> 0; });
const crc32 = (bytes) => { let c = 0xFFFFFFFF; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }, said = (v) => (Array.isArray(v) ? `[${v.join(', ')}]` : String(v));
/* `count` numbers from 0 to 255 that depend on `what`, and on nothing else */
export function numbers(count, ...what) { let x = 1 + crc32(UTF8.encode(what.map(said).join('|'))) % 2147483646; return Array.from({ length: count }, () => (x = x * 48271 % 2147483647) % 256); }
/* the picture that the sampler works on, after so many of its steps */
export function sample({ model, seed, steps, cfg, sampler_name, scheduler, positive, negative, latent_image, denoise = 1 }, after = steps) {
  const wide = latent_image[0].length, count = latent_image.length * wide, noise = numbers(count, seed), goal = numbers(count, model.file, seed, cfg, sampler_name, scheduler, positive, negative);
  return latent_image.map((line, y) => line.map((v, x) => { v += denoise * noise[y * wide + x]; const mirrored = Math.min(x, wide - 1 - x); for (let i = 0; i < after; i++) v += (goal[y * wide + mirrored] - v) / 5; return v; }));
}
export const NODES = {
  CheckpointLoaderSimple: ({ ckpt_name }) => Object.entries(PARTS).map(([part, mb]) => ({ file: ckpt_name, part, mb })),
  CLIPTextEncode: ({ clip, text }) => [numbers(8, clip.file, text)],
  EmptyLatentImage: ({ width, height }) => [Array.from({ length: height >> 3 }, () => new Array(width >> 3).fill(0))],
  KSampler: (inputs) => [sample(inputs)],
  VAEDecode: ({ samples, vae }) => { const bright = numbers(1, vae.file)[0]; return [samples.map((line) => line.map((v) => Math.min(255, Math.trunc((9 * v + bright) / 10 + .5))))]; },  // one number for each square of 8 x 8
  SaveImage: ({ images, filename_prefix }) => [{ name: filename_prefix, pixels: images }],
};
const isModel = (v) => !!v && v.mb !== undefined, same = (a, b) => a.file === b.file && a.part === b.part, isLink = (v) => Array.isArray(v) && typeof v[0] === 'string';

/* ---------- the order of the nodes (Kahn) ---------- */
export function inOrder(workflow) {
  const missing = {}, after = {}; for (const [id, node] of Object.entries(workflow)) { const from = [...new Set(Object.values(node.inputs).filter(isLink).map((v) => v[0]))]; missing[id] = from.length; for (const s of from) (after[s] ||= []).push(id); }
  const ready = Object.keys(workflow).filter((id) => !missing[id]); for (const id of ready) for (const w of after[id] || []) if (!--missing[w]) ready.push(w); return ready;
}

/* ---------- the recipe of a result ---------- */
/* JSON as Python writes it, and SHA-256 */
const dumps = (v) => (Array.isArray(v) ? `[${v.map(dumps).join(', ')}]` : typeof v === 'string' ? JSON.stringify(v).replace(/[^ -~]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) : String(v));
const PRIMES = (() => { const p = []; for (let n = 2; p.length < 64; n++) if (p.every((q) => n % q)) p.push(n); return p; })(), part = (v) => ((v - Math.floor(v)) * 4294967296) | 0, K = PRIMES.map((p) => part(Math.cbrt(p))), H = PRIMES.slice(0, 8).map((p) => part(Math.sqrt(p)));
export function sha256(text) {
  const m = [...UTF8.encode(text)], bits = m.length * 8; m.push(128); while (m.length % 64 !== 56) m.push(0); for (let i = 7; i >= 0; i--) m.push(Math.floor(bits / 2 ** (8 * i)) & 255); const h = [...H], rot = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < m.length; o += 64) {
    const w = Array.from({ length: 16 }, (_, i) => (m[o + i * 4] << 24) | (m[o + i * 4 + 1] << 16) | (m[o + i * 4 + 2] << 8) | m[o + i * 4 + 3]); for (let i = 16; i < 64; i++) { const a = w[i - 15], b = w[i - 2]; w[i] = (w[i - 16] + (rot(a, 7) ^ rot(a, 18) ^ (a >>> 3)) + w[i - 7] + (rot(b, 17) ^ rot(b, 19) ^ (b >>> 10))) | 0; }
    let [a, b, c, d, e, f, g, z] = h; for (let i = 0; i < 64; i++) { const t = (z + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, u = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0; [z, g, f, e, d, c, b, a] = [g, f, e, (d + t) | 0, c, b, a, (t + u) | 0]; }
    [a, b, c, d, e, f, g, z].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
/* wire: false is the mistake of a mission: the name of the cable goes into the recipe, and not what comes through it */
export const recipe = (node, keys, { wire = true } = {}) => sha256(dumps([node.class_type, ...Object.entries(node.inputs).sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, v]) => [name, isLink(v) && wire ? [keys[v[0]], v[1]] : v])]));

/* ---------- v0, v1 and v2 ---------- */
/* how: the mistakes of the missions. { wire: false } see recipe, { once: true } only one model makes room, and nobody looks again */
export function createExecutor({ version = 0, mb = MB, how = {} } = {}) {
  const E = { version, mb, log: [], models: [], cache: new Map(), keys: {} }, used = () => E.models.reduce((a, m) => a + m.mb, 0), note = (what, thing, more) => E.log.push({ what, thing, models: [...E.models], ...more });
  const free = () => E.mb - used(), full = (m, mb) => { note('full', m, { free: mb }); throw new Error('full'); };
  function use(m) {
    const here = E.models.findIndex((o) => same(o, m)); if (here >= 0) { if (version > 1) E.models.push(...E.models.splice(here, 1)); return; }
    if (version > 1) { if (m.mb > E.mb) full(m, E.mb); while (free() < m.mb) { const oldest = E.models.shift(); note('out', oldest); if (how.once) break; } }
    if (m.mb > free()) full(m, free()); E.models.push(m); note('in', m);
  }
  /* the outputs of every node, or { failed: model, results so far } */
  E.run = (workflow) => {
    E.log = []; E.keys = {}; const results = {}; if (!version) E.models = [];
    try {
      for (const id of inOrder(workflow)) {
        const node = workflow[id], inputs = Object.fromEntries(Object.entries(node.inputs).map(([name, v]) => [name, isLink(v) ? results[v[0]][v[1]] : v])), key = version ? (E.keys[id] = recipe(node, E.keys, how)) : null;
        if (version && E.cache.has(key)) { results[id] = E.cache.get(key); note('cached', id); continue; }
        Object.values(inputs).filter(isModel).forEach(use); results[id] = NODES[node.class_type](inputs); if (version) E.cache.set(key, results[id]); note('ran', id);
      }
    } catch (e) { if (e.message !== 'full') throw e; return { failed: E.log.at(-1).thing, results }; }
    return { results, image: results[9][0] };
  };
  E.used = used; return E;
}
/* what a run cost: nodes that ran, megabytes that moved in */
export const cost = (log) => ({ ran: log.filter((e) => e.what === 'ran').length, mb: log.reduce((a, e) => a + (e.what === 'in' ? e.thing.mb : 0), 0) });
