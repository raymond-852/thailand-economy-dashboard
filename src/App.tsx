import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Database,
  ExternalLink,
  Flag,
  HardDrive,
  History,
  Info,
  LayoutGrid,
  RefreshCw,
} from 'lucide-react';
import type {
  DashboardPayload,
  PolicyEvent,
  PolicyEventsPayload,
  Timeframe,
  ViewMode,
  WageScopeMode,
} from './types';
import {
  formatUtcTimestamp,
  getStatusBadgeClasses,
  getStatusDotColor,
  getStatusLabel,
} from './utils/format';
import { formatEventDateRange, getIndustryEvents } from './utils/events';
import { downloadCsv } from './utils/export';
import { useI18n } from './i18n/I18nContext';
import { localizeDashboardData, localizeEvents } from './i18n/localize';
import { IndustryIcon } from './components/IndustryIcon';
import { ScorecardGrid } from './components/ScorecardGrid';
import { SectorComparisonChart } from './components/SectorComparisonChart';
import { SeriesChartCard } from './components/SeriesChartCard';
import { DataPipelineModal } from './components/DataPipelineModal';
import { PopulationPyramidCard } from './components/PopulationPyramidCard';
import { VitalStatsCards } from './components/VitalStatsCards';
import { ChartDetailModal } from './components/ChartDetailModal';
import { EventDetailModal } from './components/EventDetailModal';
import { UpdateLogView } from './components/UpdateLogView';
import { WageHouseholdCard } from './components/WageHouseholdCard';
import { WageEducationCard } from './components/WageEducationCard';
import { WageOccupationCard } from './components/WageOccupationCard';
import { WageIndustryCompareCard } from './components/WageIndustryCompareCard';
import { TourismDemographicsCard } from './components/TourismDemographicsCard';
import { TourismSpendingCard } from './components/TourismSpendingCard';
import { TourismPortOfEntryCard } from './components/TourismPortOfEntryCard';
import { RestaurantBreakdownCard } from './components/RestaurantBreakdownCard';
import { ScoreBreakdownModal, type ScoreModalTarget } from './components/ScoreBreakdownModal';
import { FeedbackModal } from './components/FeedbackModal';
import {
  getSeriesDetail,
  getSpecialChartDetail,
  type IndicatorDetail,
} from './data/indicatorDetails';

const TIMEFRAMES: { id: Timeframe; label: string }[] = [
  { id: '1Y', label: '1Y' },
  { id: '3Y', label: '3Y' },
  { id: '5Y', label: '5Y' },
  { id: 'ALL', label: 'All' },
];

const VIEW_MODES: { id: ViewMode; label: string; shortLabel: string }[] = [
  { id: 'value', label: 'Actual Level', shortLabel: 'Level' },
  { id: 'yoy', label: 'YoY % Change', shortLabel: 'YoY %' },
  { id: 'pop', label: 'MoM / QoQ %', shortLabel: 'MoM/QoQ' },
];

