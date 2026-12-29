import type { ProspectStatus, Scorecard, SeriesItem } from '../types';

export interface ScoredComponentItem {
  series: SeriesItem;
  latestDate: string;
  rawMetric: number;
  polaritySign: 1 | -1;
  signedValue: number;
  clampedValue: number;
  wasClamped: boolean;
  weight: number;
  weightedContribution: number;
  weightTier: string;
}

export interface SectorScoreBreakdown {
  scoredItems: ScoredComponentItem[];
  neutralItems: SeriesItem[];
  weightedSum: number;
  totalWeight: number;
  computedScore: number;
  status: ProspectStatus;
}

export interface OverallSectorRow {
  scorecard: Scorecard;
  scoredCount: number;
  totalWeight: number;
}

export interface OverallScoreBreakdown {
  sectorRows: OverallSectorRow[];
  scoreSum: number;
  sectorCount: number;
  overallScore: number;
  status: ProspectStatus;
}

export const WEIGHT_TIERS = [
  {
    range: '1.4 – 1.9',
    label: 'Primary Headline Pillar',
    desc: 'Broadest, most direct measure of sector output, customer volume, or credit stress.',
  },
  {
    range: '1.1 – 1.3',
    label: 'Core Coincident Driver',
    desc: 'High-frequency monthly/quarterly revenue, volume, or corporate market indicator.',
  },
  {
    range: '0.9 – 1.0',
    label: 'Secondary / Market-Pricing',
    desc: 'Supporting sector flows, inventory balance, or secondary market benchmarks.',
  },
  {
    range: '0.6 – 0.8',
    label: 'Annual Structural Context',
    desc: 'Slow-moving annual releases weighted lower so a 1-year lag does not overpower fresh prints.',
  },
  {
    range: '0.0 (Neutral)',
    label: 'Informational Only',
    desc: 'Excluded from scoring because higher values are ambiguous across businesses (e.g., CPI, FX, commodities, industry wage costs).',
  },
] as const;

export function getWeightTierLabel(weight: number): string {
  if (weight >= 1.4) return 'Primary Pillar';
  if (weight >= 1.1) return 'Core Driver';
  if (weight >= 0.9) return 'Secondary / Market';
  if (weight > 0) return 'Annual Structural';
  return 'Neutral';
}

export function scoreToStatus(score: number): ProspectStatus {
  if (score >= 2.0) return 'Expanding';
  if (score <= -2.0) return 'Contracting';
  return 'Stable';
}

/**
 * Mirrors compute_industry_scorecard() in etl/run_etl.py verbatim using live dashboard.json data
 * so the Overview score formula & component weights stay 100% in sync without altering
 * existing ETL calculations or indicator weights.
 */
export function computeSectorScoreBreakdown(
  industryId: string,
  allSeries: SeriesItem[],
  referenceYear?: number
): SectorScoreBreakdown {
  const currentYear = referenceYear ?? new Date().getFullYear();
  const sectorSeries = allSeries.filter((s) => s.industry === industryId);

  const scoredItems: ScoredComponentItem[] = [];
  const neutralItems: SeriesItem[] = [];
  let weightedSum = 0;
  let totalWeight = 0;

  for (const s of sectorSeries) {
    const obs = s.observations ?? [];
    if (obs.length === 0) {
      neutralItems.push(s);
      continue;
    }

    const w = Number(s.weight ?? 0);
    if (s.polarity === 'neutral' || w <= 0) {
      neutralItems.push(s);
      continue;
    }

    // For annual forecast series (like IMF WEO), pick the latest actual year <= currentYear
    const actualObs = obs.filter((o) => {
      if (!o.date) return false;
      const yr = Number(o.date.slice(0, 4));
      return Number.isFinite(yr) && yr <= currentYear;
    });
    const latest = actualObs.length > 0 ? actualObs[actualObs.length - 1] : obs[obs.length - 1];
    if (!latest) {
      neutralItems.push(s);
      continue;
    }

    if (latest.yoy === null || latest.yoy === undefined) {
      neutralItems.push(s);
      continue;
    }

    const rawMetric = Number(latest.yoy);
    const polaritySign: 1 | -1 = s.polarity === 'higher_better' ? 1 : -1;
    const signedValue = rawMetric * polaritySign;
    const clampedValue = Math.max(-25, Math.min(25, signedValue));
    const wasClamped = Math.abs(signedValue) > 25;
    const weightedContribution = clampedValue * w;

    weightedSum += weightedContribution;
    totalWeight += w;

    scoredItems.push({
      series: s,
      latestDate: latest.date,
      rawMetric,
      polaritySign,
      signedValue,
      clampedValue,
      wasClamped,
      weight: w,
      weightedContribution,
      weightTier: getWeightTierLabel(w),
    });
  }

  // Sort largest absolute weighted impact first for instant readability
  scoredItems.sort((a, b) => Math.abs(b.weightedContribution) - Math.abs(a.weightedContribution));

  const computedScore =
    totalWeight > 0 ? Math.round((weightedSum / totalWeight) * 100) / 100 : 0;

  return {
    scoredItems,
    neutralItems,
    weightedSum,
    totalWeight,
    computedScore,
    status: scoreToStatus(computedScore),
  };
}

export function computeOverallScoreBreakdown(
  scorecards: Scorecard[],
  allSeries: SeriesItem[],
  referenceYear?: number
): OverallScoreBreakdown {
  const sectorRows: OverallSectorRow[] = scorecards.map((sc) => {
    const bd = computeSectorScoreBreakdown(sc.industryId, allSeries, referenceYear);
    return {
      scorecard: sc,
      scoredCount: bd.scoredItems.length,
      totalWeight: bd.totalWeight,
    };
  });

  const scoreSum = scorecards.reduce((acc, sc) => acc + sc.prospectScore, 0);
  const sectorCount = scorecards.length;
  const overallScore =
    sectorCount > 0 ? Math.round((scoreSum / sectorCount) * 100) / 100 : 0;

  return {
    sectorRows: [...sectorRows].sort((a, b) => b.scorecard.prospectScore - a.scorecard.prospectScore),
    scoreSum,
    sectorCount,
    overallScore,
    status: scoreToStatus(overallScore),
  };
}
