import type { Observation, ProspectStatus, Timeframe } from '../types';
import type { Language } from '../i18n/I18nContext';

export function getStatusLabel(status: ProspectStatus, lang: Language = 'en'): string {
  if (lang === 'en') return status;
  switch (status) {
    case 'Expanding':
      return 'ขยายตัว';
    case 'Contracting':
      return 'หดตัว';
    default:
      return 'ทรงตัว';
  }
}

export function formatValue(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (unit === '%') return `${value.toFixed(2)}%`;
  if (Math.abs(value) >= 10000) {
    return `${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  }
  if (Math.abs(value) >= 100) {
    return `${value.toLocaleString('en-US', { maximumFractionDigits: 1 })}`;
  }
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

export function formatDelta(delta: number | null | undefined, isRate = false): string {
  if (delta === null || delta === undefined || Number.isNaN(delta)) return 'N/A';
  const sign = delta > 0 ? '+' : '';
  const suffix = isRate ? ' pp' : '%';
  return `${sign}${delta.toFixed(1)}${suffix}`;
}

export function filterByTimeframe(
  observations: Observation[],
  timeframe: Timeframe,
  frequency: 'monthly' | 'quarterly' | 'annual'
): Observation[] {
  if (timeframe === 'ALL' || observations.length === 0) return observations;

  const yearsMap: Record<Exclude<Timeframe, 'ALL'>, number> = {
    '1Y': 1,
    '3Y': 3,
    '5Y': 5,
  };
  const years = yearsMap[timeframe];
  const pointsPerYear = frequency === 'monthly' ? 12 : frequency === 'quarterly' ? 4 : 1;

  // For series containing future forecast years (> current year), anchor the Range window
  // to the latest N actual years and always append all future forecast points.
  const currentYear = new Date().getFullYear();
  const actualObs = observations.filter((o) => Number(o.date.slice(0, 4)) <= currentYear);
  const forecastObs = observations.filter((o) => Number(o.date.slice(0, 4)) > currentYear);

  if (forecastObs.length > 0 && actualObs.length > 0) {
    const actualMaxPoints = Math.max(2, years * pointsPerYear + 1);
    const slicedActual =
      actualObs.length <= actualMaxPoints
        ? actualObs
        : actualObs.slice(actualObs.length - actualMaxPoints);
    return [...slicedActual, ...forecastObs];
  }

  // Standard historical series: count observations from latest point
  const maxPoints = Math.max(4, years * pointsPerYear + 1);
  if (observations.length <= maxPoints) return observations;
  return observations.slice(observations.length - maxPoints);
}

export function getStatusBadgeClasses(status: ProspectStatus): string {
  switch (status) {
    case 'Expanding':
      return 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20';
    case 'Contracting':
      return 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20';
    default:
      return 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20';
  }
}

export function getStatusDotColor(status: ProspectStatus): string {
  switch (status) {
    case 'Expanding':
      return 'bg-emerald-500';
    case 'Contracting':
      return 'bg-rose-500';
    default:
      return 'bg-amber-500';
  }
}

export function getFreshnessStyle(
  freshness: string,
  lang: Language = 'en'
): { label: string; dot: string; text: string } {
  switch (freshness) {
    case 'fresh':
      return {
        label: lang === 'th' ? 'ล่าสุด' : 'Fresh',
        dot: 'bg-emerald-500',
        text: 'text-emerald-700',
      };
    case 'structural':
      return {
        label: lang === 'th' ? 'โครงสร้างรายปี' : 'Annual Structural',
        dot: 'bg-indigo-500',
        text: 'text-indigo-700',
      };
    case 'aging':
      return {
        label: lang === 'th' ? 'ล่าช้า' : 'Lagging',
        dot: 'bg-amber-500',
        text: 'text-amber-700',
      };
    case 'stale':
      return {
        label: lang === 'th' ? 'ควรอัปเดต' : 'Needs Refresh',
        dot: 'bg-rose-500',
        text: 'text-rose-700',
      };
    default:
      return {
        label: lang === 'th' ? 'รอดำเนินการ' : 'Pending',
        dot: 'bg-slate-400',
        text: 'text-slate-600',
      };
  }
}

export function formatUtcTimestamp(iso: string, lang: Language = 'en'): string {
  try {
    const dt = new Date(iso);
    if (lang === 'th') {
      // Keep CE year (Gregorian) per Thai financial dashboard convention
      const yr = dt.getFullYear();
      const mo = dt.toLocaleString('th-TH', { month: 'short' });
      const day = dt.getDate();
      const hh = String(dt.getHours()).padStart(2, '0');
      const mm = String(dt.getMinutes()).padStart(2, '0');
      return `${day} ${mo} ${yr}, ${hh}:${mm}`;
    }
    return dt.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    });
  } catch {
    return iso;
  }
}
