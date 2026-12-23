/* Copied from pushkar1005.github.io, system-design/src/live/geom.js. */
/* Where a cable runs, in grid units: shared by the drawing and by tools/sd_check.mjs. */
export function curve(a, b, bend = 0) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
  if (bend) return [a, [a[0] + dx * .28 + nx * bend * 1.3, a[1] + dy * .28 + ny * bend * 1.3], [a[0] + dx * .72 + nx * bend * 1.3, a[1] + dy * .72 + ny * bend * 1.3], b];
  if (Math.abs(dx) < .01 || Math.abs(dy) < .01) return [a, [a[0] + dx / 3, a[1] + dy / 3], [a[0] + dx * 2 / 3, a[1] + dy * 2 / 3], b];
  return [a, [a[0] + dx * .55, a[1]], [a[0] + dx * .45, b[1]], b];
}
export const at = (c, t) => { const u = 1 - t, q = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [0, 1].map((i) => q[0] * c[0][i] + q[1] * c[1][i] + q[2] * c[2][i] + q[3] * c[3][i]); };
