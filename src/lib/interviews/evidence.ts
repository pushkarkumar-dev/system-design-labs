// What a question or a company card rests on, worked out from the types of its sources.
// Not every question here was reported by a candidate: some are titles on question sites, some are examples
// that a prep site made up. The row, the question's page and the company card say which.
import type { Source } from './data';

export type Evidence = 'company' | 'candidate' | 'bank' | 'prep' | 'snippet';

export function evidenceOf(sources: Source[]): Evidence {
  const types = new Set<string>(sources.map((s) => s.data.type));
  if (types.has('official')) return 'company';
  if (types.has('first-hand')) return 'candidate';
  if (types.has('aggregator')) return 'bank';
  if (types.has('secondary') || types.has('news')) return 'prep';
  return 'snippet';
}

export const EVIDENCE: Record<Evidence, { label: string; where: string; help: string }> = {
  company: {
    label: 'From the company',
    where: 'Asked at',
    help: 'The company itself describes it on an official page.',
  },
  candidate: {
    label: 'Told by a candidate',
    where: 'Reported at',
    help: 'At least one candidate or interviewer wrote about it in their own words.',
  },
  bank: {
    label: 'Title on a question site',
    where: 'Listed for',
    help: 'A question site lists it for this company. Only the title counts, the rest is the site\'s own text.',
  },
  prep: {
    label: 'Example on a prep site',
    where: 'Named for',
    help: 'A prep site or an article names it for this company. We found no candidate who tells it.',
  },
  snippet: {
    label: 'Seen in a search result only',
    where: 'Listed for',
    help: 'The page itself could not be opened. We saw only the lines in a search result.',
  },
};

export const EVIDENCE_ORDER: Evidence[] = ['company', 'candidate', 'bank', 'prep', 'snippet'];

/** What a visitor finds behind a source link that does not show the whole text to everybody. */
export function accessNote(s: Source, date: (d: string) => string): string {
  if (s.data.access === 'members') return 'full text for members only';
  if (s.data.access === 'listing') return `a list that changes, seen ${date(s.data.accessed)}`;
  return '';
}
