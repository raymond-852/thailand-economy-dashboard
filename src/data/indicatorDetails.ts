import type { SeriesItem } from '../types';
import type { Language } from '../i18n/I18nContext';
import { DETAILS_TH, formatScoringRoleTh } from '../i18n/indicatorDetailsTh';
import { localizeFrequency, localizeOrigin } from '../i18n/ui';
import { localizeSourceName } from '../i18n/catalogTh';

export interface SourceLink {
  label: string;
  url: string;
}

export interface IndicatorDetail {
  id: string;
  title: string;
  subtitle?: string;
  whatItMeasures: string;
  calculationMethod: string;
  formula?: string;
  businessImplication: string;
  keyThreshold?: string;
  specialNote?: string;
  seriesCode: string;
  sourceName: string;
  sourceUrl?: string;
  sourceLinkLabel?: string;
  sourceLinks?: SourceLink[];
  isBotApi?: boolean;
  frequency: string;
  origin: string;
  scoringRole: string;
}

interface RawDetailSpec {
  whatItMeasures: string;
  calculationMethod: string;
  formula?: string;
  businessImplication: string;
  keyThreshold?: string;
  specialNote?: string;
  seriesCode: string;
}

const COVID_LFS_NOTE =
  'NSO paused monthly Labour Force Survey releases during COVID-19 (Jan 2021 – Jul 2022; quarterly data only). In 2022, NSO also re-benchmarked its adult population base to the updated NESDC demographic projection, creating a one-time step change when monthly reporting resumed in Aug 2022.';

const COVID_TOURISM_NOTE =
  'Thailand closed international borders during COVID-19 (Apr 2020 – late 2021), resulting in near-zero inbound volume and distorted YoY percentage swings during the 2022–2023 reopening.';

const OIE_NOTE =
  'Office of Industrial Economics (OIE) rebased its chain-linked industrial indices to 2021 = 100 (data starts Jan 2021). Because oie.go.th may restrict non-Thai cloud IPs, local MacBook refresh over a Thailand IP updates this series if GitHub Actions is blocked.';

const BOT_LOAN_2024_NOTE =
  'Bank of Thailand introduced its modernized financial institution statistical taxonomy in Jul 2024, so history begins with the new reporting standard rather than splicing incompatible legacy definitions.';

const BOT_SPI_NOTE =
  'Rebased to 2022 = 100 by the Bank of Thailand (from Jan 2016 onward). Monthly prints show natural seasonality around Q4–Q1 tourism peaks and Songkran (April).';

const WB_STRUCTURAL_NOTE =
  'Harmonized annual estimates from UN World Population Prospects / ILO published via World Bank Direct API (updated through 2024–2025). Designed for long-term demographic structure rather than month-to-month cycle tracking.';

const EQUITY_BASKET_NOTE =
  'Equal-weighted monthly adjusted-close index of leading Stock Exchange of Thailand (.BK) bellwethers, normalized to 100 in Jan 2019 (pre-COVID baseline). Market prices are forward-looking and reflect investor expectations plus macro/valuation sentiment.';

const BOT_LFS_WAGE_NOTE =
  'Official BOT / NSO Labour Force Survey quarterly average monthly wage excludes overtime, bonuses, and non-cash benefits. Historical 2015-Q1–2024-Q4 series come from BOT Open API (RLLFSWAGEQ*), extended through 2026-Q3 using NSO Thailand’s official Labour Force Survey catalog (LFS_02_20545_18 via data/local_drop/nso_lfs_wage_industry.csv). NSO omitted Whole Kingdom per-industry aggregates for 2025-Q1–2026-Q2 before resuming in 2026-Q3 (omitted cleanly with zero interpolation).';

const BOT_LCI_NOTE =
  'Bank of Thailand quarterly Labour Cost Index (including overtime, bonuses, and other wage payments) compiled from enterprise payroll surveys, updated through 2026-Q2.';

const NSO_SES_NOTE =
  'Thailand’s National Statistical Office (NSO) conducts the full Household Socio-Economic Survey (SES) income module biennially (odd years: 2015, 2017, 2019, 2021, 2023, 2025). Maintained via data/local_drop/nso_household_income_ses.csv using exact published NSO figures with zero interpolation for even years.';

