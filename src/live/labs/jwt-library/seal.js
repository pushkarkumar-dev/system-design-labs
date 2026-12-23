/* What is drawn for this lab alone: the wax seal, the key and the thief.
   The flower in the wax is worked out from 32 real bytes: the HMAC of the letter, or the fingerprint that the login server has
   signed. The same letter and the same key give the same flower. One other word gives a completely different one. */
import { blend, clamp, lerp, rgba } from '../../ink.js';

const DARK = [22, 12, 8], WHITE = [255, 255, 255], TURN = Math.PI * 2;
/* one petal, r away from the middle, s big. The x axis points outwards */
const PETAL = [
  (g, r, s) => { g.moveTo(r - s * 1.35, 0); g.quadraticCurveTo(r, s * .95, r + s * 1.35, 0); g.quadraticCurveTo(r, -s * .95, r - s * 1.35, 0); },
  (g, r, s) => { g.moveTo(r + s * .72, 0); g.arc(r, 0, s * .72, 0, TURN); },
  (g, r, s) => { g.moveTo(r - s * 1.2, 0); g.lineTo(r, s * .62); g.lineTo(r + s * 1.2, 0); g.lineTo(r, -s * .62); g.closePath(); },
  (g, r, s) => { g.moveTo(r - s * .5, -s); g.quadraticCurveTo(r + s * 1.5, 0, r - s * .5, s); g.quadraticCurveTo(r + s * .4, 0, r - s * .5, -s); },
  (g, r, s) => { g.rect(r - s * 1.25, -s * .3, s * 2.5, s * .6); },
  (g, r, s) => { g.moveTo(r + s * .6, 0); g.lineTo(r - s, s * .85); g.lineTo(r - s * .45, 0); g.lineTo(r - s, -s * .85); g.closePath(); },
];
/* the flower as one path around 0, 0 */
export function flower(g, b, R, fine = true) {
  const around = (n, turn, fn) => { for (let i = 0; i < n; i++) { g.save(); g.rotate(turn + i * TURN / n); fn(); g.restore(); } }, n1 = 5 + b[0] % 8, r1 = .58 + (b[2] % 5) * .02, s1 = clamp(Math.PI * r1 / n1 * .86, .08, .2), n2 = 3 + b[4] % 7, r2 = .29 + (b[6] % 4) * .02, s2 = clamp(Math.PI * r2 / n2 * .8, .07, .15);
  g.beginPath(); around(n1, -Math.PI / 2, () => PETAL[b[1] % 6](g, r1 * R, s1 * R)); if (!fine) { g.moveTo(R * .3, 0); g.arc(0, 0, R * .3, 0, TURN); return; }
  around(n2, -Math.PI / 2 + b[7] / 256 * TURN / n2, () => PETAL[b[5] % 6](g, r2 * R, s2 * R)); if (b[8] % 3) around(n1, -Math.PI / 2 + Math.PI / n1, () => PETAL[1](g, (.45 + b[9] % 3 * .13) * R, .045 * R));
  const c = b[10] % 4; if (c === 0) { g.moveTo(R * .1, 0); g.arc(0, 0, R * .1, 0, TURN); } else around(2 + c, -Math.PI / 2, () => PETAL[(b[11] % 2) * 2](g, R * .065, R * .06));
}
/* a drop of wax, never quite round */
function drop(g, R, b) { g.beginPath(); const N = 40, r = (i) => { const a = i / N * TURN; return R * (1 + .035 * Math.sin(a * 3 + b[12]) + .026 * Math.sin(a * 5 + b[13]) + .018 * Math.sin(a * 9 + b[14])); }, p = (i) => [Math.cos(i / N * TURN) * r(i % N), Math.sin(i / N * TURN) * r(i % N)]; let q = p(N - 1), m = p(0); g.moveTo((q[0] + m[0]) / 2, (q[1] + m[1]) / 2); for (let i = 0; i < N; i++) { const next = p((i + 1) % N); m = p(i); g.quadraticCurveTo(m[0], m[1], (m[0] + next[0]) / 2, (m[1] + next[1]) / 2); } g.closePath(); }

