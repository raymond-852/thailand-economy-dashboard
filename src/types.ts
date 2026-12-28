export type ProspectStatus = 'Expanding' | 'Stable' | 'Contracting';
export type ViewMode = 'value' | 'yoy' | 'pop';
export type Timeframe = '1Y' | '3Y' | '5Y' | 'ALL';

export interface Observation {
  date: string;
  value: number;
  yoy: number | null;
  pop: number | null;
  rawValue?: number;
}

export interface OverlaySeries {
  id: string;
  name: string;
  color: string;
  unit: string;
  isRate: boolean;
  observations: Observation[];
}

export interface Constituent {
  ticker: string;
  symbol: string;
  latestDate: string;
  latestPrice: number;
  yoyPct: number | null;
}

export interface SeriesItem {
  id: string;
  industry: string;
  title: string;
  subtitle: string;
  unit: string;
  frequency: 'monthly' | 'quarterly' | 'annual';
  sourceName: string;
  origin: 'Cloud API' | 'BOT Open API' | 'Local ETL';
  polarity: 'higher_better' | 'lower_better' | 'neutral';
  weight: number;
  chartType: 'line' | 'area' | 'bar' | 'step';
  isRate: boolean;
  latestDate: string | null;
  latestValue: number | null;
  latestYoy: number | null;
  latestPop: number | null;
  freshness: 'fresh' | 'aging' | 'stale' | 'missing' | 'structural';
  updatedAt: string;
  primaryLabel?: string;
  constituents?: Constituent[];
  overlaySeries?: OverlaySeries[];
  observations: Observation[];
}

export interface IndustryMeta {
  id: string;
  name: string;
  shortName: string;
  icon: string;
  description: string;
  accent: string;
}

export interface Scorecard {
  industryId: string;
  name: string;
  shortName: string;
  icon: string;
  accent: string;
  description: string;
  status: ProspectStatus;
  prospectScore: number;
  seriesCount: number;
  primaryKpi: {
    seriesId: string;
    label: string;
    value: number;
    unit: string;
    date: string;
    yoy: number | null;
    pop: number | null;
    isRate: boolean;
  } | null;
  sparkline: { date: string; value: number }[];
  takeaway: string;
}

export interface LocalConnector {
  id: string;
  title: string;
  industry: string;
  filename: string;
  portalUrl: string;
  active: boolean;
}

export interface PyramidBracket {
  ageGroup: string;
  maleM: number;
  femaleM: number;
  malePct: number;
  femalePct: number;
}

export interface PyramidYearSnapshot {
  year: string;
  totalM: number;
  maleTotalM: number;
  femaleTotalM: number;
  maleSharePct: number;
  femaleSharePct: number;
  youthPct: number;
  workingAgePct: number;
  seniorPct: number;
  brackets: PyramidBracket[];
}

export interface PopulationPyramidData {
  sourceName: string;
  origin: string;
  latestYear: string;
  years: string[];
  byYear: Record<string, PyramidYearSnapshot>;
}

export interface BirthsDeathsRow {
  year: string;
  birthsMale: number;
  birthsFemale: number;
  birthsTotal: number;
  deathsMale: number;
  deathsFemale: number;
  deathsTotal: number;
  naturalBalance: number;
  birthSexRatio: number;
  deathMaleSharePct: number;
}

export interface MarriagesDivorcesRow {
  year: string;
  marriages: number;
  divorces: number;
  divorceToMarriagePct: number;
}

export interface VitalStatsData {
  sourceName: string;
  origin: string;
  birthsDeathsLatestYear: string | null;
  marriagesLatestYear: string | null;
  birthsDeaths: BirthsDeathsRow[];
  marriagesDivorces: MarriagesDivorcesRow[];
}

export interface PolicyEvent {
  id: string;
  kind: 'point' | 'period';
  date?: string; // YYYY-MM for point events
  startDate?: string; // YYYY-MM for period events
  endDate?: string; // YYYY-MM for period events
  shortLabel: string;
  title: string;
  category: string;
  color: string;
  industries: string[];
  summary: string;
  businessImpact: string;
}

export interface PolicyEventsPayload {
  description?: string;
  events: PolicyEvent[];
}

export interface UpdateLogItem {
  id: string;
  title: string;
  industry: string;
  previousDate: string | null;
  latestDate: string;
  latestValue: number | null;
  unit: string;
  latestYoy: number | null;
  isRate: boolean;
  origin: string;
}

export interface UpdateLogEntry {
  generatedAt: string;
  etlMode: string;
  overallStatus: ProspectStatus;
  overallScore: number;
  updatesCount: number;
  updates: UpdateLogItem[];
}

export interface DashboardPayload {
  meta: {
    title: string;
    generatedAt: string;
    runMode: string;
    botApiEnabled: boolean;
    totalSeries: number;
    totalIndustries: number;
    overallScore: number;
    overallStatus: ProspectStatus;
    statusCounts: {
      expanding: number;
      stable: number;
      contracting: number;
    };
    newDataUpdates?: UpdateLogItem[];
    failedSourcesCount: number;
    localPendingCount: number;
  };
  industries: IndustryMeta[];
  scorecards: Scorecard[];
  series: SeriesItem[];
  updateLog?: UpdateLogEntry[];
  populationPyramid?: PopulationPyramidData | null;
  vitalStats?: VitalStatsData | null;
  localConnectors: LocalConnector[];
}