const DETAILS_BY_ID: Record<string, RawDetailSpec> = {
  // === OVERVIEW & SPECIAL CHARTS ===
  sector_comparison: {
    whatItMeasures:
      'Compares composite corporate business momentum across all tracked Thailand economic sectors on a single standardized scale.',
    calculationMethod:
      'For each sector, every directional indicator (excluding neutral context metrics) is scored using its latest YoY % change (or percentage-point change for rates). Lower-is-better indicators (e.g., Unemployment, NPLs, Household Debt, Delinquencies, Inventory) are sign-inverted, clamped to [-25, +25] to prevent single-metric distortion, and combined via a weighted average.',
    formula: 'Sector Score = Σ (weight_i × clamp(direction_i × YoY_i, -25, +25)) / Σ weight_i',
    businessImplication:
      'Quickly separates expanding Thai sectors with strong corporate tailwinds from sectors facing revenue, demand, or balance-sheet headwinds. Clicking any bar jumps directly to that sector’s grouped charts.',
    keyThreshold: '≥ +2.0 Expanding · -2.0 to +2.0 Stable · ≤ -2.0 Contracting',
    specialNote:
      'Annual IMF forecast series are evaluated using the current-year actual/estimate rather than future 2030 projections so the scorecard reflects present operating conditions.',
    seriesCode: 'Composite (All Tracked Sectors)',
  },
  population_pyramid: {
    whatItMeasures:
      'Full demographic age and gender distribution of Thailand across 17 five-year age brackets (0–4 up to 80+) for both Males and Females.',
    calculationMethod:
      'World Bank WDI provides each 5-year bracket as a percentage of total Male or Female population. Each bar is computed by multiplying the bracket share by total Male or Female population (in Millions) and dividing by total population for % share.',
    formula: 'Age Bracket (M) = (% of Sex Population / 100) × Total Sex Population (M)',
    businessImplication:
      'Reveals Thailand’s rapid transition from a youthful labor-rich pyramid (2000) to a top-heavy aging urn (2025). Shrinking younger cohorts tighten labor supply and school/entry-consumer markets while expanding 55+ cohorts boost healthcare, wellness, insurance, and silver-economy demand.',
    keyThreshold: 'UN "Aged Society" > 14% aged 65+ (Thailand crossed this) · "Super-Aged" > 20%',
    specialNote: WB_STRUCTURAL_NOTE,
    seriesCode: 'WB WDI SP.POP.{0004..80UP}.{MA,FE}.5Y',
  },
  vital_births_deaths: {
    whatItMeasures:
      'Annual registered live births and registered deaths in Thailand broken down by Male and Female, together with Net Natural Population Balance (Births minus Deaths).',
    calculationMethod:
      'Compiled from Thailand’s Department of Provincial Administration (DOPA) Civil Registry and NSO Statistical Yearbook Thailand. Natural Balance equals Total Live Births minus Total Deaths each calendar year.',
    formula: 'Natural Balance = (Male Births + Female Births) − (Male Deaths + Female Deaths)',
    businessImplication:
      'Thailand crossed into structural natural population decline in 2021 (deaths exceeding births every year since, reaching -109K in 2024). Falling births shrink maternity, pediatric, and future schooling demand, while higher male mortality (~56% of all deaths) drives a larger female senior consumer segment.',
    keyThreshold: 'Natural Balance < 0 = Natural Population Shrinkage (crossed in 2021)',
    specialNote:
      'DOPA’s web portal blocks automated bots, so this series is maintained via data/local_drop/dopa_births_deaths_by_sex.csv. Exact NSO/DOPA sex breakdowns are used for 2019–2024 births and 2015–2023 deaths; 2024 deaths total (571,646) uses the official 56.2%/43.8% male/female ratio pending final Statistical Yearbook release, and 2015–2018 total births use Thailand’s 1.06 sex ratio at birth.',
    seriesCode: 'DOPA Civil Registry (data/local_drop/dopa_births_deaths_by_sex.csv)',
  },
  vital_marriages_divorces: {
    whatItMeasures:
      'Annual number of legally registered marriages and legally registered divorces across Thailand, alongside the Divorce-to-Marriage Ratio (%).',
    calculationMethod:
      'Direct annual nationwide civil-registration totals from DOPA (Ministry of Interior) / NSO Statistical Yearbook. Divorce-to-Marriage Ratio divides registered divorces by registered marriages in the same year.',
    formula: 'Divorce-to-Marriage Ratio (%) = (Registered Divorces / Registered Marriages) × 100',
    businessImplication:
      'Marriages drive big-ticket household formation spending (weddings, condos/houses, furniture, appliances, family cars). Rising divorce ratios (~56% in 2024) and delayed marriage fuel rapid growth in single-person households—boosting compact condos, convenience retail (7-Eleven), ready-to-eat meals, pet care, and solo dining.',
    keyThreshold: 'Ratio > 50% signals more than 1 legal divorce per 2 new marriages (crossed in 2023)',
    specialNote:
      'DOPA’s STATFAM portal blocks automated bots, so this dataset is maintained via data/local_drop/dopa_marriages_divorces.csv (pre-seeded with verified 2015–2024 DOPA/NSO counts). Marriage registrations dipped sharply during COVID-19 (2020–2021) before rebounding in 2022; Thailand’s Equal Marriage law took effect in Jan 2025.',
    seriesCode: 'DOPA STATFAM (data/local_drop/dopa_marriages_divorces.csv)',
  },

  // === 1B. GLOBAL ECONOMY IMPACT ===
  global_us_equities_m: {
    whatItMeasures:
      'Monthly performance of the S&P 500 (broad US large-cap corporate benchmark) alongside the Nasdaq 100 (global technology & growth leader), both rebased to Jan 2019 = 100.',
    calculationMethod:
      'Each monthly adjusted-close index level is divided by its Jan 2019 base level and multiplied by 100 so both indices plot cleanly on a shared scale.',
    formula: 'Indexed Level = (Monthly Close / Jan 2019 Close) × 100',
    businessImplication:
      'US equity rallies signal global risk-on liquidity and healthier foreign institutional appetite for ASEAN/SET equities, as well as resilient US export demand for Thai electronics and consumer goods.',
    keyThreshold: '100 = Jan 2019 pre-COVID baseline · Higher YoY = Risk-on global backdrop',
    seriesCode: 'Yahoo Finance ^GSPC & ^NDX (2019=100)',
  },
  global_partner_equities_m: {
    whatItMeasures:
      'Monthly equity trends for Thailand’s two largest trade, tourism, and industrial FDI partners: China (CSI 300) and Japan (Nikkei 225), rebased to Jan 2019 = 100.',
    calculationMethod:
      'Monthly closing levels of China CSI 300 (510300.SS in CNY) and Tokyo Nikkei 225 (^N225 in JPY) are each normalized to 100 in Jan 2019.',
    formula: 'Indexed Level = (Partner Index Close / Jan 2019 Close) × 100',
    businessImplication:
      'Chinese equity and wealth confidence influences inbound Chinese tourism, Thai agri-food exports, and EV investment; Japanese corporate strength drives automotive and electronics factory FDI across Thailand’s EEC.',
    keyThreshold: '100 = Jan 2019 baseline · Sustained partner rallies lift Thai export & tourism demand',
    seriesCode: 'Yahoo Finance 510300.SS & ^N225 (2019=100)',
  },
  global_us_treasury_m: {
    whatItMeasures:
      'Month-end US 10-Year and 2-Year Treasury Par Yields published directly by the U.S. Department of the Treasury.',
    calculationMethod:
      'Extracted from official U.S. Treasury daily par yield curve CSVs and aggregated to the final trading day of each calendar month.',
    formula: 'Yield Spread (10Y − 2Y) < 0 = Inverted Curve (US recession warning)',
    businessImplication:
      'US Treasury yields set the global risk-free benchmark. Higher US yields widen US–Thai interest-rate differentials, pressuring the Baht and raising foreign funding costs for Thai corporates; easing US yields relieve EM outflow pressure.',
    keyThreshold: 'Lower YoY = Looser global financial conditions · 2Y > 10Y = Yield-curve inversion',
    seriesCode: 'US Treasury Par Yield Curve (10Y & 2Y)',
  },
  global_fx_pairs_m: {
    whatItMeasures:
      'Monthly cross-border Thai Baht exchange rates against the Chinese Yuan (THB/CNY) and Japanese Yen (THB/100 JPY), rebased to Jan 2019 = 100 with exact Baht rates shown on hover.',
    calculationMethod:
      'Derived from official BIS monthly average USD bilateral rates (WS_XRU): THB/CNY = (THB/USD) ÷ (CNY/USD) and THB/100 JPY = 100 × (THB/USD) ÷ (JPY/USD), then rebased to Jan 2019 = 100.',
    formula: 'THB/CNY = (THB/USD) / (CNY/USD) · THB/100 JPY = 100 × (THB/USD) / (JPY/USD)',
    businessImplication:
      'A stronger Baht vs. JPY makes Japanese auto parts cheaper to import while making Japan a rival destination for Thai tourists; THB vs. CNY directly affects Chinese visitor purchasing power and competitive pricing against Chinese imports.',
    keyThreshold: '100 = Jan 2019 baseline · > 100 = Weaker Baht vs. partner currency (more competitive exports/tourism)',
    seriesCode: 'BIS WS_XRU (M.TH.THB.A / M.CN.CNY.A / M.JP.JPY.A)',
  },
  global_brent_oil_m: {
    whatItMeasures:
      'Monthly ICE Brent Crude Oil price in USD per barrel — the primary crude pricing reference for Asian and Thai refineries.',
    calculationMethod:
      'Month-end ICE Brent front-month futures close (BZ=F) sanitized against exchange placeholder outliers.',
    businessImplication:
      'Thailand is a net crude oil importer. Spikes in Brent crude raise Thai headline inflation, aviation jet fuel, logistics, and manufacturing energy costs while boosting upstream energy/refinery margins; moderate oil prices support airline, F&B, and retail margins.',
    seriesCode: 'Yahoo Finance BZ=F (ICE Brent Crude)',
  },
  global_gold_spot_m: {
    whatItMeasures:
      'Monthly global Gold spot/futures price in USD per troy ounce.',
    calculationMethod:
      'Month-end COMEX Gold front-month close (GC=F) sanitized against outlier ticks.',
    businessImplication:
      'Gold plays a unique role in Thailand: local households hold large physical gold savings, and domestic gold export/trading flows during sharp gold rallies frequently drive short-term Thai Baht appreciation.',
    seriesCode: 'Yahoo Finance GC=F (COMEX Gold)',
  },
  global_bitcoin_m: {
    whatItMeasures:
      'Monthly spot price of Bitcoin (BTC/USD) in US Dollars.',
    calculationMethod:
      'Month-end BTC-USD spot close sanitized against outlier ticks.',
    businessImplication:
      'Acts as a high-beta gauge of global retail risk appetite and dollar liquidity conditions; useful context alongside US equities and Treasury yields when tracking speculative capital flows.',
    seriesCode: 'Yahoo Finance BTC-USD (Spot)',
  },

  // === 1. MACRO OVERVIEW ===
  bot_bsi_m: {
    whatItMeasures:
      'Monthly nationwide survey of ~700–1,000 large and medium Thai enterprises across manufacturing, trade, and services measuring current business conditions.',
    calculationMethod:
      'Diffusion index compiled by the Bank of Thailand across 6 equally weighted sub-components: business performance, total order books, investment, employment, production costs (inverted), and production/volume.',
    formula: 'BSI = 50 + 0.5 × (% Reporting Improvement − % Reporting Deterioration)',
    businessImplication:
      'The clearest monthly pulse of corporate confidence in Thailand. Readings sustainably above 50 point to improving revenues, margins, and hiring; persistent readings below 50 warn of sluggish domestic demand or cost pressure.',
    keyThreshold: '50 = Neutral · > 50 Business Conditions Improving · < 50 Deteriorating',
    seriesCode: 'BOT EIBSIM00057',
  },
  bot_bsi_orders_m: {
    whatItMeasures:
      'Corporate sentiment specifically regarding incoming domestic and export customer order books across Thai firms.',
    calculationMethod:
      'Monthly BOT diffusion sub-index constructed from the net balance of surveyed businesses reporting stronger vs. weaker customer orders compared to the prior month.',
    formula: 'Order Book BSI = 50 + 0.5 × (% Higher Orders − % Lower Orders)',
    businessImplication:
      'Acts as a leading demand signal for corporate revenue 1–3 months ahead. Order books crossing above 50 typically precede higher factory utilization, restocking, and stronger earnings.',
    keyThreshold: '50 = Neutral · > 50 Rising Order Pipeline · < 50 Shrinking Orders',
    seriesCode: 'BOT EIBSIM00059',
  },
  bot_lei_m: {
    whatItMeasures:
      'Composite macroeconomic indicator designed to signal turning points in Thailand’s business cycle 3–6 months ahead.',
    calculationMethod:
      'Weighted composite index constructed by the Bank of Thailand combining forward-looking components such as authorized capital of newly registered firms, construction permits, export volume/orders, real money supply, SET index, and business sentiment.',
    businessImplication:
      'Sustained YoY expansion in LEI signals an improving operating environment for Thai businesses across sectors; consecutive declines warn of an upcoming broad slowdown.',
    seriesCode: 'BOT EILEIM00007',
  },
  bot_spi_total_m: {
    whatItMeasures:
      'Broad monthly output across Thailand’s entire services economy—including trade, tourism, transport, finance, real estate, and ICT.',
    calculationMethod:
      'Laspeyres-type weighted service production volume index compiled by the Bank of Thailand using VAT revenue, traffic, hotel, and sector activity indicators, rebased to 2022 = 100.',
    businessImplication:
      'Because services account for over half of Thai GDP and corporate employment, SPI tracks the real-time health of domestic and tourism-linked service enterprises.',
    specialNote: BOT_SPI_NOTE,
    seriesCode: 'BOT EISPIM00524',
  },
  macro_cpi_m: {
    whatItMeasures:
      'Overall retail price level of a representative basket of consumer goods and services purchased by Thai households.',
    calculationMethod:
      'Weighted consumer price index compiled by Thailand’s Ministry of Commerce (TPSO) and harmonized in BIS long-series CPI statistics. YoY % change represents headline consumer inflation.',
    formula: 'Headline Inflation (YoY %) = ((CPI_t − CPI_{t−12}) / CPI_{t−12}) × 100',
    businessImplication:
      'Moderate inflation (1%–3%, BOT’s target band) supports healthy corporate pricing power. Very low/negative inflation signals weak domestic demand, while spikes squeeze household real budgets and trigger tighter monetary policy.',
    keyThreshold: 'BOT Official Inflation Target Band: 1.0% – 3.0% YoY',
    seriesCode: 'BIS WS_LONG_CPI (M.TH.628)',
  },
  macro_thb_usd_m: {
    whatItMeasures:
      'Monthly average spot exchange rate quoted as Thai Baht per 1 US Dollar.',
    calculationMethod:
      'Monthly arithmetic average of daily interbank USD/THB spot exchange rates compiled by the Bank of Thailand and reported via BIS.',
    businessImplication:
      'A higher number means a weaker Baht—which boosts Baht revenues for Thai exporters and makes Thailand cheaper for foreign tourists, but raises USD-denominated energy, machinery, and raw-material import costs.',
    seriesCode: 'BIS WS_XRU (M.TH.THB.A)',
  },
  macro_reer_m: {
    whatItMeasures:
      'Trade-weighted value of the Thai Baht against a broad basket of trading-partner currencies, adjusted for relative inflation differences.',
    calculationMethod:
      'Geometric trade-weighted average of bilateral THB exchange rates deflated by relative consumer price indices (2020 = 100), calculated by BIS.',
    formula: 'REER = NEER × (CPI_Thailand / CPI_TradingPartners)',
    businessImplication:
      'Measures true export price competitiveness. A rising REER (stronger real Baht) makes Thai exports and tourism relatively more expensive vs. regional rivals like Vietnam, Malaysia, and Japan.',
    seriesCode: 'BIS WS_EER (M.R.B.TH)',
  },
  bot_set_index_m: {
    whatItMeasures:
      'Market-capitalization-weighted composite index of all common stocks listed on the main board of the Stock Exchange of Thailand (SET).',
    calculationMethod:
      'Computed as current total market capitalization of all SET common stocks divided by adjusted base-date market capitalization (April 30, 1975 = 100), published monthly via the Bank of Thailand.',
    formula: 'SET Index = (Current Market Cap / Base Market Cap) × 100',
    businessImplication:
      'Serves as a forward-looking barometer of Thai corporate earnings expectations, foreign institutional capital flows, and domestic investor confidence.',
    seriesCode: 'BOT EILEIM00013 (SET Index)',
  },
  macro_set_index_m: {
    whatItMeasures:
      'Market-capitalization-weighted composite index of all common stocks listed on the main board of the Stock Exchange of Thailand (SET).',
    calculationMethod:
      'Computed as current total market capitalization of all SET common stocks divided by adjusted base-date market capitalization (April 30, 1975 = 100). Plotted at monthly close.',
    formula: 'SET Index = (Current Market Cap / Base Market Cap) × 100',
    businessImplication:
      'Serves as a forward-looking barometer of corporate earnings expectations, foreign institutional capital flows, and domestic investor confidence.',
    seriesCode: 'Yahoo Finance ^SET.BK',
  },
  macro_imf_gdp_outlook_a: {
    whatItMeasures:
      'Annual percentage growth rate of Thailand’s inflation-adjusted Gross Domestic Product (real economic output), combining historical actuals with IMF staff projections.',
    calculationMethod:
      'Annual real chain-volume GDP growth reported by NESDC (historical) and projected by IMF World Economic Outlook macroeconomists through 2030.',
    formula: 'Real GDP Growth (%) = ((Real GDP_t / Real GDP_{t−1}) − 1) × 100',
    businessImplication:
      'Sets the baseline growth ceiling for corporate revenue across Thailand. Growth above 3% typically supports broad earnings expansion; sub-2% growth intensifies competition for market share.',
    specialNote:
      'Years beyond the latest finalized NESDC national accounts release reflect IMF World Economic Outlook staff projections (updated April and October) rather than realized actuals.',
    seriesCode: 'IMF WEO THA.NGDP_RPCH',
  },

  // === 2. TOURISM & HOSPITALITY ===
  bot_tourist_arrivals_m: {
    whatItMeasures:
      'Monthly count (in thousands) of international foreign visitors arriving in Thailand across air, land, and sea checkpoints.',
    calculationMethod:
      'Direct immigration checkpoint headcount compiled by Thailand’s Ministry of Tourism & Sports (MOTS) and published monthly via the Bank of Thailand.',
    businessImplication:
      'Primary volume driver for airlines, airports, hotels, tour operators, duty-free retail, and tourist-district restaurants. Pre-COVID monthly peaks averaged ~3.2M–3.8M visitors.',
    specialNote: COVID_TOURISM_NOTE,
    seriesCode: 'BOT EITOURISTM00267',
  },
  bot_hotel_occupancy_m: {
    whatItMeasures:
      'Percentage of available hotel and accommodation rooms occupied nationwide each month.',
    calculationMethod:
      'Nationwide room-nights sold divided by total available room-nights across registered Thai hospitality establishments, compiled by MOTS/BOT.',
    formula: 'Occupancy Rate (%) = (Occupied Room-Nights / Available Room-Nights) × 100',
    businessImplication:
      'Because hotels carry high fixed operating costs, occupancy above ~70% unlocks strong pricing power (ADR/RevPAR) and operating leverage; drops below 60% compress hospitality margins.',
    keyThreshold: '> 70% Strong Pricing Power · 60%–70% Healthy · < 60% Margin Pressure',
    specialNote: COVID_TOURISM_NOTE,
    seriesCode: 'BOT EITOURISTM00268',
  },
  bot_travel_receipts_q: {
    whatItMeasures:
      'Quarterly gross revenue (in THB Billions) spent by foreign travelers inside Thailand on lodging, dining, shopping, entertainment, and local transport.',
    calculationMethod:
      'Balance of Payments (BPM6) Travel Services Credit compiled quarterly by the Bank of Thailand from foreign visitor expenditure surveys, card-settlement flows, and arrival volumes.',
    businessImplication:
      'More revealing than raw headcounts because it captures spending per tourist and length of stay—directly translating into revenue for hospitality, retail, and F&B operators.',
    specialNote: COVID_TOURISM_NOTE,
    seriesCode: 'BOT XTBOP0SER0Q15614',
  },
  bot_transport_receipts_q: {
    whatItMeasures:
      'Quarterly international transport services revenue (in THB Billions) earned by Thai carriers from foreign passengers and cross-border freight.',
    calculationMethod:
      'Balance of Payments (BPM6) Transport Services Credit compiled quarterly by the Bank of Thailand covering air passenger fares, airport fees, and maritime/air freight.',
    businessImplication:
      'Tracks aviation recovery, international flight capacity, and logistics revenue for Thai airlines, airports, and cargo operators.',
    specialNote: COVID_TOURISM_NOTE,
    seriesCode: 'BOT XTBOP0SER0Q15610',
  },
  bot_passenger_transport_m: {
    whatItMeasures:
      'Seasonally adjusted monthly domestic and tourist passenger transportation sales activity (air, rail, bus, transit).',
    calculationMethod:
      'Sub-component of BOT’s Private Consumption Index (2010 = 100), seasonally adjusted (X-13ARIMA-SEATS) to remove holiday and seasonal travel spikes.',
    businessImplication:
      'Reflects real-time mobility of both Thai residents and visitors—a strong leading pulse for commuter retail, mall footfall, and travel operators.',
    seriesCode: 'BOT EIPCIM00078',
  },
  tourism_equity_basket_m: {
    whatItMeasures:
      'Forward-looking stock market performance of Thailand’s flagship listed airport and hotel operators (AOT, MINT, ERW).',
    calculationMethod:
      'Each constituent’s monthly adjusted close price is normalized to 100 in Jan 2019, then averaged equally across all available constituents each month.',
    formula: 'Basket_t = (1 / N) × Σ (Price_{i,t} / Price_{i,2019-01}) × 100',
    businessImplication:
      'Captures institutional investor expectations for future inbound tourist arrivals, room rates, and airline passenger growth 6–12 months ahead.',
    specialNote: EQUITY_BASKET_NOTE,
    seriesCode: 'Yahoo Basket: AOT.BK, MINT.BK, ERW.BK',
  },

  // === 3. RETAIL & CONSUMPTION ===
  bot_pci_m: {
    whatItMeasures:
      'Bank of Thailand’s flagship monthly gauge of real household spending across non-durables, semi-durables, durables, and services.',
    calculationMethod:
      'Composite real volume index (2010 = 100) built from VAT receipts, retail sales, fuel/electricity usage, vehicle registrations, and hotel/restaurant sales, seasonally adjusted by BOT.',
    businessImplication:
      'The single best monthly indicator of top-line revenue demand for domestic Thai consumer businesses, supermarkets, malls, and service providers.',
    seriesCode: 'BOT EIPCIM00063',
  },
  bot_retail_sales_m: {
    whatItMeasures:
      'Monthly sales volume across Thailand’s retail trade sector, including department stores, modern trade, convenience stores, and specialty merchants.',
    calculationMethod:
      'Weighted monthly retail turnover index deflated for consumer price changes, compiled by the Bank of Thailand.',
    businessImplication:
      'Directly reflects same-store sales momentum for Thai retailers. Divergence between rising PCI and flat retail sales often points to spending shifting away from physical goods toward services.',
    seriesCode: 'BOT EITRADERETM00443',
  },
  bot_spi_retail_m: {
    whatItMeasures:
      'Monthly real business output across wholesale, retail trade, and motor vehicle/motorcycle sales and repair.',
    calculationMethod:
      'Service Production Index sub-sector (2022 = 100) compiled by BOT from deflated trade revenue and wholesale/retail transaction volumes.',
    businessImplication:
      'Broader than consumer retail alone—captures B2B wholesale distribution and auto dealership turnover, offering an early signal on inventory restocking.',
    specialNote: BOT_SPI_NOTE,
    seriesCode: 'BOT EISPIM00515',
  },
  retail_equity_basket_m: {
    whatItMeasures:
      'Market-implied business outlook for Thailand’s dominant modern retail and shopping-mall operators (CPALL 7-Eleven/Lotus’s, CRC Central Retail, CPN Central Pattana).',
    calculationMethod:
      'Equal-weighted index of monthly adjusted closing prices normalized to Base = 100 in Jan 2019.',
    formula: 'Basket_t = (1 / 3) × Σ (Price_{i,t} / Price_{i,2019-01}) × 100',
    businessImplication:
      'Reflects market expectations for same-store sales growth (SSSG), mall occupancy/rental yields, and Thai consumer purchasing power.',
    specialNote: EQUITY_BASKET_NOTE,
    seriesCode: 'Yahoo Basket: CPALL.BK, CRC.BK, CPN.BK',
  },

  // === 4. FOOD & BEVERAGE ===
  bot_restaurant_sales_m: {
    whatItMeasures:
      'Seasonally adjusted monthly real sales receipts of hotels and restaurants across Thailand.',
    calculationMethod:
      'Deflated VAT and revenue-based service spending index (2010 = 100) compiled and seasonally adjusted by the Bank of Thailand.',
    businessImplication:
      'Directly tracks dining-out demand and hospitality foodservice receipts—the closest official monthly benchmark for Thai restaurant chains, cafes, and catering businesses.',
    specialNote: COVID_TOURISM_NOTE,
    seriesCode: 'BOT EIPCIM00079',
  },
  bot_spi_food_service_m: {
    whatItMeasures:
      'Monthly real production output of Thailand’s accommodation and food service businesses (restaurants, bars, cafes, hotels).',
    calculationMethod:
      'BOT Service Production Index sub-sector (2022 = 100) measuring inflation-adjusted business activity in ISIC Section I (Accommodation & Food Service).',
    businessImplication:
      'Confirms volume expansion in dine-in, delivery, and hospitality foodservice independent of menu-price inflation.',
    specialNote: BOT_SPI_NOTE,
    seriesCode: 'BOT EISPIM00517',
  },
  bot_food_retail_m: {
    whatItMeasures:
      'Monthly sales volume index for specialized food retail stores across Thailand (fresh markets, bakeries, specialty grocers).',
    calculationMethod:
      'Sub-index of BOT’s monthly Non-Durable Retail Sales Index tracking ISIC retail sale of food in specialized stores.',
    businessImplication:
      'Reflects everyday household food-at-home spending resilience; tends to hold up better than discretionary dining during household debt squeezes.',
    seriesCode: 'BOT EITRADERETM00445',
  },
  bot_beverage_retail_m: {
    whatItMeasures:
      'Monthly retail sales volume index for specialized beverage stores across Thailand.',
    calculationMethod:
      'Sub-index of BOT’s monthly Non-Durable Retail Sales Index tracking ISIC retail sale of beverages in specialized stores.',
    businessImplication:
      'Tracks demand momentum for RTD drinks, soft drinks, energy drinks, and alcoholic beverages across domestic and tourist channels.',
    seriesCode: 'BOT EITRADERETM00446',
  },
  oie_mpi_food_m: {
    whatItMeasures:
      'Monthly physical factory production of Thailand’s food processing and manufacturing plants (meat, seafood, sugar, canned foods, dairy, processed staples).',
    calculationMethod:
      'Value-added weighted chain-linked production volume index (2021 = 100) compiled by Thailand’s Office of Industrial Economics (TSIC Division 10).',
    businessImplication:
      'Tracks both domestic packaged-food supply and Thailand’s status as a major global "Kitchen of the World" agro-food exporter.',
    specialNote: OIE_NOTE,
    seriesCode: 'OIE Prodidx1 (TSIC 10)',
  },
  oie_mpi_beverages_m: {
    whatItMeasures:
      'Monthly physical output of Thai beverage bottling and manufacturing factories (beer, spirits, soft drinks, functional & energy drinks).',
    calculationMethod:
      'Value-added weighted chain-linked production volume index (2021 = 100) compiled by Thailand’s Office of Industrial Economics (TSIC Division 11).',
    businessImplication:
      'Leading volume signal for beverage manufacturers and packaging suppliers; closely tied to hot-season demand, tourism nightlife, and excise tax shifts.',
    specialNote: OIE_NOTE,
    seriesCode: 'OIE Prodidx1 (TSIC 11)',
  },
  fb_restaurant_basket_m: {
    whatItMeasures:
      'Stock-market prospect index of Thailand’s flagship listed restaurant and QSR operators (M MK Restaurant, AU After You, CENTEL Food/QSR).',
    calculationMethod:
      'Equal-weighted monthly adjusted close index normalized to 100 in Jan 2019.',
    formula: 'Basket_t = (1 / 3) × Σ (Price_{i,t} / Price_{i,2019-01}) × 100',
    businessImplication:
      'Reflects investor outlook on dine-in footfall, same-store sales, food-cost inflation, and competition from delivery/value chains.',
    specialNote: EQUITY_BASKET_NOTE,
    seriesCode: 'Yahoo Basket: M.BK, AU.BK, CENTEL.BK',
  },
  fb_producers_basket_m: {
    whatItMeasures:
      'Stock-market prospect index of Thailand’s major listed food & beverage manufacturers (CPF Charoen Pokphand Foods, OSP Osotspa, CBG Carabao Group).',
    calculationMethod:
      'Equal-weighted monthly adjusted close index normalized to 100 in Jan 2019.',
    formula: 'Basket_t = (1 / 3) × Σ (Price_{i,t} / Price_{i,2019-01}) × 100',
    businessImplication:
      'Captures profit-margin outlook driven by livestock/feed input costs, beverage market share, and regional ASEAN export demand.',
    specialNote: EQUITY_BASKET_NOTE,
    seriesCode: 'Yahoo Basket: CPF.BK, OSP.BK, CBG.BK',
  },

  // === 5. MANUFACTURING & EXPORTS ===
  oie_mpi_sa_m: {
    whatItMeasures:
      'Thailand’s headline monthly industrial output index covering all major manufacturing sectors (electronics, autos, food, chemicals, textiles, rubber, refined petroleum).',
    calculationMethod:
      'Chain-linked Laspeyres volume index weighted by manufacturing value added (2021 = 100) and seasonally adjusted by Thailand’s Office of Industrial Economics (OIE).',
    businessImplication:
      'Core indicator of Thailand’s industrial business cycle (~25% of GDP). Rising MPI signals expanding factory order fulfillment, industrial power demand, and logistics volumes.',
    specialNote: OIE_NOTE,
    seriesCode: 'OIE Prodidx1 (Integrated SA)',
  },
  oie_capu_m: {
    whatItMeasures:
      'Percentage of Thailand’s total installed industrial manufacturing capacity actively utilized each month.',
    calculationMethod:
      'Weighted average ratio of actual physical production output to maximum sustainable plant capacity across surveyed Thai factories (OIE).',
    formula: 'CapU (%) = (Actual Factory Output / Maximum Plant Capacity) × 100',
    businessImplication:
      'Crucial for corporate profitability and capex: CapU below 60% indicates idle machinery and reluctant new factory investment, whereas readings above 65%–70% trigger expansion capex and stronger margins.',
    keyThreshold: '> 65% Tight Capacity (Capex Trigger) · 60%–65% Normal · < 60% Idle Slack',
    specialNote: OIE_NOTE,
    seriesCode: 'OIE Capidx (Integrated)',
  },
  oie_shipments_m: {
    whatItMeasures:
      'Monthly physical volume of manufactured goods actually shipped out of Thai factories to domestic and export buyers.',
    calculationMethod:
      'Value-added weighted chain-linked shipment volume index (2021 = 100) compiled monthly by OIE.',
    businessImplication:
      'Tracks realized industrial sales volume. Comparing Shipments against Inventory reveals whether factories are selling through stock or accumulating unsold goods.',
    specialNote: OIE_NOTE,
    seriesCode: 'OIE Shipidx (Integrated)',
  },
  oie_inventory_m: {
    whatItMeasures:
      'Monthly stock level of finished manufactured goods sitting unsold in Thai factory warehouses.',
    calculationMethod:
      'Chain-linked finished goods inventory index (2021 = 100) compiled monthly by OIE.',
    businessImplication:
      'Elevated or rising inventory alongside soft shipments warns of an impending production cutback and discounting pressure; lean inventory sets up a restocking rebound.',
    specialNote: OIE_NOTE,
    seriesCode: 'OIE Invidx (Integrated)',
  },
  oie_mpi_electronics_m: {
    whatItMeasures:
      'Monthly output of Thailand’s computer, hard-disk drive, semiconductor packaging, PCB, and optical electronics factories.',
    calculationMethod:
      'Chain-linked OIE Manufacturing Production Index for TSIC Division 26 (2021 = 100).',
    businessImplication:
      'Tracks Thailand’s fastest-growing high-tech export pillar—heavily leveraged to global AI data-center spending, cloud storage, and electronics supply-chain relocation.',
    specialNote: OIE_NOTE,
    seriesCode: 'OIE Prodidx1 (TSIC 26)',
  },
  oie_mpi_auto_m: {
    whatItMeasures:
      'Monthly factory production of passenger cars, pickup trucks, commercial vehicles, and automotive parts in Thailand.',
    calculationMethod:
      'Chain-linked OIE Manufacturing Production Index for TSIC Division 29 (2021 = 100).',
    businessImplication:
      'Automotive is Thailand’s flagship industrial employer ("Detroit of Asia"). Weak output reflects tight domestic auto-loan approvals and competitive transition from ICE pickups to EVs.',
    specialNote: OIE_NOTE,
    seriesCode: 'OIE Prodidx1 (TSIC 29)',
  },
  oie_capu_auto_m: {
    whatItMeasures:
      'Operating utilization rate (%) of Thailand’s automotive assembly plants and Tier-1/Tier-2 auto parts suppliers.',
    calculationMethod:
      'OIE Capacity Utilization Rate for TSIC Division 29 (actual vehicle/parts output ÷ installed plant capacity).',
    businessImplication:
      'Sub-50% utilization signals severe overcapacity across legacy ICE plants and high fixed-cost stress for local auto-parts SMEs.',
    keyThreshold: '< 50% Severe Auto Plant Overcapacity · > 70% Healthy Assembly Utilization',
    specialNote: OIE_NOTE,
    seriesCode: 'OIE Capidx (TSIC 29)',
  },
  bot_exports_m: {
    whatItMeasures:
      'Monthly value (USD Millions, Free on Board) of all physical merchandise exported from Thailand.',
    calculationMethod:
      'Balance of Payments (BOP) basis goods exports compiled by the Bank of Thailand from Thai Customs declarations adjusted for BOP coverage and valuation.',
    businessImplication:
      'Exports exceed 55% of Thai GDP—sustained USD export growth drives industrial earnings, industrial estate demand, and port/logistics throughput.',
    seriesCode: 'BOT XTBOP0OVL0M15593',
  },
  bot_imports_m: {
    whatItMeasures:
      'Monthly value (USD Millions, FOB) of merchandise imported into Thailand (fuel, raw materials, capital machinery, electronics components, consumer goods).',
    calculationMethod:
      'Balance of Payments (BOP) basis goods imports compiled monthly by the Bank of Thailand from Thai Customs data.',
    businessImplication:
      'Rising capital-goods and raw-material imports often signal upcoming export manufacturing runs, though surging cheap consumer-goods imports can squeeze local Thai SMEs.',
    seriesCode: 'BOT XTBOP0OVL0M15594',
  },
  bot_trade_balance_m: {
    whatItMeasures:
      'Monthly net merchandise trade surplus or deficit (Exports minus Imports, in USD Millions).',
    calculationMethod:
      'Calculated directly as BOP Merchandise Exports (FOB) minus BOP Merchandise Imports (FOB).',
    formula: 'Trade Balance = Exports (FOB) − Imports (FOB)',
    businessImplication:
      'Persistent surpluses support Baht stability and domestic liquidity; widening deficits (especially from energy or consumer imports) put downward pressure on the Baht and current account.',
    keyThreshold: '> 0 Trade Surplus · < 0 Trade Deficit',
    seriesCode: 'BOT XTBOP0OVL0M15595',
  },
  bot_pii_m: {
    whatItMeasures:
      'Bank of Thailand’s monthly gauge of real business capital expenditure across machinery, equipment, commercial vehicles, and private construction.',
    calculationMethod:
      'Seasonally adjusted composite volume index compiled by BOT from capital goods imports, domestic machinery sales, commercial vehicle registrations, and construction material/permit indicators.',
    businessImplication:
      'Shows whether Thai and foreign companies (FDI/BOI projects) are actively putting money to work expanding capacity—a key leading driver of medium-term economic growth.',
    seriesCode: 'BOT EIPIIM00061',
  },
  bot_machinery_inv_m: {
    whatItMeasures:
      'Seasonally adjusted monthly corporate investment specifically in industrial machinery, factory automation, and equipment.',
    calculationMethod:
      'Sub-component of BOT’s Private Investment Index tracking real imports and domestic sales of capital machinery and equipment.',
    businessImplication:
      'Strong machinery investment indicates factories are upgrading lines, onboarding FDI electronics/EV plants, and preparing for higher future production.',
    seriesCode: 'BOT EIPIIM00063',
  },
  mfg_equity_basket_m: {
    whatItMeasures:
      'Stock-market performance of Thailand’s flagship listed industrial and export manufacturers (DELTA Electronics, SCC Siam Cement, HANA Microelectronics).',
    calculationMethod:
      'Equal-weighted monthly adjusted close index normalized to 100 in Jan 2019.',
    formula: 'Basket_t = (1 / 3) × Σ (Price_{i,t} / Price_{i,2019-01}) × 100',
    businessImplication:
      'Captures forward corporate earnings sentiment across electronics exporters and heavy industrial conglomerates.',
    specialNote:
      'Equal-weighted index normalized to 100 in Jan 2019. Note that Delta Electronics Thailand (DELTA.BK) experienced a multi-fold post-2020 rally driven by EV/AI power electronics, which heavily lifts the unweighted composite level.',
    seriesCode: 'Yahoo Basket: DELTA.BK, SCC.BK, HANA.BK',
  },

  // === 6. REAL ESTATE & CONSTRUCTION ===
  bot_construction_inv_m: {
    whatItMeasures:
      'Seasonally adjusted monthly real private-sector construction investment across residential, commercial, and industrial projects.',
    calculationMethod:
      'Sub-component of BOT’s Private Investment Index built from permitted construction areas and domestic sales of cement, steel, and construction materials.',
    businessImplication:
      'Direct monthly gauge of developer project launches and contractor workloads across Thailand’s property and civil-engineering ecosystem.',
    seriesCode: 'BOT EIPIIM00064',
  },
  bot_spi_realestate_m: {
    whatItMeasures:
      'Monthly real business activity across property development, brokerage, leasing, and real estate management.',
    calculationMethod:
      'BOT Service Production Index sub-sector (2022 = 100) covering ISIC Real Estate Activities.',
    businessImplication:
      'Tracks transaction and leasing health for residential developers, industrial estates, and commercial office/retail landlords.',
    specialNote: BOT_SPI_NOTE,
    seriesCode: 'BOT EISPIM00520',
  },
  bot_spi_construction_m: {
    whatItMeasures:
      'Monthly real business output of Thailand’s building and infrastructure construction contractors.',
    calculationMethod:
      'BOT Service Production Index sub-sector (2022 = 100) covering ISIC Construction.',
    businessImplication:
      'Reflects execution pace of both private property builds and government public-infrastructure budget disbursements.',
    specialNote: BOT_SPI_NOTE,
    seriesCode: 'BOT EISPIM00514',
  },
  oie_mpi_construction_mat_m: {
    whatItMeasures:
      'Monthly factory production of cement, ready-mix concrete, ceramic tiles, sanitary ware, and architectural glass in Thailand.',
    calculationMethod:
      'Chain-linked OIE Manufacturing Production Index for TSIC Division 23 (Non-Metallic Mineral Products, 2021 = 100).',
    businessImplication:
      'Hard physical proxy for actual on-site building activity—harder to distort than financial bookings and closely tracks contractor demand.',
    specialNote: OIE_NOTE,
    seriesCode: 'OIE Prodidx1 (TSIC 23)',
  },
  re_real_hpi_q: {
    whatItMeasures:
      'Inflation-adjusted residential housing price index for Bangkok & Thailand.',
    calculationMethod:
      'Nominal residential property price index compiled by the Bank of Thailand and deflated by Headline CPI by the Bank for International Settlements (2010 = 100).',
    formula: 'Real HPI = (Nominal HPI / CPI) × 100',
    businessImplication:
      'Measures true real wealth appreciation in Thai housing. Flat or falling real prices signal excess condo/housing inventory, tight mortgage underwriting, or weak buyer affordability.',
    seriesCode: 'BIS WS_SPP (Q.TH.R.628)',
  },
  re_nominal_hpi_q: {
    whatItMeasures:
      'Headline (non-inflation-adjusted) residential property price level in Thailand.',
    calculationMethod:
      'Hedonic/mix-adjusted residential housing price index compiled quarterly by BOT from commercial bank mortgage appraisal records and harmonized by BIS (2010 = 100).',
    businessImplication:
      'Directly affects developer selling prices, gross margins, and collateral values backing commercial bank housing loans.',
    seriesCode: 'BIS WS_SPP (Q.TH.N.628)',
  },
  re_equity_basket_m: {
    whatItMeasures:
      'Stock-market outlook for Thailand’s major listed residential developers and infrastructure contractors (LH Land & Houses, AP Thailand, CK CH. Karnchang).',
    calculationMethod:
      'Equal-weighted monthly adjusted close index normalized to 100 in Jan 2019.',
    formula: 'Basket_t = (1 / 3) × Σ (Price_{i,t} / Price_{i,2019-01}) × 100',
    businessImplication:
      'Reflects investor expectations for presales, mortgage rejection rates, interest-rate relief, and public infrastructure contract awards.',
    specialNote: EQUITY_BASKET_NOTE,
    seriesCode: 'Yahoo Basket: LH.BK, AP.BK, CK.BK',
  },

  // === 7. FINANCE & BANKING ===
  fin_policy_rate_m: {
    whatItMeasures:
      'The Bank of Thailand Monetary Policy Committee’s benchmark 1-day bilateral repurchase interest rate.',
    calculationMethod:
      'Official policy interest rate set at BOT Monetary Policy Committee meetings (typically 6 times per year), reported monthly via BIS.',
    businessImplication:
      'Anchors corporate borrowing costs (MLR/MOR), mortgage rates (MRR), and bank net interest margins (NIM). Rate cuts ease corporate debt servicing and stimulate credit demand, while potentially compressing bank NIMs.',
    seriesCode: 'BIS WS_CBPOL (M.TH)',
  },
  bot_npl_ratio_q: {
    whatItMeasures:
      'Share of Thai commercial banks’ total gross loans classified as Non-Performing Loans (Stage 3, generally overdue > 90 days).',
    calculationMethod:
      'Total commercial bank gross NPLs divided by total gross loans outstanding, reported quarterly under BOT Financial Soundness Indicators.',
    formula: 'NPL Ratio (%) = (Gross Non-Performing Loans / Total Gross Loans) × 100',
    businessImplication:
      'Key credit-quality stress gauge. Rising NPLs force banks to raise loan-loss provisions, tighten SME/consumer lending standards, and weigh on banking profitability.',
    keyThreshold: '< 3.0% Contained · 3.0%–4.0% Watchlist · > 4.0% Elevated Credit Stress',
    seriesCode: 'BOT ECFSDICBCOREQ000036',
  },
  bot_spi_finance_m: {
    whatItMeasures:
      'Monthly real business output across Thai commercial banking, capital markets, and insurance activities.',
    calculationMethod:
      'BOT Service Production Index sub-sector (2022 = 100) covering ISIC Financial and Insurance Activities.',
    businessImplication:
      'Tracks fee income, transaction volumes, lending throughput, and insurance underwriting momentum across the financial sector.',
    specialNote: BOT_SPI_NOTE,
    seriesCode: 'BOT EISPIM00519',
  },
  fin_corp_credit_q: {
    whatItMeasures:
      'Total credit outstanding (in THB Billions) borrowed by Thai non-financial corporations from banks, bond markets, and non-bank lenders.',
    calculationMethod:
      'Break-adjusted quarterly market-value stock of total loans and debt securities owed by non-financial corporations, harmonized by BIS from BOT data.',
    businessImplication:
      'Expanding corporate credit indicates healthy business investment and working-capital access; flat or shrinking credit signals corporate deleveraging or cautious bank lending.',
    seriesCode: 'BIS WS_TC (Q.TH.N.A.M.XDC.A)',
  },
  fin_dsr_q: {
    whatItMeasures:
      'Percentage of private non-financial sector income consumed by scheduled debt principal repayments and interest payments.',
    calculationMethod:
      'Estimated quarterly by BIS using total private credit stock, average effective lending rates, remaining maturity assumptions, and aggregate disposable/operating income.',
    formula: 'DSR (%) = (Interest Payments + Scheduled Principal Repayments) / Income × 100',
    businessImplication:
      'A high DSR crowds out corporate capex and household consumption and serves as an early warning indicator of banking credit stress.',
    seriesCode: 'BIS WS_DSR (Q.TH.P)',
  },
  fin_bank_basket_m: {
    whatItMeasures:
      'Stock-market performance of Thailand’s top commercial banks (KBANK Kasikornbank, SCB X, BBL Bangkok Bank).',
    calculationMethod:
      'Equal-weighted monthly adjusted close index normalized to 100 in Jan 2019.',
    formula: 'Basket_t = (1 / 3) × Σ (Price_{i,t} / Price_{i,2019-01}) × 100',
    businessImplication:
      'Reflects forward market pricing of Thai loan growth, net interest margins, credit-cost provisions, and dividend yields.',
    specialNote: EQUITY_BASKET_NOTE,
    seriesCode: 'Yahoo Basket: KBANK.BK, SCB.BK, BBL.BK',
  },

  // === 8. HOUSEHOLD & PERSONAL DEBT ===
  bot_hh_debt_gdp_q: {
    whatItMeasures:
      'Total debt owed by Thai households across banks, cooperatives, SFIs, and non-banks expressed as a percentage of Thailand’s nominal GDP.',
    calculationMethod:
      'Total outstanding household loans divided by 4-quarter rolling nominal GDP, published quarterly by the Bank of Thailand.',
    formula: 'Household Debt / GDP (%) = (Total Household Loans / Nominal GDP) × 100',
    businessImplication:
      'Thailand’s #1 structural consumption headwind. Ratios above 80% constrain discretionary retail, dining, and auto demand and prompt stricter BOT responsible-lending rules.',
    keyThreshold: 'BOT Sustainable Long-Term Target: ≤ 80% of GDP',
    seriesCode: 'BOT ECFSHH00ADDTQ000053',
  },
  bot_hh_debt_income_q: {
    whatItMeasures:
      'Total household debt expressed as a percentage of aggregate Thai household disposable income.',
    calculationMethod:
      'Total household debt stock divided by annual household disposable income (after taxes and transfers), published quarterly by BOT.',
    formula: 'Debt-to-Income (%) = (Total Household Debt / Household Disposable Income) × 100',
    businessImplication:
      'Measures direct personal cash-flow strain more accurately than Debt-to-GDP. Readings near 150% show why Thai consumers remain highly price-sensitive and vulnerable to income shocks.',
    seriesCode: 'BOT ECFSHH00ADDTQ000054',
  },
  bot_credit_card_delinq_rate_m: {
    whatItMeasures:
      'Share (%) of total commercial bank credit card balances that are seriously delinquent (overdue more than 3 months / 90 days).',
    calculationMethod:
      'Derived directly by dividing BOT Commercial Bank Credit Cards Overdue > 3 Months (FICBSUPM00091) by Total Commercial Bank Credit Cards Outstanding (FICBSUPM00090).',
    formula: 'Delinquency Rate (%) = (Overdue > 3M Balance / Total Credit Card Balance) × 100',
    businessImplication:
      'High-frequency monthly thermometer of urban middle-class repayment stress. Rising delinquency rates precede tighter credit limits and softer discretionary spending.',
    specialNote:
      'BOT began publishing the modernized >3-month credit card overdue series under its updated supervisory taxonomy in Jan 2026.',
    seriesCode: 'Derived: BOT FICBSUPM00091 / FICBSUPM00090',
  },
  bot_credit_card_overdue_m: {
    whatItMeasures:
      'Total Baht value (THB Billions) of commercial bank credit card balances overdue by more than 3 months (90+ days).',
    calculationMethod:
      'Aggregate overdue balance reported monthly by all commercial banks to Bank of Thailand supervision.',
    businessImplication:
      'Direct monthly indicator of consumer cash-flow stress and potential write-offs for card issuers and retail banks.',
    specialNote:
      'Published under BOT’s updated supervisory reporting series starting Jan 2026.',
    seriesCode: 'BOT FICBSUPM00091',
  },
  bot_credit_card_out_m: {
    whatItMeasures:
      'Total outstanding balances (THB Billions) on commercial bank credit cards across Thailand.',
    calculationMethod:
      'Monthly sum of revolving and billed credit card receivables reported by Thai commercial banks to BOT.',
    businessImplication:
      'Reflects both urban consumer spending volume and reliance on revolving credit. Healthy growth with low delinquency signals active consumption; flat/shrinking balances signal tighter underwriting.',
    specialNote: BOT_LOAN_2024_NOTE,
    seriesCode: 'BOT FICBSUPM00090',
  },
  bot_personal_loans_m: {
    whatItMeasures:
      'Total commercial bank loans extended to individuals for personal consumption (housing, vehicles, credit cards, and personal credit combined).',
    calculationMethod:
      'Monthly aggregate balance (THB Billions) of all personal consumption loan categories reported by Thai commercial banks to BOT.',
    businessImplication:
      'Broadest monthly tracker of bank credit flowing into Thai household spending and asset purchases.',
    specialNote: BOT_LOAN_2024_NOTE,
    seriesCode: 'BOT FICBARSM03620',
  },
  bot_supervised_personal_m: {
    whatItMeasures:
      'Outstanding unsecured personal loans under Bank of Thailand supervision (excluding auto/motorcycle hire-purchase and leasing).',
    calculationMethod:
      'Monthly aggregate receivables (THB Billions) of commercial bank personal loans under BOT supervision.',
    businessImplication:
      'Tracks unsecured household liquidity borrowing—rapid jumps can indicate households borrowing to bridge living expenses rather than funding new purchases.',
    specialNote: BOT_LOAN_2024_NOTE,
    seriesCode: 'BOT FICBSUPM03603',
  },
  bot_housing_loans_m: {
    whatItMeasures:
      'Outstanding commercial bank residential mortgage loans extended to individual homebuyers (THB Billions).',
    calculationMethod:
      'Monthly aggregate personal housing loan balances reported by Thai commercial banks to BOT.',
    businessImplication:
      'Direct financing lifeblood for Thailand’s residential property developers and home-improvement retailers. Slowing mortgage growth signals strict bank rejection rates or weak housing demand.',
    specialNote: BOT_LOAN_2024_NOTE,
    seriesCode: 'BOT FICBARSM03622',
  },
  bot_auto_hp_loans_m: {
    whatItMeasures:
      'Outstanding commercial bank hire-purchase loans for personal cars and motorcycles (THB Billions).',
    calculationMethod:
      'Monthly aggregate personal vehicle hire-purchase receivables reported by Thai commercial banks to BOT.',
    businessImplication:
      'Directly explains Thailand’s domestic auto-sales slump or recovery. Shrinking HP loan books reflect cautious bank lending after pickup-truck repossessions and falling used-car prices.',
    specialNote: BOT_LOAN_2024_NOTE,
    seriesCode: 'BOT FICBARSM03627',
  },
  bot_nano_finance_m: {
    whatItMeasures:
      'Outstanding balances (THB Billions) of BOT-regulated Nano Finance micro-loans (unsecured small-ticket occupational/personal loans carrying up to ~33% interest).',
    calculationMethod:
      'Monthly aggregate Nano Finance receivables reported by supervised non-bank/financial providers to BOT.',
    businessImplication:
      'Acts as a grassroots debt-stress barometer. Surging Nano Finance balances signal lower-income households and micro-merchants turning to high-cost credit after being rejected by mainstream banks.',
    specialNote: BOT_LOAN_2024_NOTE,
    seriesCode: 'BOT FICBSUPM03532',
  },
  retail_hh_credit_q: {
    whatItMeasures:
      'Total credit extended to Thai households and non-profit institutions from ALL lenders (commercial banks, state SFIs, savings cooperatives, and non-banks) in THB Billions.',
    calculationMethod:
      'Break-adjusted quarterly market-value household credit stock compiled by BOT and harmonized internationally by BIS.',
    businessImplication:
      'Captures the full scale of Thai household leverage (~16.6 trillion THB), including non-bank and cooperative debt outside commercial banks.',
    seriesCode: 'BIS WS_TC (Q.TH.H.A.M.XDC.A)',
  },

  // === 9. POPULATION & LABOR ===
  bot_bsi_emp_3m_m: {
    whatItMeasures:
      'Forward-looking corporate hiring expectations over the next 3 months across surveyed Thai enterprises.',
    calculationMethod:
      'BOT Business Sentiment Survey 3-month expected employment diffusion sub-index.',
    formula: 'Expected Employment BSI = 50 + 0.5 × (% Planning to Hire More − % Planning to Cut)',
    businessImplication:
      'Strong leading signal for job creation and household wage income. Readings above 50 indicate businesses anticipate enough demand growth to expand headcount.',
    keyThreshold: '50 = Neutral · > 50 Net Hiring Expansion · < 50 Net Staffing Contraction',
    seriesCode: 'BOT EIBSIM00068',
  },
  bot_bsi_emp_m: {
    whatItMeasures:
      'Current-month staffing and employment sentiment reported by Thai companies.',
    calculationMethod:
      'BOT Business Sentiment Survey current-month employment diffusion sub-index.',
    formula: 'Employment BSI = 50 + 0.5 × (% Increasing Staffing − % Reducing Staffing)',
    businessImplication:
      'Tracks immediate labor demand across manufacturing, retail, and services; persistent readings below 50 point to hiring freezes or layoffs.',
    keyThreshold: '50 = Neutral · > 50 Improving Staffing · < 50 Weakening Staffing',
    seriesCode: 'BOT EIBSIM00061',
  },
  bot_lfpr_m: {
    whatItMeasures:
      'Percentage of Thailand’s adult population (aged 15+) actively participating in the labor force (either employed or actively seeking work).',
    calculationMethod:
      'Derived monthly from official NSO/BOT Labour Force Survey totals by dividing Total Labour Force (RLLFSWKM00051) by Total Population Aged 15+ (RLLFSWKM00050).',
    formula: 'LFPR (%) = (Total Labour Force / Population Aged 15+) × 100',
    businessImplication:
      'Measures Thailand’s active domestic labor supply. Structural declines due to aging shrink the available workforce for factories, hotels, and retail chains, raising long-term wage pressure.',
    specialNote: COVID_LFS_NOTE,
    seriesCode: 'Derived: BOT RLLFSWKM00051 / RLLFSWKM00050',
  },
  bot_aging_share_m: {
    whatItMeasures:
      'Monthly percentage of Thailand’s population aged 15+ who are outside the labor force because they are too old, retired, or incapable of working.',
    calculationMethod:
      'Derived monthly by dividing Persons Not in Labour Force: Too Young/Old/Incapable (RLLFSWKM00086) by Total Population Aged 15+ (RLLFSWKM00050).',
    formula: 'Aging Out-of-Workforce Share (%) = (Too Old/Incapable / Population 15+) × 100',
    businessImplication:
      'Provides a high-frequency monthly tracker of Thailand’s aging-society drag on workforce supply and expanding demand for healthcare, retirement, and elder-care services.',
    specialNote: COVID_LFS_NOTE,
    seriesCode: 'Derived: BOT RLLFSWKM00086 / RLLFSWKM00050',
  },
  bot_non_agri_share_m: {
    whatItMeasures:
      'Share (%) of all employed Thai workers holding jobs in corporate, industrial, construction, and service sectors rather than farming/agriculture.',
    calculationMethod:
      'Derived monthly by dividing Non-Agriculture Employment (RLLFSWKM00056) by Total Nationwide Employment (RLLFSWKM00052).',
    formula: 'Non-Agri Share (%) = (Non-Agriculture Employment / Total Employment) × 100',
    businessImplication:
      'Higher non-agricultural share indicates stronger formal urban wage income and corporate absorption of labor; dips occur when workers return to rural farms during industrial slowdowns or harvest seasons.',
    specialNote: COVID_LFS_NOTE,
    seriesCode: 'Derived: BOT RLLFSWKM00056 / RLLFSWKM00052',
  },
  bot_unemp_rate_m: {
    whatItMeasures:
      'Percentage of Thailand’s active labor force that is unemployed and actively seeking work.',
    calculationMethod:
      'Total Unemployed Persons divided by Total Labour Force from NSO’s monthly household Labour Force Survey, published via BOT.',
    formula: 'Unemployment Rate (%) = (Unemployed Persons / Total Labour Force) × 100',
    businessImplication:
      'Thailand’s headline unemployment rate is structurally very low (~0.8%–1.2%) because informal and agricultural work absorbs displaced workers—so even small upward ticks (+0.2–0.3 pp) signal meaningful labor softening.',
    specialNote: COVID_LFS_NOTE,
    seriesCode: 'BOT RLLFSWKM00079',
  },
  bot_pop_15plus_m: {
    whatItMeasures:
      'Total Thai resident population aged 15 years and over (in Millions), serving as the working-age and adult consumer denominator for the Labour Force Survey.',
    calculationMethod:
      'Smooth monthly demographic interpolation derived from NESDC’s official population projection used by NSO to weight the monthly Labour Force Survey.',
    businessImplication:
      'Defines the ceiling size of Thailand’s adult consumer and workforce pool. Notice growth has slowed to ~0.4% YoY as low birth rates shrink incoming youth cohorts.',
    specialNote:
      'This series rises in a smooth line after Aug 2022 because NSO interpolates NESDC’s population projection monthly rather than running a monthly census. ' +
      COVID_LFS_NOTE,
    seriesCode: 'BOT RLLFSWKM00050',
  },
  bot_labor_force_m: {
    whatItMeasures:
      'Total economically active population aged 15+ (employed plus actively unemployed job seekers, in Millions).',
    calculationMethod:
      'Estimated monthly from NSO’s nationwide household Labour Force Survey weighted to the adult population base.',
    businessImplication:
      'Captures the real-time size of Thailand’s active workforce available to fill corporate, manufacturing, and hospitality positions.',
    specialNote: COVID_LFS_NOTE,
    seriesCode: 'BOT RLLFSWKM00051',
  },
  bot_employment_m: {
    whatItMeasures:
      'Total number of employed persons nationwide (in Millions) across agriculture, manufacturing, and services.',
    calculationMethod:
      'Monthly nationwide estimate from NSO’s Labour Force Survey covering formal employees, self-employed, and unpaid family workers working at least 1 hour in the survey week.',
    businessImplication:
      'Broadest monthly gauge of job volume supporting aggregate Thai household income and consumption.',
    specialNote: COVID_LFS_NOTE,
    seriesCode: 'BOT RLLFSWKM00052',
  },
  bot_unemployed_total_m: {
    whatItMeasures:
      'Total headcount (in Thousands) of unemployed people actively seeking work across Thailand.',
    calculationMethod:
      'Monthly nationwide estimate from NSO’s Labour Force Survey (persons aged 15+ without work, available to work, and seeking employment).',
    businessImplication:
      'More sensitive than the rounded 1% unemployment rate—sharp YoY jumps in unemployed headcount flag weakening corporate hiring and tighter household budgets.',
    specialNote: COVID_LFS_NOTE,
    seriesCode: 'BOT RLLFSWKM00078',
  },
  bot_new_entry_unemp_m: {
    whatItMeasures:
      'Headcount (in Thousands) of first-time job seekers—primarily recent university and vocational graduates—who have not yet secured their first job.',
    calculationMethod:
      'Monthly NSO Labour Force Survey breakdown of unemployed persons with no prior work experience.',
    businessImplication:
      'Measures entry-level corporate hiring appetite and skill-mismatch pressure. Spikes typically occur around Q2–Q3 graduation seasons; persistent YoY rises indicate cautious white-collar hiring.',
    specialNote: COVID_LFS_NOTE,
    seriesCode: 'BOT RLLFSWKM00080',
  },
  pop_imf_total_a: {
    whatItMeasures:
      'Total resident population of Thailand (all ages, in Millions), combining historical census/UN estimates with IMF WEO demographic projections through 2030.',
    calculationMethod:
      'Annual mid-year resident population compiled in the IMF World Economic Outlook database.',
    businessImplication:
      'Shows Thailand’s total domestic market size plateauing near ~70.4 million people—meaning long-term corporate growth must come from productivity, premiumization, and exports/tourism rather than raw population growth.',
    specialNote:
      'Values beyond the latest finalized census/UN year reflect IMF WEO demographic projections through 2030.',
    seriesCode: 'IMF WEO THA.LP',
  },
  pop_age_65up_a: {
    whatItMeasures:
      'Share (%) of Thailand’s total population aged 65 years and older.',
    calculationMethod:
      'Population aged 65+ divided by total resident population, harmonized annually by UN Population Division / World Bank WDI.',
    formula: 'Seniors Share (%) = (Population Aged 65+ / Total Population) × 100',
    businessImplication:
      'Thailand is among Southeast Asia’s fastest-aging economies. Surging senior share creates secular tailwinds for private hospitals, pharma, wellness, insurance, and age-friendly housing, while raising fiscal/pension burdens.',
    keyThreshold: '> 14% Aged Society (Reached) · > 20% Super-Aged Society (Projected ~2030)',
    specialNote: WB_STRUCTURAL_NOTE,
    seriesCode: 'WB WDI SP.POP.65UP.TO.ZS',
  },
  pop_age_1564_a: {
    whatItMeasures:
      'Share (%) of Thailand’s total population in the prime working-age bracket (15–64 years).',
    calculationMethod:
      'Population aged 15–64 divided by total resident population (UN Population Division / World Bank WDI).',
    formula: 'Working-Age Share (%) = (Population Aged 15–64 / Total Population) × 100',
    businessImplication:
      'A declining working-age share signals the end of Thailand’s "demographic dividend"—pushing companies toward automation, foreign labor reliance, and higher capital intensity.',
    specialNote: WB_STRUCTURAL_NOTE,
    seriesCode: 'WB WDI SP.POP.1564.TO.ZS',
  },
  pop_age_0014_a: {
    whatItMeasures:
      'Share (%) of Thailand’s total population aged 0–14 years.',
    calculationMethod:
      'Population aged 0–14 divided by total resident population (UN Population Division / World Bank WDI).',
    formula: 'Youth Share (%) = (Population Aged 0–14 / Total Population) × 100',
    businessImplication:
      'Steadily falling youth share reflects ultra-low birth rates (~1.1–1.2 fertility), pointing to shrinking future demand for infant/school products and smaller future entry-level labor cohorts.',
    specialNote: WB_STRUCTURAL_NOTE,
    seriesCode: 'WB WDI SP.POP.0014.TO.ZS',
  },
  pop_fertility_rate_a: {
    whatItMeasures:
      'Average number of children a woman in Thailand would bear over her lifetime based on current age-specific fertility rates.',
    calculationMethod:
      'Sum of age-specific fertility rates across reproductive ages (15–49), harmonized annually by UN Population Division / World Bank WDI.',
    formula: 'TFR = Σ (Age-Specific Fertility Rate_a × 5) for 5-year age bands 15–49',
    businessImplication:
      'At ~1.2 births per woman (far below the 2.1 replacement threshold), Thailand faces accelerating demographic contraction—creating structural pressure on domestic mass-market volume growth while boosting automation and healthcare demand.',
    keyThreshold: '2.1 = Population Replacement Level · < 1.3 = "Lowest-Low" Fertility',
    specialNote: WB_STRUCTURAL_NOTE,
    seriesCode: 'WB WDI SP.DYN.TFRT.IN',
  },
  pop_male_mortality_a: {
    whatItMeasures:
      'Probability (per 1,000 males reaching age 15) of dying before reaching age 60 if subject to current age-specific mortality rates.',
    calculationMethod:
      'Life-table adult mortality probability (45q15) for Thai males, compiled annually by UN Population Division / World Bank WDI.',
    businessImplication:
      'Thailand’s male adult mortality (~211 per 1,000) is more than double female adult mortality—reducing prime working-age male labor longevity and driving life/health insurance demand.',
    specialNote: WB_STRUCTURAL_NOTE,
    seriesCode: 'WB WDI SP.DYN.AMRT.MA',
  },
  pop_female_mortality_a: {
    whatItMeasures:
      'Probability (per 1,000 females reaching age 15) of dying before reaching age 60 if subject to current age-specific mortality rates.',
    calculationMethod:
      'Life-table adult mortality probability (45q15) for Thai females, compiled annually by UN Population Division / World Bank WDI.',
    businessImplication:
      'Significantly lower female adult mortality (~90 per 1,000) explains why women represent a growing majority of Thailand’s 55+ wealth holders, retirees, and healthcare consumers.',
    specialNote: WB_STRUCTURAL_NOTE,
    seriesCode: 'WB WDI SP.DYN.AMRT.FE',
  },
  pop_male_life_exp_a: {
    whatItMeasures:
      'Average number of years a newborn male in Thailand is expected to live if current mortality patterns persist.',
    calculationMethod:
      'Period life-table expectation of life at birth for Thai males, published annually by World Bank WDI / UN Population Division.',
    businessImplication:
      'Tracks healthcare progress and retirement horizon for Thai men (~72.3 years), informing pension adequacy, annuity pricing, and senior-care demand.',
    specialNote: WB_STRUCTURAL_NOTE,
    seriesCode: 'WB WDI SP.DYN.LE00.MA.IN',
  },
  pop_female_life_exp_a: {
    whatItMeasures:
      'Average number of years a newborn female in Thailand is expected to live if current mortality patterns persist.',
    calculationMethod:
      'Period life-table expectation of life at birth for Thai females, published annually by World Bank WDI / UN Population Division.',
    businessImplication:
      'At ~81.0 years (nearly 9 years longer than Thai men), longer female lifespans expand long-term demand for wealth management, retirement living, wellness, and private healthcare.',
    specialNote: WB_STRUCTURAL_NOTE,
    seriesCode: 'WB WDI SP.DYN.LE00.FE.IN',
  },
  pop_female_lfpr_a: {
    whatItMeasures:
      'Percentage of Thailand’s female population aged 15+ participating in the labor force.',
    calculationMethod:
      'ILO modeled annual estimate: economically active females aged 15+ divided by total female population aged 15+.',
    formula: 'Female LFPR (%) = (Female Labour Force / Female Population 15+) × 100',
    businessImplication:
      'Thailand enjoys relatively strong female workforce participation (~59%), supporting dual-income urban households and strong consumer spending in retail, beauty, dining, and services.',
    specialNote: WB_STRUCTURAL_NOTE,
    seriesCode: 'WB WDI SL.TLF.CACT.FE.ZS',
  },
  pop_male_lfpr_a: {
    whatItMeasures:
      'Percentage of Thailand’s male population aged 15+ participating in the labor force.',
    calculationMethod:
      'ILO modeled annual estimate: economically active males aged 15+ divided by total male population aged 15+.',
    formula: 'Male LFPR (%) = (Male Labour Force / Male Population 15+) × 100',
    businessImplication:
      'Tracks prime labor supply across manufacturing, construction, logistics, and agriculture; gradual easing reflects longer schooling and rising male retirement cohorts.',
    specialNote: WB_STRUCTURAL_NOTE,
    seriesCode: 'WB WDI SL.TLF.CACT.MA.ZS',
  },

  // === WAGES, SALARIES & HOUSEHOLD INCOME ===
  wage_real_nominal_lci_q: {
    whatItMeasures:
      'Compares Thailand’s inflation-adjusted (Real) Labour Cost Index against the Nominal Labour Cost Index (including overtime, bonuses, and other wages) across all industries, rebased to 2019-Q1 = 100.',
    calculationMethod:
      'Nominal quarterly Labour Cost Index (BOT EILPIMONEYQ00614) is divided by the quarterly average of Thailand’s official Headline CPI (BIS/MOC) and rebased to 2019-Q1 = 100.',
    formula: 'Real LCI_t = [(Nominal LCI_t / Quarterly CPI_t) / Base_2019Q1] × 100',
    businessImplication:
      'Directly contrasts household real purchasing power against corporate payroll cost inflation. When Real LCI rises above 100, workers gain real spending power for retail, dining, and housing; rapid Nominal LCI surges signal margin pressure for labour-intensive firms.',
    keyThreshold: '100 = 2019-Q1 pre-COVID real payroll baseline',
    specialNote: BOT_LCI_NOTE,
    seriesCode: 'BOT EILPIMONEYQ00614 / BIS WS_LONG_CPI',
  },
  wage_avg_monthly_q: {
    whatItMeasures:
      'Nationwide quarterly average monthly base wage (THB/month) earned by employees across Thailand, contrasting All Employees against Private Sector Employees.',
    calculationMethod:
      'Compiled quarterly by the National Statistical Office (NSO) Labour Force Survey and published via Bank of Thailand Open API (EC_RL_014). Represents regular cash/in-kind monthly wages excluding overtime and bonuses.',
    businessImplication:
      'Tracks core take-home salary capacity supporting domestic consumption alongside private-sector baseline staffing costs. The spread between All Employees and Private Sector highlights higher average civil-service/SOE pay scales.',
    specialNote: BOT_LFS_WAGE_NOTE,
    seriesCode: 'BOT RLLFSWAGEQ01233 (All) & RLLFSWAGEQ01234 (Private)',
  },
  wage_household_income_ses_a: {
    whatItMeasures:
      'Nationwide average monthly household income (in Thai Baht) across all Thai households, capturing wages/salaries, business/farm profits, property income, and transfers.',
    calculationMethod:
      'Published biennially by Thailand’s National Statistical Office (NSO) Household Socio-Economic Survey (SES). Delta shows the exact percentage change versus the prior biennial survey cycle.',
    businessImplication:
      'Measures aggregate household cash flow that underpins retail spending, dining out, mortgages, and household debt servicing across Thailand.',
    specialNote: NSO_SES_NOTE,
    seriesCode: 'NSO Household SES (data/local_drop/nso_household_income_ses.csv)',
  },
  wage_household_ses: {
    whatItMeasures:
      'Thailand’s biennial average monthly household income vs. household expenditure (2015–2025) alongside official regional income disparities across Greater Bangkok, Central, South, North, and Northeast.',
    calculationMethod:
      'Exact published figures from NSO Thailand’s Household Socio-Economic Survey (SES) Whole Kingdom and Regional summary reports. Monthly surplus equals Average Monthly Income minus Average Monthly Expenditure.',
    formula: 'Monthly Household Surplus = Average Monthly Income − Average Monthly Expenditure',
    businessImplication:
      'Highlights the ~1.7× purchasing-power gap between Greater Bangkok (~฿37.5k/mo) and Northern/Northeastern Thailand (~฿22.5k/mo), guiding store expansion, pricing tiers, and credit underwriting.',
    specialNote: NSO_SES_NOTE,
    seriesCode: 'NSO Household SES (2015–2025 Whole Kingdom & 5 Regions)',
  },
  wage_education: {
    whatItMeasures:
      'Quarterly average monthly employee wages in Thailand classified by highest educational attainment—from No Formal Education through Vocational, Bachelor’s, Master’s, and Doctoral degrees.',
    calculationMethod:
      'Direct quarterly Labour Force Survey tabulations published by NSO Thailand and distributed via Bank of Thailand Open API (RLLFSWAGEEDQ01801–01818).',
    businessImplication:
      'Quantifies Thailand’s white-collar vs. vocational skill wage premium (~2.3× for Bachelor’s vs. Primary education), helping employers benchmark technical, engineering, and management hiring budgets.',
    specialNote: BOT_LFS_WAGE_NOTE,
    seriesCode: 'BOT RLLFSWAGEEDQ01801–01818',
  },
  wage_occupation: {
    whatItMeasures:
      'Quarterly average monthly wages across all 9 standard ISCO occupational groups in Thailand—from Managers and Professionals to Clerical, Service/Sales, Craft, Machine Operators, and Elementary roles.',
    calculationMethod:
      'Direct quarterly NSO Labour Force Survey averages distributed via Bank of Thailand Open API table EC_RL_018 (RLLFSWAGEOCQ01820–01828).',
    businessImplication:
      'Reveals exact corporate salary tiers by job function—essential for estimating store/hotel frontline staffing budgets versus specialist and managerial overhead.',
    specialNote: BOT_LFS_WAGE_NOTE,
    seriesCode: 'BOT EC_RL_018 (RLLFSWAGEOCQ01820–01828)',
  },
  wage_industry_compare: {
    whatItMeasures:
      'Cross-industry ranking of Thailand’s 12 major economic sectors by official average monthly employee wage (with All Employees vs. Private Sector toggle) and latest quarterly Labour Cost Index (including OT & bonus).',
    calculationMethod:
      'Monthly wages sourced from BOT/NSO EC_RL_014 (RLLFSWAGEQ01236–01291); quarterly Labour Cost Indices sourced from BOT EILPIMONEYQ00598–00614 (updated through 2026-Q2).',
    businessImplication:
      'Separates high-wage knowledge sectors (ICT, Finance, Professional Services) from labour-intensive consumer/export industries (Hospitality, Retail, Construction, Manufacturing) most exposed to minimum-wage policy changes.',
    specialNote: `${BOT_LFS_WAGE_NOTE} ${BOT_LCI_NOTE}`,
    seriesCode: 'BOT EC_RL_014 (RLLFSWAGEQ*) & LCI (EILPIMONEYQ00598–00614)',
  },

  // === PER-INDUSTRY NEUTRAL WAGE & LABOUR-COST PAIRS ===
  tourism_lci_q: {
    whatItMeasures:
      'Quarterly Labour Cost Index (including overtime, bonuses, and other wage payments) for Thailand’s Accommodation & Food Service sector compared against the All-Industry Total benchmark.',
    calculationMethod:
      'Official Bank of Thailand enterprise payroll cost index for ISIC Section I (EILPIMONEYQ00604) overlaid with All-Industry Total (EILPIMONEYQ00614).',
    businessImplication:
      'Tracks staffing-cost pressure facing Thai hotels, resorts, and hospitality venues during peak tourist seasons and minimum-wage adjustments. Neutral in Overview scoring so rising wages do not penalize a booming sector.',
    specialNote: `${BOT_LCI_NOTE} Under ISIC Rev.4, BOT reports Accommodation and Food Service together as Section I.`,
    seriesCode: 'BOT EILPIMONEYQ00604 vs. EILPIMONEYQ00614',
  },
  tourism_wage_q: {
    whatItMeasures:
      'Quarterly average monthly base wage (THB/month) of Accommodation & Food Service employees compared against the Thailand nationwide average.',
    calculationMethod:
      'Official NSO/BOT Labour Force Survey quarterly average monthly wage for ISIC Section I (RLLFSWAGEQ01266) overlaid with Whole Kingdom average (RLLFSWAGEQ01233).',
    businessImplication:
      'Benchmarks frontline hotel and hospitality pay against the broader Thai labour market—highlighting recruitment competitiveness when tourist arrivals surge.',
    specialNote: `${BOT_LFS_WAGE_NOTE} Under ISIC Rev.4, Accommodation and Food Service are reported jointly.`,
    seriesCode: 'BOT RLLFSWAGEQ01266 vs. RLLFSWAGEQ01233',
  },
  retail_lci_q: {
    whatItMeasures:
      'Quarterly Labour Cost Index (including overtime and bonuses) for Wholesale & Retail Trade and motor-vehicle repair compared against the All-Industry benchmark.',
    calculationMethod:
      'Official Bank of Thailand Labour Cost Index for ISIC Section G (EILPIMONEYQ00602) overlaid with All-Industry Total (EILPIMONEYQ00614).',
    businessImplication:
      'Monitors store-staff and distribution payroll inflation for Thai department stores, convenience chains, supermarkets, and wholesalers.',
    specialNote: BOT_LCI_NOTE,
    seriesCode: 'BOT EILPIMONEYQ00602 vs. EILPIMONEYQ00614',
  },
  retail_wage_q: {
    whatItMeasures:
      'Quarterly average monthly base wage (THB/month) in Wholesale & Retail Trade compared against the Thailand nationwide average.',
    calculationMethod:
      'Official NSO/BOT Labour Force Survey quarterly average wage for ISIC Section G (RLLFSWAGEQ01260) overlaid with Whole Kingdom average (RLLFSWAGEQ01233).',
    businessImplication:
      'Tracks store-level labour costs and retail worker purchasing power across modern trade and traditional commerce.',
    specialNote: BOT_LFS_WAGE_NOTE,
    seriesCode: 'BOT RLLFSWAGEQ01260 vs. RLLFSWAGEQ01233',
  },
  fb_lci_q: {
    whatItMeasures:
      'Quarterly Labour Cost Index (including overtime and bonuses) for Food Service & Accommodation businesses (ISIC Section I) compared against All Industries.',
    calculationMethod:
      'Official Bank of Thailand Labour Cost Index for ISIC Section I (EILPIMONEYQ00604) overlaid with All-Industry Total (EILPIMONEYQ00614).',
    businessImplication:
      'Measures kitchen and front-of-house payroll inflation—a critical operating-margin driver for Thai restaurant chains, cafes, and QSR operators.',
    specialNote: `${BOT_LCI_NOTE} Under ISIC Rev.4, BOT groups Restaurants & Food Service with Accommodation under Section I.`,
    seriesCode: 'BOT EILPIMONEYQ00604 vs. EILPIMONEYQ00614',
  },
  fb_wage_q: {
    whatItMeasures:
      'Quarterly average monthly base wage (THB/month) for Food Service & Hospitality employees compared against the Thailand nationwide average.',
    calculationMethod:
      'Official NSO/BOT Labour Force Survey quarterly average wage for ISIC Section I (RLLFSWAGEQ01266) overlaid with Whole Kingdom average (RLLFSWAGEQ01233).',
    businessImplication:
      'Benchmarks restaurant and hospitality staff wages against national averages to gauge turnover risk and minimum-wage pass-through.',
    specialNote: `${BOT_LFS_WAGE_NOTE} Under ISIC Rev.4, Food Service is reported jointly with Accommodation.`,
    seriesCode: 'BOT RLLFSWAGEQ01266 vs. RLLFSWAGEQ01233',
  },
  mfg_lci_q: {
    whatItMeasures:
      'Quarterly Labour Cost Index (including overtime, shift allowances, and bonuses) for Thailand’s Manufacturing sector compared against All Industries.',
    calculationMethod:
      'Official Bank of Thailand Labour Cost Index for Manufacturing (EILPIMONEYQ00598) overlaid with All-Industry Total (EILPIMONEYQ00614).',
    businessImplication:
      'Captures factory overtime surges (rising during export booms) and structural manufacturing wage competitiveness versus regional ASEAN rivals.',
    specialNote: BOT_LCI_NOTE,
    seriesCode: 'BOT EILPIMONEYQ00598 vs. EILPIMONEYQ00614',
  },
  mfg_wage_q: {
    whatItMeasures:
      'Quarterly average monthly base wage (THB/month) of Thai manufacturing employees compared against the nationwide average.',
    calculationMethod:
      'Official NSO/BOT Labour Force Survey quarterly average wage for Manufacturing (RLLFSWAGEQ01248) overlaid with Whole Kingdom average (RLLFSWAGEQ01233).',
    businessImplication:
      'Tracks baseline industrial wages for electronics, automotive, food-processing, and export factories.',
    specialNote: BOT_LFS_WAGE_NOTE,
    seriesCode: 'BOT RLLFSWAGEQ01248 vs. RLLFSWAGEQ01233',
  },
  re_lci_q: {
    whatItMeasures:
      'Quarterly Labour Cost Index (including overtime and bonuses) contrasting Thailand’s Construction sector against Real Estate Activities.',
    calculationMethod:
      'Official Bank of Thailand Labour Cost Index for Construction (EILPIMONEYQ00601) overlaid with Real Estate Activities (EILPIMONEYQ00607).',
    businessImplication:
      'Tracks site-labour cost inflation for contractors and property developers alongside brokerage/property-management payroll trends.',
    specialNote: BOT_LCI_NOTE,
    seriesCode: 'BOT EILPIMONEYQ00601 & EILPIMONEYQ00607',
  },
  re_wage_q: {
    whatItMeasures:
      'Quarterly average monthly base wage (THB/month) in Real Estate Activities compared against Construction.',
    calculationMethod:
      'Official NSO/BOT Labour Force Survey quarterly average wage for Real Estate Activities (RLLFSWAGEQ01275) overlaid with Construction (RLLFSWAGEQ01257).',
    businessImplication:
      'Highlights the wage gap between white-collar property management/sales (~฿15.2k/mo) and physical construction site workers (~฿12.5k/mo).',
    specialNote: BOT_LFS_WAGE_NOTE,
    seriesCode: 'BOT RLLFSWAGEQ01275 & RLLFSWAGEQ01257',
  },
  fin_lci_q: {
    whatItMeasures:
      'Quarterly Labour Cost Index (including bonuses and incentive pay) for Financial & Insurance Activities compared against All Industries.',
    calculationMethod:
      'Official Bank of Thailand Labour Cost Index for Financial & Insurance Activities (EILPIMONEYQ00606) overlaid with All-Industry Total (EILPIMONEYQ00614).',
    businessImplication:
      'Reflects banking/insurance bonus cycles (typically spiking in Q4/Q1) and talent-cost trends in digital banking, risk, and wealth management.',
    specialNote: BOT_LCI_NOTE,
    seriesCode: 'BOT EILPIMONEYQ00606 vs. EILPIMONEYQ00614',
  },
  fin_wage_q: {
    whatItMeasures:
      'Quarterly average monthly base wage (THB/month) in Financial & Insurance Activities compared against the Thailand nationwide average.',
    calculationMethod:
      'Official NSO/BOT Labour Force Survey quarterly average wage for Financial & Insurance Activities (RLLFSWAGEQ01272) overlaid with Whole Kingdom average (RLLFSWAGEQ01233).',
    businessImplication:
      'Banking & insurance consistently ranks among Thailand’s highest-paying industries (~1.8× national average), driving prime mortgage and wealth-product demand.',
    specialNote: BOT_LFS_WAGE_NOTE,
    seriesCode: 'BOT RLLFSWAGEQ01272 vs. RLLFSWAGEQ01233',
  },
  tourism_demographics: {
    whatItMeasures:
      'International tourist arrivals to Thailand broken down by top 18 nationalities and 8 world regions of residence.',
    calculationMethod:
      'Compiled directly from the Ministry of Tourism and Sports (MOTS) official monthly International Tourist Arrivals Excel release (2026P YTD vs. 2025P YTD).',
    businessImplication:
      'Reveals market concentration risk and growth engines (e.g., China vs. Malaysia vs. India vs. Russia/Europe), helping hotels, airlines, retailers, and F&B operators tailor marketing and capacity.',
    seriesCode: 'MOTS International Tourist Arrivals (Category 817)',
  },
  tourism_spending: {
    whatItMeasures:
      'Total foreign tourism receipts (THB Billions), average spending per trip (THB), average spending per day (THB), and average length of stay (days) by nationality.',
    calculationMethod:
      'Extracted directly from MOTS official Tourism Receipts from International Tourist Arrivals Q1–Q4 annual summary Excel workbook (Category 836).',
    businessImplication:
      'Separates high-volume short-stay markets (e.g., Malaysia ~4.8 days) from high-yield long-haul spenders (e.g., Europe & US ~฿60K–70K/trip), guiding luxury hotel, medical tourism, and retail strategy.',
    specialNote:
      '2021 COVID-19 Spend/Trip Spike (~฿192k/trip): During 2021 border restrictions, arrivals fell to 510,767 while average stay jumped 4.7× (9.3 → 43.3 days, even as Spend/Day dropped to ฿2,311). Per MOTS’s official 2021 footnote, 2021 receipts (฿98.1 Bn) also include carry-over long-stay visitors who arrived before 2021, inflating Receipts ÷ 2021 Arrivals.',
    seriesCode: 'MOTS Tourism Receipts Q1–Q4 (Category 836)',
  },
  tourism_ports: {
    whatItMeasures:
      'International passenger movements (arrivals + departures) across Airports of Thailand (AOT) 6 major international gateways: Suvarnabhumi (BKK), Don Mueang (DMK), Phuket (HKT), Chiang Mai (CNX), Hat Yai (HDY), and Mae Fah Luang Chiang Rai (CEI).',
    calculationMethod:
      'Official Airports of Thailand (AOT) Fiscal Year Air Transport Statistics (FY 2025: Oct 1, 2024 – Sep 30, 2025; total 76.64M international passengers, +5.45% YoY) maintained via data/local_drop/mots_port_of_entry.csv.',
    businessImplication:
      'Tracks aviation hub concentration (BKK handles 66% of AOT international traffic) alongside rapid regional direct-flight growth at Phuket (+8.6% YoY), Chiang Mai (+9.8% YoY), and Hat Yai (+9.5% YoY).',
    specialNote:
      'Measures total international passenger movements (arrivals + departures) across AOT’s 6 international airports (excluding non-AOT regional airports such as UTP/KBV/USM and land/sea border checkpoints). Chiang Rai’s +5,245% YoY reflects post-COVID international route resumption from a near-zero base.',
    seriesCode: 'AOT Air Transport Statistics FY 2025 (mots_port_of_entry.csv)',
  },
  restaurant_breakdown: {
    whatItMeasures:
      'Thailand food & beverage business receipts (THB Millions) and active establishments across quarterly F&B totals and 5-digit TSIC Division 56 sub-categories (Restaurants & Eateries, Cafés & Coffee Shops, Bars & Pubs, Event Catering, Transport/Airline Catering, Canteens, and Other Food Services).',
    calculationMethod:
      'Quarterly F&B Trend is compiled from NSO Quarterly Sales Survey (QRS_ADD_0504_14_0013_01 & QRS_ADD_0504_14_0012_01). The Receipts by Type and Establishments sub-category breakdowns combine NSO Business Trade & Services Survey (BTSS: NS_14_20737_TSIC & NS_14_20733_TSIC for 2014–2024) with the 2022 NSO Business & Industrial Census (BUSS_ADD_0504_14_0007_02 & BUSS_ADD_0504_14_0003_02). Note: NSO BTSS/Census covers fixed-location establishments (TSIC 56101) and excludes unregistered mobile street vendors.',
    businessImplication:
      'Reveals structural shifts inside Thailand’s dining economy—such as rapid post-COVID expansion in Cafés/Non-Alcoholic Beverage shops (TSIC 56302), Bars/Pubs (56301), and Catering (56210/56291) alongside average annual revenue per establishment.',
    seriesCode: 'NSO QRS (0504_14_0012/13) & BTSS/Census TSIC 56',
  },
};