/* the seal. tone: which key made it. crack 0..1: it does not fit, and falls apart */
export function wax(g, x, y, R, tone, b, { crack = 0, plain = false } = {}) {
  const body = () => {
    const f = g.createRadialGradient(-R * .35, -R * .45, R * .1, 0, 0, R * 1.12); f.addColorStop(0, rgba(blend(tone, WHITE, .3))); f.addColorStop(.5, rgba(blend(tone, DARK, .1))); f.addColorStop(1, rgba(blend(tone, DARK, .5))); drop(g, R, b); g.fillStyle = f; g.fill(); g.lineWidth = Math.max(.8, R * .03); g.strokeStyle = rgba(blend(tone, DARK, .72)); g.stroke();
    if (R < 6) return; const rim = R * .84, w = Math.max(1, R * .05); g.lineWidth = w; g.strokeStyle = rgba(blend(tone, DARK, .55), .9); g.beginPath(); g.arc(-w * .3, -w * .4, rim, 0, TURN); g.stroke(); g.strokeStyle = rgba(blend(tone, WHITE, .5), .75); g.lineWidth = w * .6; g.beginPath(); g.arc(w * .45, w * .55, rim, 0, TURN); g.stroke(); if (plain) return;
    const d = Math.max(.5, R * .028), fine = R > 11; g.save(); g.translate(d, d * 1.2); flower(g, b, R, fine); g.fillStyle = rgba(blend(tone, WHITE, .62), .85); g.fill(); g.restore(); flower(g, b, R, fine); g.fillStyle = rgba(blend(tone, DARK, .68)); g.fill();
  };
  g.save(); g.translate(x, y); g.fillStyle = 'rgba(3,7,11,.45)'; g.beginPath(); g.ellipse(R * .08, R * .16, R * 1.02, R * 1.02, 0, 0, TURN); g.fill();
  if (crack < .02) body(); else for (const side of [-1, 1]) { g.save(); g.translate(side * R * .2 * crack, side * R * .05 * crack); g.rotate(side * .16 * crack); g.beginPath(); g.moveTo(side * R * 1.6, -R * 1.6); g.lineTo(R * .1, -R * 1.6); for (const [q, z] of [[-.14, -.62], [.13, -.24], [-.12, .16], [.16, .55]]) g.lineTo(q * R, z * R); g.lineTo(-R * .06, R * 1.6); g.lineTo(side * R * 1.6, R * 1.6); g.closePath(); g.clip(); body(); g.restore(); }
  g.restore();
}
/* what the shop works out itself: the same flower in light, without wax. over 0..1: it lies on the wax, and the dark plate is gone */
export function print(g, x, y, R, b, over = 0, color = [236, 243, 249]) {
  g.save(); g.translate(x, y); g.beginPath(); g.arc(0, 0, R, 0, TURN); g.fillStyle = `rgba(8,15,23,${.92 * (1 - over)})`; g.fill(); g.lineWidth = Math.max(1, R * .035); g.strokeStyle = rgba(color, .9); g.setLineDash([R * .16, R * .1]); g.stroke(); g.setLineDash([]); flower(g, b, R, R > 11); g.fillStyle = rgba(color, .97); g.fill(); if (over > 0) { g.lineWidth = R * .035 * over; g.strokeStyle = `rgba(22,12,8,${.8 * over})`; g.stroke(); } g.restore();
}
/* a key. shut: this one can seal, and nobody may see it. Not shut: it only checks, and may lie around */
export function key(g, x, y, s, tone, shut = true, turn = 0) {
  g.save(); g.translate(x, y); g.rotate(turn); const r = s * .27, line = () => { g.beginPath(); g.moveTo(-s * .5 + r * 2, -s * .075); g.lineTo(s * .5, -s * .075); g.lineTo(s * .5, s * .2); g.lineTo(s * .38, s * .2); g.lineTo(s * .38, s * .075); g.lineTo(s * .28, s * .075); g.lineTo(s * .28, s * .16); g.lineTo(s * .17, s * .16); g.lineTo(s * .17, s * .075); g.lineTo(-s * .5 + r * 2, s * .075); g.closePath(); }, ring = (q) => { g.beginPath(); g.arc(-s * .5 + r, 0, r * q, 0, TURN); };
  g.lineJoin = 'round'; g.strokeStyle = 'rgba(5,9,14,.92)'; g.lineWidth = s * .17; ring(.86); g.stroke(); line(); g.stroke(); g.strokeStyle = rgba(tone); g.fillStyle = shut ? rgba(tone) : 'rgba(8,15,23,1)';
  if (shut) { line(); g.fill(); g.lineWidth = r * .62; ring(.7); g.stroke(); } else { g.lineWidth = Math.max(1.2, s * .05); line(); g.fill(); g.stroke(); ring(.92); g.fill(); g.stroke(); ring(.42); g.stroke(); } g.restore();
}
/* the thief: a person with a cap and a mask */
export const thief = [62, ({ g, S, X, Y, tone }) => {
  const h = 40, coat = tone([58, 64, 82], S.pulse * .5), c = (r, q, w) => { g.beginPath(); g.ellipse(X, Y - h - q, r, w, 0, 0, TURN); }; g.lineWidth = .9; g.strokeStyle = 'rgba(190,210,230,.4)'; g.beginPath(); g.moveTo(X - 15, Y); g.quadraticCurveTo(X - 13, Y - h + 7, X, Y - h + 4); g.quadraticCurveTo(X + 13, Y - h + 7, X + 15, Y); g.ellipse(X, Y, 15, 6.6, 0, 0, Math.PI); g.closePath(); g.fillStyle = coat; g.fill(); g.stroke();
  g.fillStyle = tone([146, 172, 200], S.pulse * .5); g.beginPath(); g.arc(X, Y - h - 5, 10.4, 0, TURN); g.fill(); g.stroke(); g.fillStyle = '#0B1118'; g.beginPath(); g.rect(X - 10.4, Y - h - 9, 20.8, 6.6); g.fill(); g.fillStyle = '#ECEEEF'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(X + s * 4.3, Y - h - 5.7, 2.2, 1.5, 0, 0, TURN); g.fill(); }
  g.fillStyle = coat; g.beginPath(); g.arc(X, Y - h - 8, 10.8, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); c(14, 8.2, 2.6); g.fill(); g.stroke();
}];
/* how far a thing has come, 0..1, seconds after it appeared. Everything at once when the picture stands still */
export const grown = (pad, o, wait, long) => { if (o.still === undefined) o.still = pad.calm || o.now.a > .98; return o.still ? 1 : clamp((pad.time - o.born - wait) / long, 0, 1); };
export { lerp };