export default function App() {
  const { lang, setLang, t } = useI18n();
  const [rawData, setRawData] = useState<DashboardPayload | null>(null);
  const [rawEvents, setRawEvents] = useState<PolicyEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<string>('overview');
  const [timeframe, setTimeframe] = useState<Timeframe>('5Y');
  const [viewMode, setViewMode] = useState<ViewMode>('value');
  const [showEvents, setShowEvents] = useState<boolean>(true);
  const [wageScope, setWageScope] = useState<WageScopeMode>('primary');
  const [pipelineOpen, setPipelineOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<IndicatorDetail | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<PolicyEvent | null>(null);
  const [scoreModalTarget, setScoreModalTarget] = useState<ScoreModalTarget | null>(null);
  const [highlightedSeriesId, setHighlightedSeriesId] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashResp, evResp] = await Promise.all([
        fetch('./data/dashboard.json', { cache: 'no-cache' }),
        fetch('./data/events.json', { cache: 'no-cache' }).catch(() => null),
      ]);
      if (!dashResp.ok) throw new Error(`Failed to load dashboard data (${dashResp.status})`);
      const json: DashboardPayload = await dashResp.json();
      setRawData(json);
      if (evResp && evResp.ok) {
        const evJson: PolicyEventsPayload = await evResp.json();
        setRawEvents(evJson.events ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard dataset');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const data = useMemo(() => localizeDashboardData(rawData, lang), [rawData, lang]);
  const events = useMemo(() => localizeEvents(rawEvents, lang), [rawEvents, lang]);

  const activeIndustry = useMemo(
    () => data?.industries.find((ind) => ind.id === activeTab) ?? null,
    [data, activeTab]
  );

  const activeScorecard = useMemo(
    () => data?.scorecards.find((sc) => sc.industryId === activeTab) ?? null,
    [data, activeTab]
  );

  const activeSeries = useMemo(() => {
    if (!data || activeTab === 'overview') return [];
    return data.series.filter((s) => s.industry === activeTab);
  }, [data, activeTab]);

  const popTotalSeries = useMemo(() => {
    if (activeTab !== 'population_labor') return null;
    return activeSeries.find((s) => s.id === 'pop_imf_total_a') ?? null;
  }, [activeTab, activeSeries]);

  const displayedSeries = useMemo(() => {
    if (!popTotalSeries) return activeSeries;
    return activeSeries.filter((s) => s.id !== popTotalSeries.id);
  }, [activeSeries, popTotalSeries]);

  const activeIndustryConnectors = useMemo(() => {
    if (!data || activeTab === 'overview') return [];
    return data.localConnectors.filter((c) => c.industry === activeTab && !c.active);
  }, [data, activeTab]);

  const activeIndustryEvents = useMemo(() => {
    if (activeTab === 'overview') return [];
    return getIndustryEvents(events, activeTab);
  }, [events, activeTab]);

  const latestUpdateCount = useMemo(() => {
    if (!data) return 0;
    if (data.updateLog && data.updateLog.length > 0) {
      return data.updateLog[0].updatesCount;
    }
    return data.meta.newDataUpdates?.length ?? 0;
  }, [data]);

  const handleSelectIndustry = (industryId: string) => {
    setActiveTab(industryId);
    setHighlightedSeriesId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDownloadDetailCsv = useMemo(() => {
    if (!selectedDetail || !rawData) return undefined;
    const id = selectedDetail.id;

    // 1. Standard time-series indicator (108 series)
    const matchedSeries = rawData.series.find((s) => s.id === id);
    if (matchedSeries && matchedSeries.observations.length > 0) {
      return () => {
        const deltaUnit = matchedSeries.isRate ? 'pp' : '%';
        if (matchedSeries.overlaySeries && matchedSeries.overlaySeries.length > 0) {
          const pName = matchedSeries.primaryLabel || matchedSeries.title;
          const pMap = new Map(matchedSeries.observations.map((o) => [o.date, o]));
          const ovMaps = matchedSeries.overlaySeries.map(
            (ov) => new Map(ov.observations.map((o) => [o.date, o]))
          );
          const allDates = Array.from(
            new Set([
              ...matchedSeries.observations.map((o) => o.date),
              ...matchedSeries.overlaySeries.flatMap((ov) => ov.observations.map((o) => o.date)),
            ])
          ).sort();
          const headers = [
            'Date',
            `${pName} (${matchedSeries.unit})`,
            `${pName} YoY (${deltaUnit})`,
            ...matchedSeries.overlaySeries.flatMap((ov) => [
              `${ov.name} (${ov.unit})`,
              `${ov.name} YoY (${ov.isRate ? 'pp' : '%'})`,
            ]),
          ];
          const rows = allDates.map((d) => {
            const p = pMap.get(d);
            return [
              d,
              p?.value ?? '',
              p?.yoy ?? '',
              ...ovMaps.flatMap((m) => {
                const o = m.get(d);
                return [o?.value ?? '', o?.yoy ?? ''];
              }),
            ];
          });
          downloadCsv(headers, rows, matchedSeries.title);
          return;
        }
        downloadCsv(
          ['Date', `${matchedSeries.title} (${matchedSeries.unit})`, `YoY (${deltaUnit})`, `Period Change (${deltaUnit})`],
          matchedSeries.observations.map((o) => [o.date, o.value, o.yoy, o.pop]),
          matchedSeries.title
        );
      };
    }

    // 2. Special multi-table charts
    if (id === 'sector_comparison') {
      return () =>
        downloadCsv(
          ['Sector', 'Status', 'Prospect Score', 'Series Count'],
          rawData.scorecards.map((sc) => [sc.name, sc.status, sc.prospectScore, sc.seriesCount]),
          'Cross-Industry Business Prospect Momentum'
        );
    }
    if (id === 'population_pyramid' && rawData.populationPyramid) {
      const pyr = rawData.populationPyramid;
      const snap = pyr.byYear[pyr.latestYear];
      if (!snap) return undefined;
      return () =>
        downloadCsv(
          ['Age Group', `Male ${pyr.latestYear} (M)`, `Female ${pyr.latestYear} (M)`, 'Male (%)', 'Female (%)'],
          snap.brackets.map((b) => [b.ageGroup, b.maleM, b.femaleM, b.malePct, b.femalePct]),
          `Thailand Population Pyramid ${pyr.latestYear}`
        );
    }
    if (id === 'vital_births_deaths' && rawData.vitalStats) {
      const rows = rawData.vitalStats.birthsDeaths;
      return () =>
        downloadCsv(
          ['Year', 'Total Births', 'Male Births', 'Female Births', 'Total Deaths', 'Male Deaths', 'Female Deaths', 'Natural Balance'],
          rows.map((r) => [r.year, r.birthsTotal, r.birthsMale, r.birthsFemale, r.deathsTotal, r.deathsMale, r.deathsFemale, r.naturalBalance]),
          'Thailand Births and Deaths by Sex'
        );
    }
    if (id === 'vital_marriages_divorces' && rawData.vitalStats) {
      const rows = rawData.vitalStats.marriagesDivorces;
      return () =>
        downloadCsv(
          ['Year', 'Marriages', 'Divorces', 'Divorce-to-Marriage (%)'],
          rows.map((r) => [r.year, r.marriages, r.divorces, r.divorceToMarriagePct]),
          'Thailand Marriages vs Divorces'
        );
    }
    if (id === 'wage_household_ses' && rawData.wageAnalytics?.householdSes) {
      const ses = rawData.wageAnalytics.householdSes;
      return () =>
        downloadCsv(
          ['Year', 'Whole Kingdom Income (THB/mo)', 'Whole Kingdom Expenditure (THB/mo)', 'Greater Bangkok', 'Central', 'North', 'Northeast', 'South'],
          ses.rows.map((r) => [
            r.year,
            r.incomeWholeKingdom,
            r.expenditureWholeKingdom,
            r.incomeGreaterBangkok,
            r.incomeCentral,
            r.incomeNorth,
            r.incomeNortheast,
            r.incomeSouth,
          ]),
          'NSO Household Income and Expenditure'
        );
    }
    if (id === 'wage_industry_compare' && rawData.wageAnalytics?.industryEarnings) {
      const ie = rawData.wageAnalytics.industryEarnings;
      const items = wageScope === 'alternative' && ie.alternative ? ie.alternative : ie.primary;
      return () =>
        downloadCsv(
          ['Industry', 'Avg Monthly Wage (THB)', 'YoY (%)'],
          items.map((it) => [it.name, it.value, it.yoyPct]),
          'Cross-Industry Monthly Wage Comparison'
        );
    }
    if (id === 'wage_occupation' && rawData.wageAnalytics?.occupationEarnings) {
      const occ = rawData.wageAnalytics.occupationEarnings;
      return () =>
        downloadCsv(
          ['Occupation', 'Avg Monthly Wage (THB)', 'YoY (%)'],
          occ.occupations.map((o) => [o.name, o.value, o.yoyPct]),
          'Average Monthly Wage by Occupation'
        );
    }
    if (id === 'wage_education' && rawData.wageAnalytics?.educationEarnings) {
      const edu = rawData.wageAnalytics.educationEarnings;
      return () =>
        downloadCsv(
          ['Education Level', 'Avg Monthly Wage (THB)', 'YoY (%)'],
          edu.levels.map((l) => [l.name, l.value, l.yoyPct]),
          'Average Monthly Wage by Education Level'
        );
    }
    if (id === 'tourism_demographics' && rawData.tourismAnalytics) {
      const ta = rawData.tourismAnalytics;
      return () =>
        downloadCsv(
          ['Nationality', 'Region', `Arrivals (${ta.arrivalsPeriod})`, 'Share (%)', 'YoY (%)'],
          ta.byNationality.map((n) => [n.name, n.region, n.arrivals, n.sharePct, n.yoyPct]),
          `Thailand Tourist Arrivals by Nationality ${ta.arrivalsPeriod}`
        );
    }
    if (id === 'tourism_spending' && rawData.tourismAnalytics?.spending) {
      const sp = rawData.tourismAnalytics.spending;
      return () =>
        downloadCsv(
          ['Nationality', 'Region', 'Arrivals', 'Receipts (THB Bn)', 'Share (%)', 'Spend/Trip (THB)', 'Spend/Day (THB)', 'Stay (Days)'],
          sp.items.map((x) => [x.nationality, x.region, x.arrivals, x.totalReceiptsThbBn, x.sharePct, x.avgSpendPerTripThb, x.avgSpendPerDayThb, x.avgLengthOfStayDays]),
          `Thailand Tourist Spending by Nationality ${sp.latestPeriod}`
        );
    }
    if (id === 'tourism_ports' && rawData.tourismAnalytics?.portsOfEntry) {
      const pt = rawData.tourismAnalytics.portsOfEntry;
      const all = [...pt.airports, ...pt.landBorders, ...pt.seaports];
      return () =>
        downloadCsv(
          ['Mode', 'Code', 'Checkpoint', 'Border Country', 'Arrivals', 'Share (%)', 'YoY (%)'],
          all.map((p) => [p.mode, p.code, p.name, p.borderCountry ?? '', p.arrivals, p.sharePct, p.yoyPct]),
          `Thailand Tourism Port of Entry ${pt.latestPeriod}`
        );
    }
    if (id === 'restaurant_breakdown' && rawData.restaurantAnalytics) {
      const ra = rawData.restaurantAnalytics;
      return () =>
        downloadCsv(
          ['Restaurant Type', 'Receipts (THB Mn)', 'Receipts YoY (%)', 'Establishments', 'Establishments YoY (%)'],
          ra.byType.map((x) => [x.name, x.receiptsThbMn, x.receiptsYoyPct, x.establishments, x.establishmentsYoyPct]),
          `Thailand Restaurant Breakdown ${ra.latestPeriod}`
        );
    }
    return undefined;
  }, [selectedDetail, rawData, wageScope]);

  const handleJumpToSeries = (industryId: string, seriesId: string) => {
    setActiveTab(industryId);
    setHighlightedSeriesId(seriesId);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    window.setTimeout(() => {
      const el = document.getElementById(`series-card-${seriesId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 90);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedSeriesId(null);
    }, 2600);
  };

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <RefreshCw className="h-8 w-8 animate-spin text-blue-600" />
          <p className="text-sm font-semibold text-slate-700">{t.loadingText}</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto h-10 w-10 text-rose-500" />
          <h1 className="mt-3 text-lg font-bold text-slate-900">{t.loadErrorTitle}</h1>
          <p className="mt-1 text-sm text-slate-600">{error ?? 'Missing public/data/dashboard.json'}</p>
          <button
            type="button"
            onClick={() => void loadData()}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <RefreshCw className="h-4 w-4" />
            {t.retry}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900">
      {/* Sticky Top Header & Touch-Friendly Industry Tab Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-3.5 sm:px-6 lg:px-8">
          {/* Brand + Global Status Row */}
          <div className="flex items-center justify-between gap-2 py-3 sm:gap-3 sm:py-3.5">
            <button
              type="button"
              onClick={() => handleSelectIndustry('overview')}
              className="flex min-w-0 items-center gap-2 text-left focus:outline-none sm:gap-2.5"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-sm sm:h-10 sm:w-10">
                <Activity className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-sm font-extrabold tracking-tight text-slate-900 sm:text-lg">
                  {t.brandTitle}
                </h1>
                <p className="hidden text-xs text-slate-500 sm:block">
                  {t.brandSubtitle(data.meta.totalIndustries)}
                </p>
              </div>
            </button>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {/* Overall pulse badge (clickable to open Overall Score Formula) */}
              <button
                type="button"
                onClick={() => setScoreModalTarget({ mode: 'overall' })}
                className={`hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 md:inline-flex ${getStatusBadgeClasses(data.meta.overallStatus)}`}
                title={t.inspectScoreTitle(t.overallScoreTitle)}
              >
                <span
                  className={`h-2 w-2 rounded-full ${getStatusDotColor(data.meta.overallStatus)}`}
                />
                <span>
                  {t.overallPrefix}: {getStatusLabel(data.meta.overallStatus, lang)} (
                  {data.meta.overallScore > 0 ? '+' : ''}
                  {data.meta.overallScore.toFixed(1)})
                </span>
                <Info className="h-3 w-3 opacity-70" />
              </button>

              {/* Bilingual Language Switcher (EN | ไทย) */}
              <div
                className="inline-flex min-h-[38px] items-center rounded-xl border border-slate-200 bg-slate-100/90 p-0.5 shadow-2xs"
                role="group"
                aria-label="Language switcher"
              >
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  aria-pressed={lang === 'en'}
                  className={`min-h-[32px] rounded-lg px-2 text-[11px] font-bold transition-all sm:px-2.5 sm:text-xs ${
                    lang === 'en'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang('th')}
                  aria-pressed={lang === 'th'}
                  className={`min-h-[32px] rounded-lg px-2 text-[11px] font-bold transition-all sm:px-2.5 sm:text-xs ${
                    lang === 'th'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  ไทย
                </button>
              </div>

              {/* Pipeline Status Button */}
              <button
                type="button"
                onClick={() => setPipelineOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 active:bg-slate-100 sm:px-3"
              >
                <Database className="h-3.5 w-3.5 text-blue-600" />
                <span className="hidden xs:inline sm:inline">{t.dataPipeline}</span>
                <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                  {data.meta.totalSeries}
                </span>
              </button>

              {/* Private Contact & Feedback Trigger */}
              <button
                type="button"
                onClick={() => setFeedbackOpen(true)}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 active:bg-slate-100 sm:px-3"
                title={t.feedbackTitle}
                aria-label={t.feedbackTitle}
              >
                <img
                  src={`${import.meta.env.BASE_URL}images/feedback-logo.png`}
                  alt=""
                  className="h-4 w-4 shrink-0 rounded-sm object-contain"
                />
                <span className="hidden sm:inline">{t.feedbackBtn}</span>
              </button>
            </div>
          </div>

          {/* Industry Navigation Tabs: touch-scroll on Mobile/iPad, full single-row (with clean wrap fallback) on Notebook */}
          <nav
            aria-label="Industry Navigation"
            className="no-scrollbar -mx-3.5 flex items-center gap-1.5 overflow-x-auto px-3.5 pb-2.5 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0"
          >
            <button
              type="button"
              onClick={() => handleSelectIndustry('overview')}
              className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${
                activeTab === 'overview'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>{t.overviewTab}</span>
            </button>

            {data.industries.map((ind) => {
              const isActive = activeTab === ind.id;
              const sc = data.scorecards.find((s) => s.industryId === ind.id);
              return (
                <button
                  key={ind.id}
                  type="button"
                  onClick={() => handleSelectIndustry(ind.id)}
                  className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all ${
                    isActive
                      ? 'text-white shadow-xs'
                      : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                  }`}
                  style={isActive ? { backgroundColor: ind.accent } : undefined}
                >
                  <IndustryIcon name={ind.icon} className="h-3.5 w-3.5" />
                  <span>{ind.shortName}</span>
                  {sc && !isActive && (
                    <span
                      className={`ml-0.5 h-1.5 w-1.5 rounded-full ${getStatusDotColor(sc.status)}`}
                      title={getStatusLabel(sc.status, lang)}
                    />
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => handleSelectIndustry('update_log')}
              className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all ${
                activeTab === 'update_log'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              <span>{t.updateLogTab}</span>
              {latestUpdateCount > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                    activeTab === 'update_log'
                      ? 'bg-white/25 text-white'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {latestUpdateCount}
                </span>
              )}
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-7xl px-3.5 py-5 sm:px-6 sm:py-6 lg:px-8">
        {activeTab === 'overview' ? (
          <div className="space-y-6">
            {/* Executive Summary Hero Banner */}
            <section className="rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 p-5 text-white shadow-sm sm:p-6">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="max-w-2xl">
                  <button
                    type="button"
                    onClick={() => setScoreModalTarget({ mode: 'overall' })}
                    className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold text-blue-200 transition-colors hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                    title={t.inspectScoreTitle(t.overallScoreTitle)}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${getStatusDotColor(data.meta.overallStatus)}`}
                    />
                    <span>
                      {t.heroBadgePrefix}: {getStatusLabel(data.meta.overallStatus, lang)} (
                      {data.meta.overallScore > 0 ? '+' : ''}
                      {data.meta.overallScore.toFixed(1)})
                    </span>
                    <Info className="h-3 w-3 opacity-80" />
                  </button>
                  <h2 className="mt-2.5 text-xl font-extrabold tracking-tight sm:text-2xl lg:text-3xl">
                    {t.heroTitle}
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                    {t.heroDesc(data.meta.totalSeries, data.meta.totalIndustries)}
                  </p>
                </div>

                {/* Status Summary Tiles */}
                <div className="grid grid-cols-3 gap-2.5 sm:gap-3 lg:w-[340px] lg:shrink-0">
                  <div className="rounded-xl bg-emerald-500/15 p-3 ring-1 ring-emerald-400/25">
                    <div className="text-[11px] font-semibold text-emerald-200">{t.expanding}</div>
                    <div className="mt-1 text-2xl font-extrabold text-emerald-300">
                      {data.meta.statusCounts.expanding}
                    </div>
                    <div className="text-[10px] text-emerald-200/70">{t.industriesUnit}</div>
                  </div>
                  <div className="rounded-xl bg-amber-500/15 p-3 ring-1 ring-amber-400/25">
                    <div className="text-[11px] font-semibold text-amber-200">{t.stable}</div>
                    <div className="mt-1 text-2xl font-extrabold text-amber-300">
                      {data.meta.statusCounts.stable}
                    </div>
                    <div className="text-[10px] text-amber-200/70">{t.industriesUnit}</div>
                  </div>
                  <div className="rounded-xl bg-rose-500/15 p-3 ring-1 ring-rose-400/25">
                    <div className="text-[11px] font-semibold text-rose-200">{t.contracting}</div>
                    <div className="mt-1 text-2xl font-extrabold text-rose-300">
                      {data.meta.statusCounts.contracting}
                    </div>
                    <div className="text-[10px] text-rose-200/70">{t.industriesUnit}</div>
                  </div>
                </div>
              </div>
            </section>

            {/* Industry Scorecard Grid */}
            <ScorecardGrid
              scorecards={data.scorecards}
              onSelectIndustry={handleSelectIndustry}
              onOpenScoreBreakdown={(industryId) =>
                setScoreModalTarget({ mode: 'sector', industryId })
              }
            />

            {/* Cross-Sector Momentum Bar Chart */}
            <SectorComparisonChart
              scorecards={data.scorecards}
              series={data.series}
              referenceYear={Number(data.meta.generatedAt.slice(0, 4)) || undefined}
              onSelectIndustry={handleSelectIndustry}
              onOpenDetail={() => setScoreModalTarget({ mode: 'overall' })}
            />
          </div>
        ) : activeTab === 'update_log' ? (
          <UpdateLogView data={data} onJumpToSeries={handleJumpToSeries} />
        ) : (
          activeIndustry && (
            <div className="space-y-5">
              {/* Industry Header Banner */}
              <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-6">
                <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                  <div className="flex items-start gap-3.5">
                    <div
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm sm:h-12 sm:w-12"
                      style={{ backgroundColor: activeIndustry.accent }}
                    >
                      <IndustryIcon name={activeIndustry.icon} className="h-5 w-5 sm:h-6 sm:w-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-extrabold text-slate-900 sm:text-2xl">
                          {activeIndustry.name}
                        </h2>
                        {activeScorecard && (
                          <button
                            type="button"
                            onClick={() =>
                              setScoreModalTarget({
                                mode: 'sector',
                                industryId: activeIndustry.id,
                              })
                            }
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${getStatusBadgeClasses(activeScorecard.status)}`}
                            title={t.inspectScoreTitle(activeIndustry.name)}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${getStatusDotColor(activeScorecard.status)}`}
                            />
                            <span>
                              {getStatusLabel(activeScorecard.status, lang)} (
                              {activeScorecard.prospectScore > 0 ? '+' : ''}
                              {activeScorecard.prospectScore.toFixed(1)})
                            </span>
                            <Info className="h-3 w-3 opacity-75" />
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
                        {activeIndustry.description}
                      </p>
                      {activeScorecard && (
                        <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
                          <span className="font-bold text-slate-900">{t.prospectTakeaway}</span>{' '}
                          {activeScorecard.takeaway}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Responsive Interactive Controls: Timeframe & View Mode */}
                <div className="mt-4 flex flex-col gap-2.5 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  {/* Timeframe Segmented Control */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500">{t.rangeLabel}</span>
                    <div className="inline-flex flex-1 rounded-xl bg-slate-100 p-1 sm:flex-initial">
                      {TIMEFRAMES.map((tf) => (
                        <button
                          key={tf.id}
                          type="button"
                          onClick={() => setTimeframe(tf.id)}
                          className={`min-h-[34px] flex-1 rounded-lg px-3 py-1 text-xs font-semibold transition-all sm:flex-initial ${
                            timeframe === tf.id
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tf.id === 'ALL' ? t.rangeAll : tf.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* View Mode + Policy Events Toggle */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500">{t.viewLabel}</span>
                    <div className="inline-flex flex-1 rounded-xl bg-slate-100 p-1 sm:flex-initial">
                      {VIEW_MODES.map((vm) => {
                        const label =
                          vm.id === 'value' ? t.viewLevel : vm.id === 'yoy' ? t.viewYoy : t.viewPop;
                        const shortLabel =
                          vm.id === 'value'
                            ? t.viewLevelShort
                            : vm.id === 'yoy'
                              ? t.viewYoyShort
                              : t.viewPopShort;
                        return (
                          <button
                            key={vm.id}
                            type="button"
                            onClick={() => setViewMode(vm.id)}
                            className={`min-h-[34px] flex-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all sm:flex-initial sm:px-3 ${
                              viewMode === vm.id
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <span className="sm:hidden">{shortLabel}</span>
                            <span className="hidden sm:inline">{label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {activeIndustry.id === 'wages_income' &&
                      data.wageAnalytics?.scopeLabels?.alternative && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-emerald-700">{t.scopeLabel}</span>
                          <div className="inline-flex rounded-xl bg-emerald-50 p-1 ring-1 ring-inset ring-emerald-200/80">
                            <button
                              type="button"
                              onClick={() => setWageScope('primary')}
                              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                                wageScope === 'primary'
                                  ? 'bg-emerald-600 text-white shadow-2xs'
                                  : 'text-emerald-800 hover:bg-emerald-100/70'
                              }`}
                            >
                              {data.wageAnalytics.scopeLabels.primary}
                            </button>
                            <button
                              type="button"
                              onClick={() => setWageScope('alternative')}
                              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                                wageScope === 'alternative'
                                  ? 'bg-emerald-600 text-white shadow-2xs'
                                  : 'text-emerald-800 hover:bg-emerald-100/70'
                              }`}
                            >
                              {data.wageAnalytics.scopeLabels.alternative}
                            </button>
                          </div>
                        </div>
                      )}

                    {activeIndustryEvents.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowEvents((v) => !v)}
                        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                          showEvents
                            ? 'border-amber-200 bg-amber-50 text-amber-800 shadow-2xs'
                            : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                        }`}
                        title={t.eventsToggleTitle}
                      >
                        <Flag className="h-3.5 w-3.5" />
                        <span>{showEvents ? t.eventsOn : t.eventsOff}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Tappable Policy & Special Event Pills Strip */}
                {showEvents && activeIndustryEvents.length > 0 && (
                  <div className="mt-3 border-t border-slate-100 pt-3">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <Flag className="h-3 w-3 text-amber-500" />
                      <span>{t.highlightedEventsEyebrow}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeIndustryEvents.map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => setSelectedEvent(ev)}
                          className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50/80 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-all hover:border-slate-300 hover:bg-white hover:shadow-2xs active:scale-[0.99]"
                        >
                          <span
                            className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-sm px-1 text-[10px] font-bold text-white"
                            style={{ backgroundColor: ev.color }}
                          >
                            #{ev.badgeIndex}
                          </span>
                          <span className="text-slate-900">{ev.shortLabel}</span>
                          <span className="text-slate-400">({formatEventDateRange(ev, lang)})</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Optional Local ETL Connector Notice for this Industry */}
              {activeIndustryConnectors.length > 0 && (
                <div className="flex flex-col gap-2.5 rounded-2xl border border-amber-200/80 bg-amber-50/70 p-3.5 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                  <div className="flex items-start gap-2.5">
                    <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <span className="font-bold">{t.localConnectorNotice}</span>{' '}
                      {activeIndustryConnectors.map((c) => c.title).join(', ')} — {t.localConnectorMid}{' '}
                      <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">
                        BOT_API_KEY
                      </code>{' '}
                      {t.localConnectorOrDrop}{' '}
                      <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">
                        {activeIndustryConnectors[0].filename}
                      </code>{' '}
                      {t.localConnectorAndRun}{' '}
                      <code className="font-mono text-[11px]">./scripts/run_local_etl.sh --push</code>.
                    </div>
                  </div>
                  <a
                    href={activeIndustryConnectors[0].portalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 self-start rounded-lg bg-amber-100 px-2.5 py-1.5 font-semibold text-amber-900 hover:bg-amber-200 sm:self-center"
                  >
                    {t.officialPortal}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}

              {/* Grouped Industry Charts Grid (1-col Mobile, 2-col iPad Landscape / Notebook) */}
              <section
                aria-label={`${activeIndustry.name} grouped charts`}
                className="grid grid-cols-1 gap-4 lg:grid-cols-2"
              >
                {activeIndustry.id === 'population_labor' && data.populationPyramid && (
                  <PopulationPyramidCard
                    pyramid={data.populationPyramid}
                    onOpenDetail={() =>
                      setSelectedDetail(getSpecialChartDetail('population_pyramid', lang))
                    }
                  />
                )}
                {activeIndustry.id === 'population_labor' && popTotalSeries && (
                  <SeriesChartCard
                    key={popTotalSeries.id}
                    series={popTotalSeries}
                    accentColor={activeIndustry.accent}
                    timeframe={timeframe}
                    viewMode={viewMode}
                    events={activeIndustryEvents}
                    showEvents={showEvents}
                    onSelectEvent={setSelectedEvent}
                    onOpenDetail={(s) => setSelectedDetail(getSeriesDetail(s, lang))}
                    highlighted={highlightedSeriesId === popTotalSeries.id}
                    className="lg:col-span-2"
                  />
                )}
                {activeIndustry.id === 'population_labor' && data.vitalStats && (
                  <VitalStatsCards
                    vitalStats={data.vitalStats}
                    events={activeIndustryEvents}
                    showEvents={showEvents}
                    onSelectEvent={setSelectedEvent}
                    onOpenBirthsDeathsDetail={() =>
                      setSelectedDetail(getSpecialChartDetail('vital_births_deaths', lang))
                    }
                    onOpenMarriagesDetail={() =>
                      setSelectedDetail(getSpecialChartDetail('vital_marriages_divorces', lang))
                    }
                  />
                )}
                {displayedSeries.map((series) => (
                  <SeriesChartCard
                    key={series.id}
                    series={series}
                    accentColor={activeIndustry.accent}
                    timeframe={timeframe}
                    viewMode={viewMode}
                    events={activeIndustryEvents}
                    showEvents={showEvents}
                    onSelectEvent={setSelectedEvent}
                    onOpenDetail={(s) => setSelectedDetail(getSeriesDetail(s, lang))}
                    highlighted={highlightedSeriesId === series.id}
                    className={
                      series.id === 'wage_real_nominal_lci_q' ? 'lg:col-span-2' : ''
                    }
                  />
                ))}
                {activeIndustry.id === 'wages_income' && data.wageAnalytics?.householdSes && (
                  <WageHouseholdCard
                    data={data.wageAnalytics.householdSes}
                    onOpenDetail={() =>
                      setSelectedDetail(getSpecialChartDetail('wage_household_ses', lang))
                    }
                  />
                )}
                {activeIndustry.id === 'wages_income' && data.wageAnalytics?.industryEarnings && (
                  <WageIndustryCompareCard
                    industryEarnings={data.wageAnalytics.industryEarnings}
                    industryLci={data.wageAnalytics.industryLci}
                    scope={wageScope}
                    scopeLabel={
                      wageScope === 'alternative'
                        ? data.wageAnalytics.scopeLabels?.alternative ?? 'Private Sector'
                        : data.wageAnalytics.scopeLabels?.primary ?? 'All Employees'
                    }
                    onOpenDetail={() =>
                      setSelectedDetail(getSpecialChartDetail('wage_industry_compare', lang))
                    }
                  />
                )}
                {activeIndustry.id === 'wages_income' && data.wageAnalytics?.occupationEarnings && (
                  <WageOccupationCard
                    data={data.wageAnalytics.occupationEarnings}
                    onOpenDetail={() =>
                      setSelectedDetail(getSpecialChartDetail('wage_occupation', lang))
                    }
                  />
                )}
                {activeIndustry.id === 'wages_income' && data.wageAnalytics?.educationEarnings && (
                  <WageEducationCard
                    data={data.wageAnalytics.educationEarnings}
                    onOpenDetail={() =>
                      setSelectedDetail(getSpecialChartDetail('wage_education', lang))
                    }
                  />
                )}
                {activeIndustry.id === 'tourism' && data.tourismAnalytics && (
                  <TourismDemographicsCard
                    data={data.tourismAnalytics}
                    onOpenDetail={() =>
                      setSelectedDetail(getSpecialChartDetail('tourism_demographics', lang))
                    }
                  />
                )}
                {activeIndustry.id === 'tourism' && data.tourismAnalytics?.spending && (
                  <TourismSpendingCard
                    data={data.tourismAnalytics.spending}
                    onOpenDetail={() =>
                      setSelectedDetail(getSpecialChartDetail('tourism_spending', lang))
                    }
                  />
                )}
                {activeIndustry.id === 'tourism' && (
                  <TourismPortOfEntryCard
                    data={data.tourismAnalytics?.portsOfEntry}
                    onOpenDetail={() =>
                      setSelectedDetail(getSpecialChartDetail('tourism_ports', lang))
                    }
                  />
                )}
                {activeIndustry.id === 'food_beverage' && (
                  <RestaurantBreakdownCard
                    data={data.restaurantAnalytics}
                    onOpenDetail={() =>
                      setSelectedDetail(getSpecialChartDetail('restaurant_breakdown', lang))
                    }
                  />
                )}
              </section>
            </div>
          )
        )}
      </main>

      {/* Clean Footer */}
      <footer className="mt-10 border-t border-slate-200/80 bg-white py-5 text-xs text-slate-500">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-3.5 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex flex-col gap-1">
            <div>
              {t.footerUpdated}{' '}
              <strong className="text-slate-700">{formatUtcTimestamp(data.meta.generatedAt, lang)}</strong>
            </div>
            <div>{t.footerSources}</div>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackOpen(true)}
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-white hover:text-slate-900"
          >
            <img
              src={`${import.meta.env.BASE_URL}images/feedback-logo.png`}
              alt=""
              className="h-4 w-4 shrink-0 rounded-sm object-contain"
            />
            <span>{t.feedbackTitle}</span>
          </button>
        </div>
      </footer>

      {/* Private Contact & Feedback Modal (Google Forms) */}
      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />

      {/* Data Pipeline & Hybrid Local ETL Status Modal */}
      <DataPipelineModal
        open={pipelineOpen}
        onClose={() => setPipelineOpen(false)}
        data={data}
      />

      {/* Indicator Methodology, Calculation & Special Data Note Modal */}
      <ChartDetailModal
        detail={selectedDetail}
        onClose={() => setSelectedDetail(null)}
        onDownloadCsv={handleDownloadDetailCsv}
      />

      {/* Thailand Policy / Special Event Detail Modal */}
      <EventDetailModal
        event={selectedEvent}
        onClose={() => setSelectedEvent(null)}
      />

      {/* Live Score Formula & Weight Breakdown Modal */}
      <ScoreBreakdownModal
        target={scoreModalTarget}
        scorecards={data.scorecards}
        series={data.series}
        referenceYear={Number(data.meta.generatedAt.slice(0, 4)) || undefined}
        onClose={() => setScoreModalTarget(null)}
        onChangeTarget={setScoreModalTarget}
        onJumpToSeries={handleJumpToSeries}
        onSelectIndustry={handleSelectIndustry}
      />
    </div>
  );
}