function resolveSourceLinks(
  id: string,
  seriesCode: string,
  sourceName: string,
  origin: string,
  constituents?: SeriesItem['constituents']
): SourceLink[] {
  if (id === 'sector_comparison') return [];

  if (id === 'global_us_equities_m') {
    return [
      { label: 'Yahoo Finance: S&P 500 (^GSPC)', url: 'https://finance.yahoo.com/quote/%5EGSPC/' },
      { label: 'Yahoo Finance: Nasdaq 100 (^NDX)', url: 'https://finance.yahoo.com/quote/%5ENDX/' },
    ];
  }
  if (id === 'global_partner_equities_m') {
    return [
      { label: 'Yahoo Finance: CSI 300 ETF (510300.SS)', url: 'https://finance.yahoo.com/quote/510300.SS/' },
      { label: 'Yahoo Finance: Nikkei 225 (^N225)', url: 'https://finance.yahoo.com/quote/%5EN225/' },
    ];
  }
  if (id === 'global_us_treasury_m') {
    return [
      {
        label: 'U.S. Treasury Par Yield Curve',
        url: 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve',
      },
    ];
  }
  if (id === 'global_fx_pairs_m') {
    return [
      { label: 'BIS FX: THB/USD (M.TH.THB.A)', url: 'https://data.bis.org/topics/XRU/BIS,WS_XRU,1.0/M.TH.THB.A' },
      { label: 'BIS FX: CNY/USD (M.CN.CNY.A)', url: 'https://data.bis.org/topics/XRU/BIS,WS_XRU,1.0/M.CN.CNY.A' },
      { label: 'BIS FX: JPY/USD (M.JP.JPY.A)', url: 'https://data.bis.org/topics/XRU/BIS,WS_XRU,1.0/M.JP.JPY.A' },
    ];
  }
  if (id === 'bot_set_index_m') {
    return [
      { label: 'Yahoo Finance: SET Index (^SET.BK)', url: 'https://finance.yahoo.com/quote/%5ESET.BK/' },
      { label: 'SET Market Overview', url: 'https://www.set.or.th/en/market/index/set/overview' },
      { label: 'BOT Statistics Hub', url: 'https://www.bot.or.th/en/statistics.html' },
    ];
  }
  if (
    id === 'bot_bsi_m' ||
    id === 'bot_bsi_orders_m' ||
    id === 'bot_bsi_emp_m' ||
    id === 'bot_bsi_emp_3m_m'
  ) {
    return [
      { label: 'BOT Reports (BSI & Economic Conditions)', url: 'https://www.bot.or.th/en/research-and-publications/reports.html' },
      { label: 'BOT Statistics Hub', url: 'https://www.bot.or.th/en/statistics.html' },
      { label: 'BOT Open API Portal', url: 'https://portal.api.bot.or.th/' },
    ];
  }
  if (id === 'wage_real_nominal_lci_q') {
    return [
      { label: 'BIS CPI Thailand (M.TH.628)', url: 'https://data.bis.org/topics/CPI/BIS,WS_LONG_CPI,1.0/M.TH.628' },
      { label: 'BOT Statistics Hub', url: 'https://www.bot.or.th/en/statistics.html' },
      { label: 'BOT Open API Portal', url: 'https://portal.api.bot.or.th/' },
    ];
  }
  if (id === 'wage_household_income_ses_a' || id === 'wage_household_ses') {
    return [
      { label: 'NSO Thailand Household SES', url: 'https://www.nso.go.th/nsoweb/nso/survey_detail/iM' },
      { label: 'NSO Open Data Catalog', url: 'https://catalog.nso.go.th/' },
    ];
  }
  if (
    id === 'wage_avg_monthly_q' ||
    id === 'wage_education' ||
    id === 'wage_occupation' ||
    id === 'wage_industry_compare' ||
    id.endsWith('_lci_q') ||
    id.endsWith('_wage_q')
  ) {
    return [
      { label: 'BOT Statistics Hub', url: 'https://www.bot.or.th/en/statistics.html' },
      { label: 'BOT Open API Portal', url: 'https://portal.api.bot.or.th/' },
      { label: 'NSO Thailand', url: 'https://www.nso.go.th/' },
    ];
  }

  if (id === 'tourism_demographics') {
    return [
      { label: 'MOTS 2026P International Arrivals', url: 'https://www.mots.go.th/news/category/817' },
      { label: 'MOTS Tourism Statistics Portal', url: 'https://www.mots.go.th/news/category/411' },
    ];
  }
  if (id === 'tourism_spending') {
    return [
      { label: 'MOTS 2025 Tourism Receipts (Q1–Q4)', url: 'https://www.mots.go.th/news/category/836' },
      { label: 'MOTS Tourism Statistics Portal', url: 'https://www.mots.go.th/news/category/411' },
    ];
  }
  if (id === 'tourism_ports') {
    return [
      { label: 'AOT Air Transport Statistics', url: 'https://www.airportthai.co.th/en/air-transport-statistic/' },
      { label: 'AOT Investor Relations Portal', url: 'https://investor.airportthai.co.th/' },
    ];
  }
  if (id === 'restaurant_breakdown') {
    return [
      { label: 'NSO BTSS Receipts by TSIC (ns_14_20705)', url: 'https://catalog.nso.go.th/dataset/ns_14_20705' },
      { label: 'NSO BTSS Establishments by TSIC (ns_14_20701)', url: 'https://catalog.nso.go.th/dataset/ns_14_20701' },
      { label: 'NSO Business Census Receipts (0504_14_0007)', url: 'https://catalog.nso.go.th/dataset/0504_14_0007' },
      { label: 'NSO Quarterly Sales Survey (QRS_0504_14_0013)', url: 'https://catalog.nso.go.th/dataset/0504_14_0013' },
    ];
  }

  // Corporate Equity Baskets: direct Yahoo Finance quote link for every tracked .BK constituent
  if (constituents && constituents.length > 0) {
    return [
      ...constituents.map((c) => ({
        label: `Yahoo Finance: ${c.symbol}`,
        url: `https://finance.yahoo.com/quote/${encodeURIComponent(c.symbol)}/`,
      })),
      { label: 'SET Market Overview', url: 'https://www.set.or.th/en/market/index/set/overview' },
    ];
  }

  // OIE Industrial Indices: direct downloads page + interactive i-Index portal
  if (seriesCode.startsWith('OIE ') || sourceName.includes('OIE')) {
    return [
      { label: 'OIE Industrial Indices (Excel/CSV)', url: 'https://www.oie.go.th/en/index/industrial-indices' },
      { label: 'OIE Interactive i-Index Portal', url: 'https://i.index.oie.go.th/' },
    ];
  }

  // General Bank of Thailand Open API series
  if (seriesCode.includes('BOT ') || origin === 'BOT Open API' || sourceName.includes('Bank of Thailand')) {
    return [
      { label: 'BOT Statistics Hub', url: 'https://www.bot.or.th/en/statistics.html' },
      { label: 'BOT Open API Portal', url: 'https://portal.api.bot.or.th/' },
    ];
  }

  const single = resolveSourceLink(id, seriesCode, sourceName, origin);
  return single ? [single] : [];
}

