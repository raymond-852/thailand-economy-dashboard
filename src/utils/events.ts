import type { PolicyEvent } from '../types';

/**
 * Convert a YYYY-MM policy date to match a chart's frequency axis format
 * (monthly -> YYYY-MM, quarterly -> YYYY-Qn, annual -> YYYY).
 */
export function mapEventDateToFrequency(
  ym: string,
  frequency: 'monthly' | 'quarterly' | 'annual'
): string {
  const [yrStr, moStr] = ym.split('-');
  if (frequency === 'annual') return yrStr;
  if (frequency === 'quarterly') {
    const mo = parseInt(moStr || '1', 10);
    const q = Math.min(4, Math.max(1, Math.ceil(mo / 3)));
    return `${yrStr}-Q${q}`;
  }
  return ym;
}

/**
 * Resolve a period event's [startDate, endDate] clipped to the chart's visible X-axis dates.
 * Returns null if the event does not overlap the visible range at all.
 */
export function resolvePeriodRange(
  ev: PolicyEvent,
  axisDates: string[],
  frequency: 'monthly' | 'quarterly' | 'annual'
): [string, string] | null {
  if (ev.kind !== 'period' || !ev.startDate || !ev.endDate || axisDates.length === 0) {
    return null;
  }
  const startKey = mapEventDateToFrequency(ev.startDate, frequency);
  const endKey = mapEventDateToFrequency(ev.endDate, frequency);

  const firstAxis = axisDates[0];
  const lastAxis = axisDates[axisDates.length - 1];
  if (endKey < firstAxis || startKey > lastAxis) return null;

  // Find first axis date >= startKey and last axis date <= endKey
  const startMatch = axisDates.find((d) => d >= startKey) ?? firstAxis;
  let endMatch = lastAxis;
  for (let i = axisDates.length - 1; i >= 0; i--) {
    if (axisDates[i] <= endKey) {
      endMatch = axisDates[i];
      break;
    }
  }
  if (startMatch > endMatch) return null;
  return [startMatch, endMatch];
}

/**
 * Return events matching a given industry, numbered (1..N) for compact mobile badges.
 */
export function getIndustryEvents(
  allEvents: PolicyEvent[],
  industryId: string
): (PolicyEvent & { badgeIndex: number })[] {
  const matched = allEvents.filter((ev) => ev.industries.includes(industryId));
  return matched.map((ev, idx) => ({ ...ev, badgeIndex: idx + 1 }));
}

export function formatEventDateRange(ev: PolicyEvent, lang: 'en' | 'th' = 'en'): string {
  if (ev.kind === 'period' && ev.startDate && ev.endDate) {
    return lang === 'th' ? `${ev.startDate} ถึง ${ev.endDate}` : `${ev.startDate} to ${ev.endDate}`;
  }
  return ev.date ?? '';
}
