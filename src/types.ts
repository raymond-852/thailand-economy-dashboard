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

export type WageScopeMode = 'primary' | 'alternative';

export interface HouseholdSesRow {
  year: string;
  incomeWholeKingdom: number;
  expenditureWholeKingdom: number | null;
  incomeGreaterBangkok: number | null;
  incomeCentral: number | null;
  incomeNorth: number | null;
  incomeNortheast: number | null;
  incomeSouth: number | null;
}

export interface HouseholdSesData {
  sourceName: string;
  origin: string;
  latestYear: string;
  rows: HouseholdSesRow[];
}

export interface WageRankedItem {
  code: string;
  name: string;
  value: number;
  yoyPct: number | null;
}

export interface WageEducationData {
  latestPeriod: string;
  levels: WageRankedItem[];
  trendPeriods: string[];
  byLevelPeriod: Record<string, Record<string, number>>;
}

export interface WageOccupationData {
  latestPeriod: string;
  occupations: WageRankedItem[];
  trendPeriods: string[];
  byOccPeriod: Record<string, Record<string, number>>;
}

export interface WageIndustryLciItem {
  code: string;
  name: string;
  indexValue: number;
  yoyPct: number | null;
  isTotal?: boolean;
}

export interface WageAnalyticsData {
  scopeLabels?: {
    primary: string;
    alternative?: string;
    surveyOnlyNote?: string;
  };
  householdSes?: HouseholdSesData | null;
  educationEarnings?: WageEducationData | null;
  occupationEarnings?: WageOccupationData | null;
  industryEarnings?: {
    latestPeriod: string;
    primary: WageRankedItem[];
    alternative?: WageRankedItem[];
  } | null;
  industryLci?: {
    latestPeriod: string;
    items: WageIndustryLciItem[];
  } | null;
}

export interface RestaurantTypeItem {
  code: string;
  name: string;
  receiptsThbMn: number | null;
  receiptsYoyPct: number | null;
  establishments: number | null;
  establishmentsYoyPct: number | null;
}

export interface RestaurantSubCategoryItem {
  code: string;
  name: string;
  nameTh: string;
  receiptsThbMn: number | null;
  receiptsSharePct: number | null;
  receiptsGrowthPct: number | null;
  establishments: number | null;
  establishmentsSharePct: number | null;
  establishmentsGrowthPct: number | null;
  avgReceiptsPerEstThbK: number | null;
}

export interface RestaurantSubCategoryYearData {
  prevYear: string | null;
  totalReceiptsThbMn: number | null;
  totalEstablishments: number | null;
  items: RestaurantSubCategoryItem[];
}

export interface RestaurantSubCategoryData {
  sourceName: string;
  latestYear: string;
  years: string[];
  byYear: Record<string, RestaurantSubCategoryYearData>;
}

export interface RestaurantAnalyticsData {
  latestPeriod: string;
  sourceName: string;
  origin: string;
  totalReceiptsThbMn: number | null;
  totalEstablishments: number | null;
  byType: RestaurantTypeItem[];
  trendPeriods: string[];
  receiptsByTypePeriod: Record<string, Record<string, number>>;
  establishmentsByTypePeriod: Record<string, Record<string, number>>;
  fbSubCategories?: RestaurantSubCategoryData | null;
}

export interface TourismNationalityItem {
  code: string;
  name: string;
  region: string;
  arrivals: number;
  sharePct: number;
  yoyPct: number | null;
}

export interface TourismRegionItem {
  region: string;
  arrivals: number;
  sharePct: number;
  yoyPct: number | null;
}

export interface TourismDemographicsProfile {
  latestPeriod: string;
  malePct: number;
  femalePct: number;
  ageGroups: { group: string; sharePct: number; arrivals?: number }[];
}

export interface TourismPortItem {
  code: string;
  name: string;
  mode: 'air' | 'land' | 'sea';
  borderCountry?: 'Malaysia' | 'Laos' | 'Cambodia' | 'Myanmar';
  arrivals: number;
  sharePct: number;
  yoyPct: number | null;
}

export interface TourismPortTrendSeries {
  periods: string[];
  total: (number | null)[];
  byAirport: Record<string, (number | null)[]>;
}

export interface TourismPortsData {
  latestPeriod: string;
  sourceName: string;
  modeSummary: {
    mode: 'air' | 'land' | 'sea';
    arrivals: number;
    sharePct: number;
    yoyPct: number | null;
  }[];
  airports: TourismPortItem[];
  landBorders: TourismPortItem[];
  seaports: TourismPortItem[];
  annualTrend?: TourismPortTrendSeries | null;
  quarterlyTrend?: TourismPortTrendSeries | null;
  monthlyTrend?: TourismPortTrendSeries | null;
}

export interface TourismSpendingItem {
  nationality: string;
  region: string;
  arrivals: number;
  totalReceiptsThbBn: number;
  sharePct: number;
  avgSpendPerTripThb: number;
  avgSpendPerDayThb: number;
  avgLengthOfStayDays: number;
}

export interface TourismArrivalsTrendData {
  periods: string[];
  total: (number | null)[];
  byNationality: Record<string, (number | null)[]>;
  byRegion: Record<string, (number | null)[]>;
}

export interface TourismSpendingTrendSeries {
  receiptsThbBn: (number | null)[];
  avgSpendPerTripThb: (number | null)[];
  avgSpendPerDayThb: (number | null)[];
  avgLengthOfStayDays: (number | null)[];
}

export interface TourismSpendingTrendData {
  periods: string[];
  allForeigners: TourismSpendingTrendSeries;
  byNationality: Record<string, TourismSpendingTrendSeries>;
}

export interface TourismAnalyticsData {
  arrivalsPeriod: string;
  arrivalsSourceName: string;
  origin: string;
  totalArrivals: number;
  totalArrivalsYoyPct: number | null;
  byNationality: TourismNationalityItem[];
  byRegion: TourismRegionItem[];
  annualTrend?: TourismArrivalsTrendData | null;
  quarterlyTrend?: TourismArrivalsTrendData | null;
  monthlyTrend?: TourismArrivalsTrendData | null;
  demographics?: TourismDemographicsProfile | null;
  portsOfEntry?: TourismPortsData | null;
  spending?: {
    latestPeriod: string;
    sourceName: string;
    totalReceiptsThbBn: number;
    avgSpendPerDayThb: number;
    avgLengthOfStayDays: number;
    items: TourismSpendingItem[];
    annualTrend?: TourismSpendingTrendData | null;
    quarterlyTrend?: TourismSpendingTrendData | null;
  } | null;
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
  wageAnalytics?: WageAnalyticsData | null;
  restaurantAnalytics?: RestaurantAnalyticsData | null;
  tourismAnalytics?: TourismAnalyticsData | null;
  populationPyramid?: PopulationPyramidData | null;
  vitalStats?: VitalStatsData | null;
  localConnectors: LocalConnector[];
}