function resolveSourceLink(
  id: string,
  seriesCode: string,
  sourceName: string,
  origin: string
): { url: string; label: string } | null {
  if (id === 'sector_comparison') return null;

  if (id === 'global_us_treasury_m') {
    return {
      url: 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve',
      label: 'U.S. Department of the Treasury Yield Curve',
    };
  }
  if (id === 'global_us_equities_m') {
    return {
      url: 'https://finance.yahoo.com/quote/%5EGSPC/',
      label: 'Yahoo Finance (S&P 500 & Nasdaq 100)',
    };
  }
  if (id === 'global_partner_equities_m') {
    return {
      url: 'https://finance.yahoo.com/quote/510300.SS/',
      label: 'Yahoo Finance (CSI 300 & Nikkei 225)',
    };
  }
  if (id === 'global_brent_oil_m') {
    return {
      url: 'https://finance.yahoo.com/quote/BZ%3DF/',
      label: 'Yahoo Finance (ICE Brent Crude)',
    };
  }
  if (id === 'global_gold_spot_m') {
    return {
      url: 'https://finance.yahoo.com/quote/GC%3DF/',
      label: 'Yahoo Finance (Gold Spot / Futures)',
    };
  }
  if (id === 'global_bitcoin_m') {
    return {
      url: 'https://finance.yahoo.com/quote/BTC-USD/',
      label: 'Yahoo Finance (BTC/USD)',
    };
  }
  if (id === 'global_fx_pairs_m') {
    return {
      url: 'https://data.bis.org/topics/XRU',
      label: 'BIS Bilateral Exchange Rates Portal',
    };
  }

  if (id === 'pop_imf_total_a') {
    return {
      url: 'https://www.imf.org/external/datamapper/LP@WEO/THA',
      label: 'IMF WEO DataMapper (Thailand Population)',
    };
  }
  if (id === 'macro_imf_gdp_outlook_a') {
    return {
      url: 'https://www.imf.org/external/datamapper/NGDP_RPCH@WEO/THA',
      label: 'IMF WEO DataMapper (Thailand Real GDP Growth)',
    };
  }

  if (id === 'population_pyramid') {
    return {
      url: 'https://data.worldbank.org/indicator/SP.POP.TOTL?locations=TH',
      label: 'World Bank WDI (Thailand Population)',
    };
  }

  if (seriesCode.startsWith('WB WDI ')) {
    const code = seriesCode.replace('WB WDI ', '').trim();
    return {
      url: `https://data.worldbank.org/indicator/${encodeURIComponent(code)}?locations=TH`,
      label: `World Bank WDI (${code})`,
    };
  }

  if (seriesCode.startsWith('BIS ') || sourceName.startsWith('BIS')) {
    const match = seriesCode.match(/BIS\s+(WS_\w+)\s+\(([^)]+)\)/);
    if (match) {
      const [, dataset, key] = match;
      const topicMap: Record<string, { topic: string; version: string }> = {
        WS_LONG_CPI: { topic: 'CPI', version: '1.0' },
        WS_XRU: { topic: 'XRU', version: '1.0' },
        WS_EER: { topic: 'EER', version: '1.0' },
        WS_SPP: { topic: 'RPP', version: '1.0' },
        WS_CBPOL: { topic: 'CBPOL', version: '1.0' },
        WS_TC: { topic: 'TOTAL_CREDIT', version: '2.0' },
        WS_DSR: { topic: 'DSR', version: '1.0' },
      };
      const meta = topicMap[dataset];
      if (meta) {
        return {
          url: `https://data.bis.org/topics/${meta.topic}/BIS,${dataset},${meta.version}/${key}`,
          label: `BIS Data Portal (${dataset} • ${key})`,
        };
      }
    }
    if (id === 'macro_cpi_m') {
      return {
        url: 'https://data.bis.org/topics/CPI/BIS,WS_LONG_CPI,1.0/M.TH.628',
        label: 'BIS Consumer Prices (WS_LONG_CPI • M.TH.628)',
      };
    }
    return {
      url: 'https://data.bis.org/',
      label: 'BIS Data Portal',
    };
  }

  if (id === 'vital_births_deaths' || id === 'vital_marriages_divorces') {
    return {
      url: 'https://stat.bora.dopa.go.th/',
      label: 'DOPA Official Civil Registration Portal',
    };
  }

  if (seriesCode.startsWith('OIE ') || sourceName.includes('OIE')) {
    return {
      url: 'https://index.oie.go.th/',
      label: 'OIE Industrial Index Portal',
    };
  }

  if (id === 'macro_set_index_m') {
    return {
      url: 'https://finance.yahoo.com/quote/%5ESET.BK/',
      label: 'Yahoo Finance (^SET.BK)',
    };
  }

  if (sourceName.includes('Yahoo Finance') || sourceName.includes('SET ')) {
    return {
      url: 'https://www.set.or.th/en/market/index/set/overview',
      label: 'Stock Exchange of Thailand (SET)',
    };
  }

  if (seriesCode.includes('BOT ') || origin === 'BOT Open API' || sourceName.includes('Bank of Thailand')) {
    return {
      url: 'https://www.bot.or.th/en/statistics.html',
      label: 'Bank of Thailand Statistics Portal',
    };
  }

  return null;
}

