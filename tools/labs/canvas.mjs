/* A canvas without a browser, for tools/labs_check.mjs. It draws nothing. It remembers every word with its place and
   size, and stops at a number that is not a number. The widths of the letters were measured once in Chrome (Archivo). */
const WIDE = {
  500: [20,28,41,58,52,96,71,23,36,36,41,63,29,33,29,30,57,55,57,57,57,57,57,56,57,57,31,31,63,63,63,59,100,69,70,72,73,67,61,79,73,27,57,68,55,85,73,79,67,79,72,67,61,73,66,94,68,67,63,32,30,32,63,50,20,55,58,53,58,55,29,57,57,24,24,53,24,86,57,58,58,58,35,52,31,57,52,74,53,52,50,37,25,37,63],
  600: [20,29,44,58,54,97,73,25,36,36,41,64,30,33,30,30,58,58,58,58,58,58,58,58,58,58,34,34,64,64,64,61,100,71,71,72,73,67,61,79,73,28,59,70,57,84,73,78,67,78,72,67,62,72,67,95,69,68,63,34,30,34,64,51,21,56,59,55,59,56,31,59,58,25,25,54,25,86,58,60,59,59,36,54,31,58,53,76,55,53,51,39,25,39,64],
  700: [20,30,46,60,56,97,76,25,36,36,41,64,31,33,31,30,60,60,60,60,60,60,60,60,60,60,34,34,64,64,64,61,100,72,72,73,74,68,62,80,75,30,60,73,59,87,75,79,68,79,73,68,64,75,69,96,71,70,65,35,30,35,64,52,23,58,61,57,61,58,32,61,60,27,26,57,27,89,60,61,61,61,38,56,34,60,55,80,57,55,52,39,25,39,64],
  750: [19,31,46,61,57,98,79,26,37,37,41,65,31,33,31,30,61,61,61,61,61,61,61,61,61,61,33,33,65,65,65,61,100,74,73,74,75,69,63,81,77,32,62,75,61,89,77,80,69,80,74,69,66,77,71,97,72,72,67,36,30,36,65,53,24,60,62,59,62,60,34,62,62,28,28,59,28,91,62,62,62,62,39,57,36,61,56,83,59,56,53,39,26,39,65]
};
export function widthOf(text, font) {
  const [, weight, size, family] = font.match(/^(\d+) ([\d.]+)px (.*)$/) || [, 500, 10, '']; if (/mono|Menlo/i.test(family)) return [...text].length * size * .602;
  const row = WIDE[weight <= 500 ? 500 : weight <= 600 ? 600 : weight <= 700 ? 700 : 750]; let n = 0; for (const c of text) n += row[c.codePointAt(0) - 32] ?? 62; return n * size / 100;
}
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];

export class Ctx {
  constructor() { this.words = []; this.bad = null; this.m = [1, 0, 0, 1, 0, 0]; this.stack = []; this.font = '500 10px sans-serif'; this.textAlign = 'left'; this.globalAlpha = 1; this.calls = 0; }
  num(name, ...l) { this.calls++; for (const v of l) if (typeof v !== 'number' || !Number.isFinite(v)) { this.bad ??= `${name}(${l.map((x) => (typeof x === 'number' ? +x.toFixed(1) : String(x))).join(', ')})`; return; } }
  save() { this.stack.push([this.m, this.font, this.textAlign, this.globalAlpha]); } restore() { const s = this.stack.pop(); if (s) [this.m, this.font, this.textAlign, this.globalAlpha] = s; }
  setTransform(...l) { this.num('setTransform', ...l); this.m = l; } translate(x, y) { this.num('translate', x, y); this.m = mul(this.m, [1, 0, 0, 1, x, y]); } scale(x, y) { this.num('scale', x, y); this.m = mul(this.m, [x, 0, 0, y, 0, 0]); } rotate(a) { this.num('rotate', a); this.m = mul(this.m, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]); }
  createLinearGradient(...l) { this.num('createLinearGradient', ...l); return { addColorStop: (p, c) => { this.num('addColorStop', p); if (/NaN|undefined/.test(c)) this.bad ??= `color ${c}`; } }; } createRadialGradient(...l) { return this.createLinearGradient(...l); }
  measureText(t) { return { width: widthOf(String(t), this.font) }; } drawImage(img, ...l) { this.num('drawImage', ...l); if (!img) this.bad ??= 'drawImage without a picture'; } setLineDash(l) { this.num('setLineDash', ...l); } clearRect() { this.words = []; } strokeText() {}
  fillText(t, x, y) {
    this.num('fillText', x, y); t = String(t); if (/undefined|NaN|\[object/.test(t)) this.bad ??= `the words "${t}"`; const size = +this.font.match(/([\d.]+)px/)[1], w = widthOf(t, this.font), l = this.textAlign === 'center' ? x - w / 2 : this.textAlign === 'right' ? x - w : x, m = this.m, s = Math.hypot(m[0], m[1]), p = [m[0] * l + m[2] * y + m[4], m[1] * l + m[3] * y + m[5]];
    this.words.push({ t, size: size * s, x: p[0], y: p[1] - size * s * .73, w: w * s, h: size * s * .75, a: this.globalAlpha });
  }
}
for (const name of ['fillRect', 'strokeRect', 'moveTo', 'lineTo', 'arc', 'ellipse', 'rect', 'bezierCurveTo', 'quadraticCurveTo', 'arcTo']) Ctx.prototype[name] = function (...l) { this.num(name, ...l.filter((v) => typeof v !== 'boolean')); };
Ctx.prototype.roundRect = function (x, y, w, h) { this.num('roundRect', x, y, w, h); };
for (const name of ['beginPath', 'closePath', 'fill', 'stroke', 'clip']) Ctx.prototype[name] = function () {};
for (const name of ['fillStyle', 'strokeStyle']) Object.defineProperty(Ctx.prototype, name, { set(v) { if (typeof v === 'string' && /NaN|undefined/.test(v)) this.bad ??= `${name} ${v}`; this['_' + name] = v; }, get() { return this['_' + name]; } });

export function fakeCanvas(W, H) { const ctx = new Ctx(); return { ctx, width: W, height: H, style: {}, getContext: () => ctx, getBoundingClientRect: () => ({ left: 0, top: 0, right: W, bottom: H, width: W, height: H }), addEventListener() {}, removeEventListener() {}, setAttribute() {} }; }
/* what the engines need from a browser */
export function fakeBrowser(rem = 16) {
  const turn = { fn: null }; globalThis.document ??= { createElement: () => fakeCanvas(64, 64), documentElement: {}, hidden: false, addEventListener() {}, removeEventListener() {} }; globalThis.devicePixelRatio = 1; globalThis.getComputedStyle = () => ({ fontSize: rem + 'px' });
  globalThis.ResizeObserver = globalThis.IntersectionObserver = class { observe() {} disconnect() {} }; globalThis.requestAnimationFrame = (fn) => { turn.fn = fn; return 1; }; globalThis.cancelAnimationFrame = () => {}; return turn;
}
