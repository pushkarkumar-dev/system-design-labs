/* What "0 9 * * 1" means: the rules of labs/distributed-cron/pkg/cron/when.go, for one time zone (UTC). No pictures.
   Time is a number: seconds since 1970, as in Date.UTC(...) / 1000. */
const MONTHS = ['', 'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const PLACES = [['second', 0, 59], ['minute', 0, 59], ['hour', 0, 23], ['day', 1, 31], ['month', 1, 12, MONTHS], ['weekday', 0, 7, DAYS]];
export const DAY = 86400;

const number = (text, names) => { const i = names && text ? names.indexOf(text.toUpperCase()) : -1; if (i >= 0) return i; if (!/^[+-]?\d+$/.test(text)) throw new Error(`"${text}" is not a number.`); return +text; };
/* "a/b/c" becomes a and b/c */
const cut = (text, sign) => { const i = text.indexOf(sign); return i < 0 ? [text] : [text.slice(0, i), text.slice(i + 1)]; };
/* one field: 5, 1-5, 0,30, * with a step, 1-30/5 or MON-FRI */
function field(text, [name, low, high, names]) {
  const right = new Set(); for (const part of text.split(',')) {
    const [span, step] = cut(part, '/'), [a, b] = cut(span, '-'); let from = low, to = high, by = 1; if (span !== '*') { from = number(a, names); to = b !== undefined ? number(b, names) : step === undefined ? from : high; }
    if (step !== undefined) { by = /^[+-]?\d+$/.test(step) ? +step : 0; if (by < 1) throw new Error(`"${part}" has no step.`); } if (from < low || to > high || from > to) throw new Error(`"${part}" is not a ${name}: it goes from ${low} to ${high}.`);
    for (let n = from; n <= to; n += by) right.add(n);
  } return { star: text.startsWith('*'), right };
}

/* parse(text) => { matches(t), next(t): the first right moment after t, or null, step, both: both day fields say something }. Throws words for the visitor */
export function parse(text) {
  const parts = text.trim().split(/\s+/).filter(Boolean), step = parts.length === 6 ? 1 : 60; if (parts.length === 5) parts.unshift('0'); if (parts.length !== 6) throw new Error(`Cron wants five fields, and this has ${parts.length}.`);
  const f = Object.fromEntries(PLACES.map((p, i) => [p[0], field(parts[i], p)])); if (f.weekday.right.has(7)) f.weekday.right.add(0);
  /* the strangest rule of cron: when both day fields say something, one of them is enough */
  const dayMatches = (d) => { const day = f.day.right.has(d.getUTCDate()), weekday = f.weekday.right.has(d.getUTCDay()); return f.day.star || f.weekday.star ? day && weekday : day || weekday; };
  const today = (d) => f.month.right.has(d.getUTCMonth() + 1) && dayMatches(d), sorted = (n) => [...f[n].right].sort((a, b) => a - b), hours = sorted('hour'), minutes = sorted('minute'), seconds = sorted('second');
  const matches = (t) => { const d = new Date(t * 1000); return f.second.right.has(d.getUTCSeconds()) && f.minute.right.has(d.getUTCMinutes()) && f.hour.right.has(d.getUTCHours()) && today(d); };
  function next(t) { for (let day = Math.floor(t / DAY), i = 0; i < 366 * 9; i++, day++) { if (!today(new Date(day * DAY * 1000))) continue; for (const h of hours) { if (day * DAY + h * 3600 + 3599 <= t) continue; for (const m of minutes) for (const s of seconds) { const at = day * DAY + h * 3600 + m * 60 + s; if (at > t) return at; } } } return null; }
  return { text, step, matches, next, both: !f.day.star && !f.weekday.star };
}