function formatScoringRole(polarity: string, weight: number): string {
  if (polarity === 'higher_better') {
    return `Positive driver in sector scorecard (higher YoY = stronger prospect; weight ${weight.toFixed(1)}×)`;
  }
  if (polarity === 'lower_better') {
    return `Inverse risk driver in sector scorecard (lower YoY = healthier prospect; weight ${weight.toFixed(1)}×)`;
  }
  return 'Contextual indicator (displayed for macro/market context; neutral in scorecard)';
}

export function getSeriesDetail(series: SeriesItem, lang: Language = 'en'): IndicatorDetail {
  const spec = DETAILS_BY_ID[series.id];
  const thSpec = lang === 'th' ? DETAILS_TH[series.id] : undefined;
  const resolvedCode = spec?.seriesCode ?? series.id;
  const links = resolveSourceLinks(
    series.id,
    resolvedCode,
    series.sourceName,
    series.origin,
    series.constituents
  );
  const link = links[0] ?? null;
  const isBotApi = series.origin === 'BOT Open API';

  const freqLabel = localizeFrequency(
    series.frequency.charAt(0).toUpperCase() + series.frequency.slice(1),
    lang
  );
  const originLabel = localizeOrigin(series.origin, lang);
  const roleLabel =
    lang === 'th'
      ? formatScoringRoleTh(series.polarity, series.weight)
      : formatScoringRole(series.polarity, series.weight);

  if (spec) {
    return {
      id: series.id,
      title: series.title,
      subtitle: series.subtitle,
      ...spec,
      ...(thSpec
        ? {
            whatItMeasures: thSpec.whatItMeasures,
            calculationMethod: thSpec.calculationMethod,
            businessImplication: thSpec.businessImplication,
            keyThreshold: thSpec.keyThreshold ?? spec.keyThreshold,
            specialNote: thSpec.specialNote ?? spec.specialNote,
          }
        : {}),
      sourceName: lang === 'th' ? localizeSourceName(series.sourceName) : series.sourceName,
      sourceUrl: link?.url,
      sourceLinkLabel: link?.label,
      sourceLinks: links,
      isBotApi,
      frequency: freqLabel,
      origin: originLabel,
      scoringRole: roleLabel,
    };
  }

  return {
    id: series.id,
    title: series.title,
    subtitle: series.subtitle,
    whatItMeasures:
      lang === 'th'
        ? series.subtitle || `ติดตามตัวชี้วัด ${series.title} (${series.unit}) สำหรับประเทศไทย`
        : series.subtitle || `Tracks ${series.title} (${series.unit}) for Thailand.`,
    calculationMethod:
      lang === 'th'
        ? `ชุดข้อมูลทางการความถี่${freqLabel} เผยแพร่โดย ${localizeSourceName(series.sourceName)} คำนวณอัตราการเปลี่ยนแปลง YoY % และรายงวดอัตโนมัติในระบบ ETL`
        : `Official ${series.frequency} time series published by ${series.sourceName}. YoY % and period-over-period changes are calculated automatically during ETL refresh.`,
    businessImplication:
      lang === 'th'
        ? series.polarity === 'higher_better'
          ? 'แนวโน้มปรับตัวสูงขึ้นต่อเนื่องสะท้อนอุปสงค์ขยายตัวหรือภาวะดำเนินธุรกิจที่ดีขึ้นในภาคส่วนนี้'
          : series.polarity === 'lower_better'
            ? 'ระดับที่ลดลงหรือชะลอตัวสะท้อนต้นทุน ความเสี่ยง หรือแรงกดดันด้านงบดุลที่ผ่อนคลายลง'
            : 'ให้ข้อมูลบริบทด้านมหภาคและราคาเพื่อประกอบการประเมินรายได้และอัตรากำไรธุรกิจ'
        : series.polarity === 'higher_better'
          ? 'Sustained upward trends generally signal expanding demand or improving corporate operating conditions in this sector.'
          : series.polarity === 'lower_better'
            ? 'Lower or easing readings signal reduced cost, risk, or balance-sheet stress for Thai businesses.'
            : 'Provides important macro and pricing context when interpreting corporate revenue and margin trends.',
    seriesCode: series.id,
    sourceName: lang === 'th' ? localizeSourceName(series.sourceName) : series.sourceName,
    sourceUrl: link?.url,
    sourceLinkLabel: link?.label,
    sourceLinks: links,
    frequency: freqLabel,
    origin: originLabel,
    scoringRole: roleLabel,
  };
}

