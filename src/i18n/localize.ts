import type { DashboardPayload, PolicyEvent, Scorecard, SeriesItem, WageAnalyticsData } from '../types';
import { computeSectorScoreBreakdown } from '../utils/scoring';
import type { Language } from './I18nContext';
import {
  INDUSTRIES_TH,
  LOCAL_CONNECTORS_TH,
  localizeSourceName,
  SERIES_TH,
  WAGE_EDUCATION_TH,
  WAGE_INDUSTRIES_TH,
  WAGE_OCCUPATIONS_TH,
} from './catalogTh';
import { EVENTS_TH } from './eventsTh';

function buildThaiTakeaway(
  sc: Scorecard,
  localizedSeries: SeriesItem[],
  referenceYear?: number
): string {
  const bd = computeSectorScoreBreakdown(sc.industryId, localizedSeries, referenceYear);
  if (bd.scoredItems.length === 0) {
    return 'ติดตามตัวชี้วัดเศรษฐกิจทางการและแนวโน้มธุรกิจล่าสุด';
  }
  const byDir = [...bd.scoredItems].sort((a, b) => b.signedValue - a.signedValue);
  const best = byDir[0];
  const worst = byDir[byDir.length - 1];
  const fmtDriver = (item: typeof best) => {
    const sign = item.rawMetric >= 0 ? '+' : '';
    const suffix = item.series.isRate ? ' pp' : '%';
    return `${item.series.title} (${sign}${item.rawMetric.toFixed(1)}${suffix} YoY)`;
  };

  if (sc.status === 'Expanding') {
    return `แนวโน้มธุรกิจขยายตัว นำโดย ${fmtDriver(best)}`;
  }
  if (sc.status === 'Contracting') {
    return `เผชิญแรงกดดันเชิงธุรกิจ โดยถูกฉุดจาก ${fmtDriver(worst)}`;
  }
  if (byDir.length > 1 && best.signedValue > 0 && worst.signedValue < 0) {
    return `ภาพรวมผสมผสาน: แรงหนุนจาก ${fmtDriver(best)} หักล้างด้วยความอ่อนแอของ ${fmtDriver(worst)}`;
  }
  return `ภาวะธุรกิจทรงตัว โดยมีแรงประคองจาก ${fmtDriver(best)}`;
}

function localizeWageAnalytics(wa: WageAnalyticsData): WageAnalyticsData {
  return {
    ...wa,
    scopeLabels: wa.scopeLabels
      ? {
          primary: 'ลูกจ้างทั้งหมด',
          alternative: wa.scopeLabels.alternative ? 'ภาคเอกชน' : undefined,
          surveyOnlyNote: 'ทั่วประเทศ (ลูกจ้างทั้งหมด)',
        }
      : undefined,
    householdSes: wa.householdSes
      ? {
          ...wa.householdSes,
          sourceName: localizeSourceName(wa.householdSes.sourceName),
        }
      : wa.householdSes,
    educationEarnings: wa.educationEarnings
      ? {
          ...wa.educationEarnings,
          levels: wa.educationEarnings.levels.map((l) => ({
            ...l,
            name: WAGE_EDUCATION_TH[l.code] ?? l.name,
          })),
        }
      : wa.educationEarnings,
    occupationEarnings: wa.occupationEarnings
      ? {
          ...wa.occupationEarnings,
          occupations: wa.occupationEarnings.occupations.map((o) => ({
            ...o,
            name: WAGE_OCCUPATIONS_TH[o.code] ?? o.name,
          })),
        }
      : wa.occupationEarnings,
    industryEarnings: wa.industryEarnings
      ? {
          ...wa.industryEarnings,
          primary: wa.industryEarnings.primary.map((i) => ({
            ...i,
            name: WAGE_INDUSTRIES_TH[i.code] ?? i.name,
          })),
          alternative: wa.industryEarnings.alternative?.map((i) => ({
            ...i,
            name: WAGE_INDUSTRIES_TH[i.code] ?? i.name,
          })),
        }
      : wa.industryEarnings,
    industryLci: wa.industryLci
      ? {
          ...wa.industryLci,
          items: wa.industryLci.items.map((i) => ({
            ...i,
            name: WAGE_INDUSTRIES_TH[i.code] ?? i.name,
          })),
        }
      : wa.industryLci,
  };
}

