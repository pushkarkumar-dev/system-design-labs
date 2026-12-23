/* The little globe of this lab: where the land is (one dot every 1.8 degrees, a bit for each place), where the cities are,
   and how a point of the globe, or of an arc above it, gets onto the picture. Seen from very far away (orthographic). */
const LAND = 'AP4AAADfEBAAAL8IAAAATHwAQ4gAEAPgAB8IABZx+AAj/mAOBrz8AwH//4H/wyPgD4////0///M8AHr////6///3HDA//////8P//4MYAD//////+H//8MDAA9/////+YBx//DgAAD3/////8gAAf/g8AAEI/////8GACAf/8/AABGf/////gYAAB//9/AACj//////+DAAAA//9/gAB////////4QAAAH///6AAAf///////wAAAAAP//6YAAH////////wAAAAAf///AAAA///3////+AAAAAAf///QAAAf/1z/////wAAAAAB///wAAAH1vBz/////zAAAAAAP///AAAAPBOZ3/////AAAAAAAP//+AAAAHgC/8////9wQAAAAAAP//8AAAADgRf+f////sIAAAAAAD///gAAAAJ8AH/////+IwAAAAAAA///gAAAAD/AB//////wcAAAAAAAB//8AAAAAf/ED//////wAAAAAAAAAf//AAAAAD/+////////AAAAAAAAAAf4EAAAAAP//+/v/////gAAAAAAAAAL8AgAAAAD///7+X////8AAAAAAAAAAX4AAAAAAP///7+Sf///4AAAAAAAAAAC+AAAAAAD////v/g////IAAAAAAAAAAB4AgAAAAP////f/B/x/4AAAAAAAEAAAB8YDAAAAD////z/gH4f0AAAAAAAAAAAAH8CAAAAA////+f4A+B+AQAAAAAAAAAAAD4AAAAAA////+fAA8BfAwAAAAAAAAAAAAfAAAAAA/////vAAcAPwIAAAAAAAAAAAAAYAAAAAH////+AABgBeAAAAAAAAAAAAAACDwAAAAf////7gAMABwGAAAAAAAAAAAAAA/+AAAAf/////AAGAAgAAAAAAAAAAAAAAAf/AAAAf////+AACAAADAAAAAAAAAAAAAAP/8AAAD4////AAAADAYAAAAAAAAAAAAAAH//AAAAAH///AAAACgYAAAAAAAAAAAAAAB//4AAAAA///wAAAAYfBAAAAAAAAAAAAAB//8AAAAAf//wAAAAHHgAAAAAAAAAAAAAAP//8AAAAD//4AAAAA45AgAAAAAAAAAAAAH///4AAAA//8AAAAAGCyvwAAAAAAAAAAAB////AAAAH//AAAAAAgIA+UAAAAAAAAAAA////gAAAH//AAAAAAcAA+CAAAAAAAAAAAf///gAAAD//AAAAAAABAJAAAAAAAAAAAAf//+AAAAP/+AAAAAAAAAAAAAAAAAAAAAB///wAAAA//4QAAAAAADiAAAAAAAAAAAAP//8AAAAP/+EAAAAAAFxgAAAAAAAAAAAB///AAAAH//OAAAAAAH8wAAAAAAAAAAAA//8AAAAf/44AAAAAA//AAAAAAAAAAAAD//wAAAB/+DAAAAAAf/8AAAAAAAAAAAB//wAAAA/+HAAAAAB//8AgAAAAAAAAAB//AAAAA/+GAAAAAH//8AAAAAAAAAAAf/AAAAAP+BAAAAAD//+AAAAAAAAAAAf/gAAAAP+AAAAAAH//8AAAAAAAAAAD/4AAAAB/AAAAAAD//+AAAAAAAAAAD/wAAAAB+AAAAAAD//8AAAAAAAAAAf8AAAAAfAAAAAAB8f8AAAAAAAAAAf4AAAAAQAAAAAAGAfgAAAAAAAAAP4AAAAAAAAAAAAAAPgBAAAAAAAAfwAAAAAAAAAAAAAB4AMAAAAAAAPAAAAAAAAAAAAAAAABgAAAAAABwAAAAAAAAAAAAAAgBgAAAAAAHgAAAAAAAAAAAAAIAgAAAAAADgAAAAAAAAAAAAAAMAAAAAABwAAAAAAAAAAAAAAAAAAAAAHAAAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAAcAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', RAD = Math.PI / 180, STEP = 1.8;
/* a place as a point on a ball of radius 1 */
export const spot = (lon, lat) => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)];
export const DOTS = (() => {
  const bit = (i) => (ABC.indexOf(LAND[(i / 6) | 0]) >> (5 - (i % 6))) & 1, out = []; let i = 0;
  for (let row = 0, lat = 81; lat > -57; row++, lat = 81 - row * STEP) { const n = Math.max(1, Math.round(360 * Math.cos(lat * RAD) / STEP)); for (let j = 0; j < n; j++, i++) if (bit(i)) out.push(spot(-180 + (j + (row % 2 ? .5 : 0)) * 360 / n, lat)); }
  return out;
})();
/* [name, longitude, latitude]. City 0 is where the story happens, city 9 is the one that wakes up late */
export const CITIES = [['Tokyo', 139.7, 35.7], ['Manila', 121, 14.6], ['Jakarta', 106.8, -6.2], ['Mumbai', 72.9, 19.1], ['Dubai', 55.3, 25.2], ['Nairobi', 36.8, -1.3], ['Cape Town', 18.4, -33.9], ['Helsinki', 24.9, 60.2], ['Almaty', 76.9, 43.2], ['Lagos', 3.4, 6.5]];
export const HOME = spot(-9.1, 38.7), ROME = spot(12.5, 41.9);      // the server in Lisbon, the shared cache in Rome
export const PLACES = CITIES.map(([, lon, lat]) => spot(lon, lat));
/* turned so that (lon, lat) looks at us. Gives [x to the right, y up, z towards us] */
export function turn(p, lon, lat) {
  const a = lon * RAD, b = lat * RAD, x = p[0] * Math.cos(a) - p[2] * Math.sin(a), z = p[0] * Math.sin(a) + p[2] * Math.cos(a);
  return [x, p[1] * Math.cos(b) - z * Math.sin(b), p[1] * Math.sin(b) + z * Math.cos(b)];
}
/* the way from a to b over the ball, t from 0 to 1, lifted up in the middle */
export function arc(a, b, t, lift) {
  const d = Math.max(1e-4, Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])))), u = Math.sin((1 - t) * d) / Math.sin(d), v = Math.sin(t * d) / Math.sin(d), up = 1 + lift * Math.sin(Math.PI * t);
  return [(a[0] * u + b[0] * v) * up, (a[1] * u + b[1] * v) * up, (a[2] * u + b[2] * v) * up];
}