export function getSpecialChartDetail(
  id:
    | 'sector_comparison'
    | 'population_pyramid'
    | 'vital_births_deaths'
    | 'vital_marriages_divorces'
    | 'wage_household_ses'
    | 'wage_education'
    | 'wage_occupation'
    | 'wage_industry_compare'
    | 'tourism_demographics'
    | 'tourism_spending'
    | 'tourism_ports'
    | 'restaurant_breakdown',
  lang: Language = 'en'
): IndicatorDetail {
  const spec = DETAILS_BY_ID[id];
  const th = lang === 'th' ? DETAILS_TH[id] : undefined;
  const mergeTh = <T extends IndicatorDetail>(base: T): T =>
    th
      ? {
          ...base,
          title: th.title ?? base.title,
          subtitle: th.subtitle ?? base.subtitle,
          whatItMeasures: th.whatItMeasures,
          calculationMethod: th.calculationMethod,
          businessImplication: th.businessImplication,
          keyThreshold: th.keyThreshold ?? base.keyThreshold,
          specialNote: th.specialNote ?? base.specialNote,
          sourceName: localizeSourceName(base.sourceName),
          frequency: localizeFrequency(base.frequency, lang),
          origin: localizeOrigin(base.origin, lang),
        }
      : base;

  if (id === 'sector_comparison') {
    return mergeTh({
      id,
      title: 'Cross-Industry Business Prospect Momentum',
      subtitle: 'Composite momentum ranking across all tracked Thailand economic sectors',
      ...spec,
      sourceName:
        lang === 'th'
          ? 'คำนวณจากข้อมูล ธปท., สสช., สศอ., BIS, IMF และ SET'
          : 'Derived from BOT, NSO, OIE, BIS, IMF & SET Data',
      frequency: 'Updated on every ETL run',
      origin: 'Dashboard Composite',
      scoringRole:
        lang === 'th'
          ? 'รวมคะแนนโมเมนตัม YoY ถ่วงน้ำหนักของทุกภาคธุรกิจที่ติดตาม'
          : 'Aggregates weighted YoY directional momentum across all tracked sectors',
      sourceLinks: [],
    });
  }
  if (id === 'wage_household_ses') {
    const links = resolveSourceLinks(id, spec.seriesCode, 'NSO Thailand', 'Local ETL');
    return mergeTh({
      id,
      title: 'Household Income & Regional Purchasing Power (NSO SES)',
      subtitle: 'Biennial Whole Kingdom income vs. expenditure (2015–2025) & regional averages',
      ...spec,
      sourceName: 'National Statistical Office (NSO Thailand)',
      sourceUrl: links[0]?.url,
      sourceLinkLabel: links[0]?.label,
      sourceLinks: links,
      frequency: 'Biennial (Odd Years)',
      origin: 'Local ETL',
      scoringRole:
        lang === 'th'
          ? 'มุมมองรายได้ครัวเรือนและกำลังซื้อรายภูมิภาคในแท็บค่าจ้างและรายได้'
          : 'Household income & regional purchasing-power perspective for Wages & Income',
    });
  }
  if (id === 'wage_education') {
    const links = resolveSourceLinks(id, spec.seriesCode, 'Bank of Thailand / NSO', 'BOT Open API');
    return mergeTh({
      id,
      title: 'Average Monthly Wage by Education Level',
      subtitle: 'Quarterly NSO/BOT employee average wages across 9 educational attainment tiers',
      ...spec,
      sourceName: 'Bank of Thailand Open API / NSO Thailand',
      sourceUrl: links[0]?.url,
      sourceLinkLabel: links[0]?.label,
      sourceLinks: links,
      isBotApi: true,
      frequency: 'Quarterly',
      origin: 'BOT Open API',
      scoringRole:
        lang === 'th'
          ? 'มุมมองส่วนต่างค่าจ้างตามระดับทักษะการศึกษาและต้นทุนบุคลากร'
          : 'Skill-premium & talent-cost perspective inside Wages & Income',
    });
  }
  if (id === 'wage_occupation') {
    const links = resolveSourceLinks(id, spec.seriesCode, 'Bank of Thailand / NSO', 'BOT Open API');
    return mergeTh({
      id,
      title: 'Average Monthly Wage by Occupation (EC_RL_018)',
      subtitle: 'Quarterly NSO/BOT employee wages across all 9 ISCO occupational categories',
      ...spec,
      sourceName: 'Bank of Thailand Open API / NSO Thailand',
      sourceUrl: links[0]?.url,
      sourceLinkLabel: links[0]?.label,
      sourceLinks: links,
      isBotApi: true,
      frequency: 'Quarterly',
      origin: 'BOT Open API',
      scoringRole:
        lang === 'th'
          ? 'มุมมองโครงสร้างเงินเดือนแยกตามสายอาชีพ (ผู้บริหารเทียบพนักงานปฏิบัติการ)'
          : 'Role-based staffing & white-collar vs. frontline salary perspective',
    });
  }
  if (id === 'wage_industry_compare') {
    const links = resolveSourceLinks(id, spec.seriesCode, 'Bank of Thailand / NSO', 'BOT Open API');
    return mergeTh({
      id,
      title: 'Cross-Industry Wage & Labour-Cost Comparison',
      subtitle: '12 major Thai industries ranked by average monthly wage (All vs. Private) & latest LCI YoY',
      ...spec,
      sourceName: 'Bank of Thailand Open API / NSO Thailand',
      sourceUrl: links[0]?.url,
      sourceLinkLabel: links[0]?.label,
      sourceLinks: links,
      isBotApi: true,
      frequency: 'Quarterly',
      origin: 'BOT Open API',
      scoringRole:
        lang === 'th'
          ? 'เกณฑ์เปรียบเทียบค่าจ้างและต้นทุนแรงงานข้ามอุตสาหกรรมหลักของไทย'
          : 'Cross-sector labour-cost and wage competitiveness benchmark',
    });
  }
  if (id === 'tourism_demographics') {
    const links = resolveSourceLinks(id, spec.seriesCode, 'MOTS Thailand', 'Cloud API');
    return mergeTh({
      id,
      title: 'Foreign Tourist Arrivals by Nationality & Region',
      subtitle: 'Official MOTS breakdown across top 18 source markets and 8 world regions',
      ...spec,
      sourceName: 'Ministry of Tourism and Sports (MOTS Thailand)',
      sourceUrl: links[0]?.url,
      sourceLinkLabel: links[0]?.label,
      sourceLinks: links,
      frequency: 'Monthly (YTD)',
      origin: 'Cloud API',
      scoringRole:
        lang === 'th'
          ? 'มุมมองเจาะลึกตลาดนักท่องเที่ยวต่างชาติ (ไม่นำมาคิดคะแนนกลุ่มซ้ำ)'
          : 'Granular source-market perspective inside Tourism (neutral weight 0.0)',
    });
  }
  if (id === 'tourism_spending') {
    const links = resolveSourceLinks(id, spec.seriesCode, 'MOTS Thailand', 'Cloud API');
    return mergeTh({
      id,
      title: 'Foreign Tourist Spending & Receipts by Nationality',
      subtitle: 'Total tourism receipts (THB Bn), spend/trip, spend/day & length of stay by market',
      ...spec,
      sourceName: 'Ministry of Tourism and Sports (MOTS Thailand)',
      sourceUrl: links[0]?.url,
      sourceLinkLabel: links[0]?.label,
      sourceLinks: links,
      frequency: 'Annual / Quarterly',
      origin: 'Cloud API',
      scoringRole:
        lang === 'th'
          ? 'มุมมองเจาะลึกคุณภาพการใช้จ่ายนักท่องเที่ยวรายสัญชาติ (น้ำหนัก 0.0)'
          : 'Tourism yield & revenue-per-visitor perspective inside Tourism (neutral weight 0.0)',
    });
  }
  if (id === 'tourism_ports') {
    const links = resolveSourceLinks(id, spec.seriesCode, 'Airports of Thailand (AOT)', 'Local ETL');
    return mergeTh({
      id,
      title: 'International Airport Passenger Traffic (AOT 6 Airports)',
      subtitle: 'Official AOT international movements across BKK, DMK, HKT, CNX, HDY & CEI (FY 2025)',
      ...spec,
      sourceName: 'Airports of Thailand (AOT)',
      sourceUrl: links[0]?.url,
      sourceLinkLabel: links[0]?.label,
      sourceLinks: links,
      frequency: 'Annual (Fiscal Year)',
      origin: 'Local ETL',
      scoringRole:
        lang === 'th'
          ? 'มุมมองการกระจายตัวผู้โดยสารระหว่างประเทศตามสนามบินหลัก (น้ำหนัก 0.0)'
          : 'Aviation gateway & regional dispersion perspective inside Tourism (neutral weight 0.0)',
    });
  }
  if (id === 'restaurant_breakdown') {
    const links = resolveSourceLinks(id, spec.seriesCode, 'NSO Thailand', 'Local ETL');
    return mergeTh({
      id,
      title: 'Restaurant Receipts & Establishments by Restaurant Type',
      subtitle: 'NSO Quarterly Sales Survey food & beverage receipts and active store counts',
      ...spec,
      sourceName: 'National Statistical Office (NSO Thailand)',
      sourceUrl: links[0]?.url,
      sourceLinkLabel: links[0]?.label,
      sourceLinks: links,
      frequency: 'Quarterly',
      origin: 'Local ETL',
      scoringRole:
        lang === 'th'
          ? 'มุมมองเจาะลึกโครงสร้างรายรับและจำนวนร้านอาหารแยกประเภท (น้ำหนัก 0.0)'
          : 'Sub-sector revenue & store-count perspective inside Food & Beverage (neutral weight 0.0)',
    });
  }
  if (id === 'vital_births_deaths') {
    const links = resolveSourceLinks(id, spec.seriesCode, 'DOPA Civil Registry', 'Local ETL');
    return mergeTh({
      id,
      title: 'Thailand Registered Births & Deaths by Sex',
      subtitle: 'Annual live births & deaths by Male/Female and Natural Population Balance',
      ...spec,
      sourceName: 'DOPA Civil Registry / NSO Statistical Yearbook Thailand',
      sourceUrl: links[0]?.url,
      sourceLinkLabel: links[0]?.label,
      sourceLinks: links,
      frequency: 'Annual',
      origin: 'Local ETL',
      scoringRole:
        lang === 'th'
          ? 'บริบทโครงสร้างประชากรเพื่อติดตามการเพิ่ม/ลดตามธรรมชาติของประชากรไทย'
          : 'Structural demographic context tracking natural population growth/decline',
    });
  }
  if (id === 'vital_marriages_divorces') {
    const links = resolveSourceLinks(id, spec.seriesCode, 'DOPA Civil Registry', 'Local ETL');
    return mergeTh({
      id,
      title: 'Thailand Registered Marriages vs. Divorces',
      subtitle: 'Annual legal marriage & divorce registrations and Divorce-to-Marriage Ratio (%)',
      ...spec,
      sourceName: 'DOPA Civil Registry / NSO Statistical Yearbook Thailand',
      sourceUrl: links[0]?.url,
      sourceLinkLabel: links[0]?.label,
      sourceLinks: links,
      frequency: 'Annual',
      origin: 'Local ETL',
      scoringRole:
        lang === 'th'
          ? 'บริบทเชิงโครงสร้างด้านการก่อตั้งครัวเรือนและพฤติกรรมผู้บริโภค'
          : 'Structural consumer-household formation context',
    });
  }
  const links = resolveSourceLinks(id, spec.seriesCode, 'World Bank WDI', 'Cloud API');
  return mergeTh({
    id,
    title: 'Thailand Population Pyramid (Sex & 5-Year Age Groups)',
    subtitle: 'Demographic distribution across 17 five-year age cohorts (2000–2025)',
    ...spec,
    sourceName: 'World Bank WDI (UN Population Division)',
    sourceUrl: links[0]?.url,
    sourceLinkLabel: links[0]?.label,
    sourceLinks: links,
    frequency: 'Annual',
    origin: 'Cloud API',
    scoringRole:
      lang === 'th'
        ? 'บริบทเชิงโครงสร้างประชากรสำหรับวางแผนกำลังแรงงานและตลาดผู้บริโภคระยะยาว'
        : 'Structural demographic context for long-term workforce & consumer planning',
  });
}