export function localizeDashboardData(
  data: DashboardPayload | null,
  lang: Language
): DashboardPayload | null {
  if (!data || lang === 'en') return data;

  const refYear = Number(data.meta.generatedAt.slice(0, 4)) || undefined;

  const localizedSeries: SeriesItem[] = data.series.map((s) => {
    const tr = SERIES_TH[s.id];
    const overlaySeries = s.overlaySeries?.map((ov) => ({
      ...ov,
      name: tr?.overlayNames?.[ov.id] ?? ov.name,
    }));
    return {
      ...s,
      title: tr?.title ?? s.title,
      subtitle: tr?.subtitle ?? s.subtitle,
      primaryLabel: tr?.primaryLabel ?? s.primaryLabel,
      sourceName: localizeSourceName(s.sourceName),
      overlaySeries,
    };
  });

  const seriesTitleById = new Map(localizedSeries.map((s) => [s.id, s.title]));

  const localizedIndustries = data.industries.map((ind) => {
    const tr = INDUSTRIES_TH[ind.id];
    return tr
      ? {
          ...ind,
          name: tr.name,
          shortName: tr.shortName,
          description: tr.description,
        }
      : ind;
  });

  const localizedScorecards = data.scorecards.map((sc) => {
    const tr = INDUSTRIES_TH[sc.industryId];
    return {
      ...sc,
      name: tr?.name ?? sc.name,
      shortName: tr?.shortName ?? sc.shortName,
      description: tr?.description ?? sc.description,
      primaryKpi: sc.primaryKpi
        ? {
            ...sc.primaryKpi,
            label: seriesTitleById.get(sc.primaryKpi.seriesId) ?? sc.primaryKpi.label,
          }
        : null,
      takeaway: buildThaiTakeaway(sc, localizedSeries, refYear),
    };
  });

  const localizedUpdateLog = data.updateLog?.map((entry) => ({
    ...entry,
    updates: entry.updates.map((u) => ({
      ...u,
      title: seriesTitleById.get(u.id) ?? SERIES_TH[u.id]?.title ?? u.title,
    })),
  }));

  return {
    ...data,
    meta: {
      ...data.meta,
      title: 'เศรษฐกิจและแนวโน้มธุรกิจไทย',
      newDataUpdates: data.meta.newDataUpdates?.map((u) => ({
        ...u,
        title: seriesTitleById.get(u.id) ?? SERIES_TH[u.id]?.title ?? u.title,
      })),
    },
    industries: localizedIndustries,
    scorecards: localizedScorecards,
    series: localizedSeries,
    updateLog: localizedUpdateLog,
    wageAnalytics: data.wageAnalytics ? localizeWageAnalytics(data.wageAnalytics) : data.wageAnalytics,
    populationPyramid: data.populationPyramid
      ? {
          ...data.populationPyramid,
          sourceName: localizeSourceName(data.populationPyramid.sourceName),
        }
      : data.populationPyramid,
    vitalStats: data.vitalStats
      ? {
          ...data.vitalStats,
          sourceName: localizeSourceName(data.vitalStats.sourceName),
        }
      : data.vitalStats,
    localConnectors: data.localConnectors.map((c) => ({
      ...c,
      title: LOCAL_CONNECTORS_TH[c.id] ?? c.title,
    })),
  };
}

export function localizeEvents(events: PolicyEvent[], lang: Language): PolicyEvent[] {
  if (lang === 'en') return events;
  return events.map((ev) => {
    const tr = EVENTS_TH[ev.id];
    if (!tr) return ev;
    return {
      ...ev,
      shortLabel: tr.shortLabel,
      title: tr.title,
      category: tr.category,
      summary: tr.summary,
      businessImpact: tr.businessImpact,
    };
  });
}
