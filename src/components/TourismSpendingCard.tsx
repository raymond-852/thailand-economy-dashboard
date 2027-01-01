import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Cloud, Info, Maximize2 } from 'lucide-react';
import type { TourismAnalyticsData, TourismSpendingTrendData } from '../types';
import { downloadChartPng, downloadCsv } from '../utils/export';
import { useI18n, type Language } from '../i18n/I18nContext';
import { localizeOrigin } from '../i18n/ui';
import { ChartModalShell } from './ChartModalShell';

type SpendView = 'receipts' | 'perTrip' | 'perDay';
type DisplayMode = 'ranking' | 'trend';
type SpendFreq = 'annual' | 'quarterly';

interface TourismSpendingCardProps {
  data: NonNullable<TourismAnalyticsData['spending']>;
  onOpenDetail: () => void;
}

const TREND_PALETTE = ['#059669', '#2563eb', '#ea580c', '#7c3aed', '#0d9488', '#db2777'];

function getSpendTrend(
  data: NonNullable<TourismAnalyticsData['spending']>,
  freq: SpendFreq
): TourismSpendingTrendData | null {
  if (freq === 'annual' && data.annualTrend?.periods.length) return data.annualTrend;
  if (freq === 'quarterly' && data.quarterlyTrend?.periods.length) return data.quarterlyTrend;
  return data.annualTrend ?? data.quarterlyTrend ?? null;
}

function getTop6ForMode(
  data: NonNullable<TourismAnalyticsData['spending']>,
  trend: TourismSpendingTrendData | null,
  mode: SpendView
): string[] {
  if (!trend) return [];
  return [...data.items]
    .filter((it) => Boolean(trend.byNationality[it.nationality]))
    .sort((a, b) =>
      mode === 'receipts'
        ? b.totalReceiptsThbBn - a.totalReceiptsThbBn
        : mode === 'perTrip'
          ? b.avgSpendPerTripThb - a.avgSpendPerTripThb
          : b.avgSpendPerDayThb - a.avgSpendPerDayThb
    )
    .slice(0, 6)
    .map((it) => it.nationality);
}

function buildSpendOption(
  data: NonNullable<TourismAnalyticsData['spending']>,
  mode: SpendView,
  displayMode: DisplayMode,
  freq: SpendFreq,
  isCompact: boolean,
  lang: Language
): echarts.EChartsOption {
  const tr = displayMode === 'trend' ? getSpendTrend(data, freq) : null;

  if (displayMode === 'trend' && tr && tr.periods.length > 0) {
    const periods = tr.periods;
    const topNats = getTop6ForMode(data, tr, mode);
    const metricKey =
      mode === 'receipts'
        ? 'receiptsThbBn'
        : mode === 'perTrip'
          ? 'avgSpendPerTripThb'
          : 'avgSpendPerDayThb';
    const allLabel = lang === 'th' ? 'นักท่องเที่ยวต่างชาติทั้งหมด (เฉลี่ย)' : 'All Foreigners (Avg)';
    const isDense = periods.length > 18;

    const series: echarts.SeriesOption[] = topNats.map((nat, idx) => ({
      name: nat,
      type: 'line',
      smooth: 0.2,
      connectNulls: false,
      symbol: isDense ? 'none' : 'circle',
      symbolSize: isDense ? 4 : 6,
      lineStyle: { width: isDense ? 2 : 2.4, color: TREND_PALETTE[idx % TREND_PALETTE.length] },
      itemStyle: { color: TREND_PALETTE[idx % TREND_PALETTE.length] },
      emphasis: { focus: 'series' },
      data: tr.byNationality[nat]?.[metricKey] ?? [],
    }));

    if (mode !== 'receipts') {
      series.push({
        name: allLabel,
        type: 'line',
        smooth: 0.2,
        connectNulls: false,
        symbol: 'none',
        lineStyle: { width: 2, type: 'dashed', color: '#334155' },
        itemStyle: { color: '#334155' },
        emphasis: { focus: 'series' },
        data: tr.allForeigners[metricKey] ?? [],
      });
    }

    return {
      animationDuration: 350,
      grid: {
        top: isCompact ? 76 : 56,
        right: isCompact ? 14 : 24,
        bottom: 30,
        left: isCompact ? 50 : 64,
      },
      legend: {
        top: 0,
        type: 'scroll',
        selectedMode: true,
        itemWidth: 14,
        itemHeight: 8,
        textStyle: { color: '#334155', fontSize: isCompact ? 10 : 11, fontWeight: 500 },
      },
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: 'rgba(15, 23, 42, 0.96)',
        borderColor: 'rgba(148, 163, 184, 0.25)',
        textStyle: { color: '#f8fafc', fontSize: isCompact ? 11 : 12 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const first = arr[0] as { dataIndex?: number; axisValueLabel?: string } | undefined;
          const pIdx = first?.dataIndex ?? 0;
          const pLabel = first?.axisValueLabel ?? periods[pIdx] ?? '';
          const lines: string[] = [
            `<div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${pLabel}</div>`,
          ];
          if (mode === 'receipts') {
            const allRec = tr.allForeigners.receiptsThbBn[pIdx];
            if (allRec !== null && allRec !== undefined) {
              lines.push(
                `<div style="margin-bottom:4px;padding-bottom:4px;border-bottom:1px solid rgba(148,163,184,0.25);color:#cbd5e1">${lang === 'th' ? 'รายรับต่างชาติรวม:' : 'All Foreigners Total:'} <strong style="color:#34d399">฿${allRec.toFixed(1)} Bn</strong></div>`
              );
            }
          }
          for (const rawP of arr) {
            const p = rawP as { seriesName?: string; value?: number | null; color?: string };
            if (p.value === null || p.value === undefined) continue;
            const valStr =
              mode === 'receipts'
                ? `฿${Number(p.value).toFixed(1)} Bn`
                : `฿${Math.round(Number(p.value)).toLocaleString('en-US')}`;
            lines.push(
              `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;margin-top:2px"><span><span style="display:inline-block;width:8px;height:8px;border-radius:999px;background:${p.color ?? '#94a3b8'};margin-right:6px"></span>${p.seriesName}</span><strong>${valStr}</strong></div>`
            );
          }
          return lines.join('');
        },
      },
      xAxis: {
        type: 'category',
        data: periods,
        boundaryGap: false,
        axisLine: { lineStyle: { color: '#cbd5e1' } },
        axisLabel: {
          color: '#64748b',
          fontSize: isCompact ? 10 : 11,
          fontWeight: freq === 'annual' ? 600 : 500,
          interval: freq === 'annual' ? (isCompact ? 1 : 0) : isCompact ? 5 : 3,
        },
      },
      yAxis: {
        type: 'value',
        name:
          mode === 'receipts'
            ? lang === 'th'
              ? 'พันล้านบาท'
              : 'THB Bn'
            : mode === 'perTrip'
              ? lang === 'th'
                ? 'บาท/ทริป'
                : 'THB / Trip'
              : lang === 'th'
                ? 'บาท/วัน'
                : 'THB / Day',
        nameTextStyle: { color: '#64748b', fontSize: 10 },
        splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
        axisLabel: {
          color: '#64748b',
          fontSize: isCompact ? 10 : 11,
          formatter: (v: number) =>
            mode === 'receipts'
              ? `฿${Number(v.toFixed(0))}B`
              : v >= 1000
                ? `฿${Number((v / 1000).toFixed(v < 10000 ? 1 : 0))}k`
                : `฿${v}`,
        },
      },
      series,
    };
  }

  // Ranking horizontal bar chart (latest full year)
  const sorted = [...data.items].sort((a, b) =>
    mode === 'receipts'
      ? b.totalReceiptsThbBn - a.totalReceiptsThbBn
      : mode === 'perTrip'
        ? b.avgSpendPerTripThb - a.avgSpendPerTripThb
        : b.avgSpendPerDayThb - a.avgSpendPerDayThb
  );
  const items = sorted.slice(0, isCompact ? 12 : 15).reverse();

  return {
    animationDuration: 350,
    grid: {
      top: 20,
      right: isCompact ? 68 : 96,
      bottom: 24,
      left: isCompact ? 96 : 140,
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      confine: true,
      backgroundColor: 'rgba(15, 23, 42, 0.94)',
      borderColor: 'rgba(148, 163, 184, 0.2)',
      textStyle: { color: '#f8fafc', fontSize: isCompact ? 11 : 12 },
      formatter: (params: unknown) => {
        const p = (Array.isArray(params) ? params[0] : params) as { dataIndex?: number } | undefined;
        if (!p || p.dataIndex === undefined) return '';
        const it = items[p.dataIndex];
        if (!it) return '';
        return [
          `<div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${it.nationality} (${data.latestPeriod})</div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'รายรับรวม:' : 'Total Receipts:'}</span><strong>฿${it.totalReceiptsThbBn.toFixed(1)} Bn (${it.sharePct.toFixed(1)}%)</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'ค่าใช้จ่าย/ทริป:' : 'Avg Spend / Trip:'}</span><strong>฿${Math.round(it.avgSpendPerTripThb).toLocaleString('en-US')}</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'ค่าใช้จ่าย/วัน:' : 'Avg Spend / Day:'}</span><strong>฿${Math.round(it.avgSpendPerDayThb).toLocaleString('en-US')}</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'วันพักเฉลี่ย:' : 'Avg Stay:'}</span><strong>${it.avgLengthOfStayDays.toFixed(1)} ${lang === 'th' ? 'วัน' : 'days'}</strong></div>`,
        ].join('');
      },
    },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
      axisLabel: {
        color: '#64748b',
        fontSize: isCompact ? 10 : 11,
        formatter: (v: number) =>
          mode === 'receipts' ? `฿${v}B` : `฿${(v / 1000).toFixed(0)}k`,
      },
    },
    yAxis: {
      type: 'category',
      data: items.map((i) => i.nationality),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: '#334155', fontSize: isCompact ? 10 : 11, fontWeight: 500 },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 20,
        itemStyle: {
          color: mode === 'receipts' ? '#059669' : mode === 'perTrip' ? '#4f46e5' : '#d97706',
          borderRadius: [0, 6, 6, 0],
        },
        data: items.map((it) =>
          mode === 'receipts'
            ? it.totalReceiptsThbBn
            : mode === 'perTrip'
              ? it.avgSpendPerTripThb
              : it.avgSpendPerDayThb
        ),
        label: {
          show: true,
          position: 'right',
          color: '#0f172a',
          fontSize: isCompact ? 10 : 11,
          fontWeight: 600,
          formatter: (p: unknown) => {
            const idx = (p as { dataIndex?: number }).dataIndex ?? 0;
            const it = items[idx];
            if (!it) return '';
            if (mode === 'receipts') return `฿${it.totalReceiptsThbBn.toFixed(1)}B (${it.sharePct.toFixed(1)}%)`;
            if (mode === 'perTrip') return `฿${Math.round(it.avgSpendPerTripThb).toLocaleString('en-US')}`;
            return `฿${Math.round(it.avgSpendPerDayThb).toLocaleString('en-US')} (${it.avgLengthOfStayDays.toFixed(1)}d)`;
          },
        },
      },
    ],
  };
}

export const TourismSpendingCard: React.FC<TourismSpendingCardProps> = ({
  data,
  onOpenDetail,
}) => {
  const { lang, t } = useI18n();
  const [mode, setMode] = useState<SpendView>('receipts');
  const [displayMode, setDisplayMode] = useState<DisplayMode>('ranking');
  const [freq, setFreq] = useState<SpendFreq>('annual');
  const [expanded, setExpanded] = useState(false);
  const [modalMode, setModalMode] = useState<SpendView>('receipts');
  const [modalDisplayMode, setModalDisplayMode] = useState<DisplayMode>('ranking');
  const [modalFreq, setModalFreq] = useState<SpendFreq>('annual');
  const [isCompact, setIsCompact] = useState(false);
  const [modalCompact, setModalCompact] = useState(false);

  const chartElRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const modalElRef = useRef<HTMLDivElement | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);

  const activeTrend = getSpendTrend(data, freq);
  const hasTrend = Boolean(activeTrend && activeTrend.periods.length > 0);
  const trendRange =
    activeTrend && activeTrend.periods.length > 0
      ? `${activeTrend.periods[0]}–${activeTrend.periods[activeTrend.periods.length - 1]}`
      : data.latestPeriod;
  const topRev = data.items[0];
  const topTrip = [...data.items].sort((a, b) => b.avgSpendPerTripThb - a.avgSpendPerTripThb)[0];

  useEffect(() => {
    const el = chartElRef.current;
    if (!el) return;
    const chart = echarts.init(el);
    chartRef.current = chart;
    const ro = new ResizeObserver((entries) => {
      setIsCompact((entries[0]?.contentRect.width ?? 600) < 500);
      chart.resize();
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.setOption(buildSpendOption(data, mode, displayMode, freq, isCompact, lang), true);
  }, [data, mode, displayMode, freq, isCompact, lang]);

  useEffect(() => {
    if (!expanded) return;
    const el = modalElRef.current;
    if (!el) return;
    const chart = echarts.init(el);
    modalChartRef.current = chart;
    const ro = new ResizeObserver((entries) => {
      setModalCompact((entries[0]?.contentRect.width ?? 800) < 500);
      chart.resize();
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.dispose();
      modalChartRef.current = null;
    };
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;
    modalChartRef.current?.setOption(
      buildSpendOption(data, modalMode, modalDisplayMode, modalFreq, modalCompact, lang),
      true
    );
  }, [expanded, data, modalMode, modalDisplayMode, modalFreq, modalCompact, lang]);

  const title =
    lang === 'th'
      ? `รายรับและค่าใช้จ่ายนักท่องเที่ยวต่างชาติแยกตามสัญชาติ (${displayMode === 'trend' && hasTrend ? trendRange : data.latestPeriod})`
      : `Foreign Tourist Spending & Receipts by Nationality (${displayMode === 'trend' && hasTrend ? trendRange : data.latestPeriod})`;
  const subtitle =
    displayMode === 'trend' && hasTrend
      ? lang === 'th'
        ? `แนวโน้ม (${trendRange}) ของตลาดหลัก 6 อันดับแรกในแต่ละมิติ จาก กกท. (MOTS)`
        : `Official MOTS trend (${trendRange}) across the top 6 markets for the selected metric`
      : lang === 'th'
        ? 'รายรับท่องเที่ยวรวม (พันล้านบาท) ค่าใช้จ่ายเฉลี่ยต่อทริป ค่าใช้จ่ายต่อวัน และจำนวนวันพักเฉลี่ยจาก กกท. (MOTS)'
        : 'Official MOTS total tourism receipts (THB Bn), average spend per trip, spend per day, and length of stay across top markets';

  const renderToggle = (active: SpendView, onChange: (v: SpendView) => void) => (
    <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
      <button
        type="button"
        onClick={() => onChange('receipts')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'receipts' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'รายรับรวม (พันล้าน)' : 'Total Receipts'}
      </button>
      <button
        type="button"
        onClick={() => onChange('perTrip')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'perTrip' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'บาท/ทริป' : 'Spend / Trip'}
      </button>
      <button
        type="button"
        onClick={() => onChange('perDay')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'perDay' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'บาท/วัน' : 'Spend / Day'}
      </button>
    </div>
  );

  const renderDisplayToggle = (
    active: DisplayMode,
    onChange: (v: DisplayMode) => void,
    curFreq: SpendFreq,
    onFreqChange: (f: SpendFreq) => void
  ) => {
    if (!hasTrend) return null;
    return (
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100/90 p-1 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => onChange('ranking')}
            className={`rounded-lg px-2.5 py-0.5 transition-all ${
              active === 'ranking' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lang === 'th' ? 'จัดอันดับ' : 'Ranking'}
          </button>
          <button
            type="button"
            onClick={() => onChange('trend')}
            className={`rounded-lg px-2.5 py-0.5 transition-all ${
              active === 'trend' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lang === 'th' ? 'แนวโน้ม' : 'Trend'}
          </button>
        </div>
        {active === 'trend' && (
          <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100/90 p-1 text-[11px] font-semibold">
            {data.annualTrend?.periods.length ? (
              <button
                type="button"
                onClick={() => onFreqChange('annual')}
                className={`rounded-lg px-2.5 py-0.5 transition-all ${
                  curFreq === 'annual' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'th' ? 'รายปี' : 'Annual'}
              </button>
            ) : null}
            {data.quarterlyTrend?.periods.length ? (
              <button
                type="button"
                onClick={() => onFreqChange('quarterly')}
                className={`rounded-lg px-2.5 py-0.5 transition-all ${
                  curFreq === 'quarterly' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'th' ? 'รายไตรมาส' : 'Quarterly'}
              </button>
            ) : null}
          </div>
        )}
      </div>
    );
  };

  const handleDownloadCsv = (curMode: SpendView, curDisp: DisplayMode, curFreq: SpendFreq) => {
    const tr = getSpendTrend(data, curFreq);
    if (curDisp === 'trend' && tr && tr.periods.length > 0) {
      const topNats = getTop6ForMode(data, tr, curMode);
      const metricKey =
        curMode === 'receipts'
          ? 'receiptsThbBn'
          : curMode === 'perTrip'
            ? 'avgSpendPerTripThb'
            : 'avgSpendPerDayThb';
      const unitLbl = curMode === 'receipts' ? 'THB Bn' : 'THB';
      const rng = `${tr.periods[0]}-${tr.periods[tr.periods.length - 1]}`;
      downloadCsv(
        ['Period', `All Foreigners (${unitLbl})`, ...topNats.map((n) => `${n} (${unitLbl})`)],
        tr.periods.map((p, idx) => [
          p,
          tr.allForeigners[metricKey][idx] ?? null,
          ...topNats.map((n) => tr.byNationality[n]?.[metricKey]?.[idx] ?? null),
        ]),
        `Thailand Tourist Spending ${curFreq} ${curMode} (${rng})`
      );
      return;
    }
    downloadCsv(
      ['Nationality', 'Region', 'Arrivals', 'Total Receipts (THB Bn)', 'Share (%)', 'Avg Spend/Trip (THB)', 'Avg Spend/Day (THB)', 'Avg Stay (Days)'],
      data.items.map((it) => [
        it.nationality,
        it.region,
        it.arrivals,
        it.totalReceiptsThbBn,
        it.sharePct,
        it.avgSpendPerTripThb,
        it.avgSpendPerDayThb,
        it.avgLengthOfStayDays,
      ]),
      `Thailand Tourist Spending by Nationality ${data.latestPeriod}`
    );
  };

  return (
    <>
      <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5 lg:col-span-2">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <button
              type="button"
              onClick={onOpenDetail}
              className="group/title inline-flex items-center gap-1.5 text-left transition-colors hover:text-blue-600"
              title={t.methodologyTooltip}
            >
              <h3 className="text-base font-bold text-slate-900 group-hover/title:text-blue-600 group-hover/title:underline sm:text-lg">
                {title}
              </h3>
              <Info className="h-4 w-4 shrink-0 text-slate-400 group-hover/title:text-blue-600" />
            </button>
            <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {renderToggle(mode, setMode)}
            <button
              type="button"
              onClick={() => {
                setModalMode(mode);
                setModalDisplayMode(displayMode);
                setModalFreq(freq);
                setExpanded(true);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900"
              aria-label={t.enlargeChart}
              title={t.enlargeChart}
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {hasTrend && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            {renderDisplayToggle(displayMode, setDisplayMode, freq, setFreq)}
            {displayMode === 'trend' && (
              <span className="text-[11px] font-medium text-slate-500">
                {lang === 'th'
                  ? 'คลิกที่ชื่อประเทศในคำอธิบายกราฟเพื่อซ่อนหรือแยกดูเฉพาะตลาด'
                  : 'Tip: Click any legend item to hide or isolate markets'}
              </span>
            )}
          </div>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl bg-emerald-50/70 px-3 py-2">
            <div className="text-[11px] font-medium text-emerald-800">
              {lang === 'th' ? 'รายรับต่างชาติรวม' : 'Total Foreign Receipts'}
            </div>
            <div className="text-sm font-extrabold text-emerald-950">
              ฿{data.totalReceiptsThbBn.toLocaleString('en-US', { maximumFractionDigits: 1 })} Bn
            </div>
          </div>
          {topRev && (
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-500">
                {lang === 'th' ? 'ตลาดสร้างรายได้อันดับ 1' : '#1 Revenue Market'}
              </div>
              <div className="text-sm font-extrabold text-slate-900">
                {topRev.nationality}{' '}
                <span className="text-xs font-semibold text-emerald-700">(฿{topRev.totalReceiptsThbBn.toFixed(0)}B)</span>
              </div>
            </div>
          )}
          {topTrip && (
            <div className="rounded-xl bg-indigo-50/70 px-3 py-2">
              <div className="text-[11px] font-medium text-indigo-700">
                {lang === 'th' ? 'ใช้จ่ายต่อทริปสูงสุด' : 'Highest Spend / Trip'}
              </div>
              <div className="text-sm font-extrabold text-indigo-950">
                {topTrip.nationality}{' '}
                <span className="text-xs font-semibold text-indigo-600">
                  (฿{Math.round(topTrip.avgSpendPerTripThb).toLocaleString('en-US')})
                </span>
              </div>
            </div>
          )}
          <div className="rounded-xl bg-amber-50/70 px-3 py-2">
            <div className="text-[11px] font-medium text-amber-800">
              {lang === 'th' ? 'เฉลี่ยต่อวัน / วันพัก' : 'Avg Spend / Day & Stay'}
            </div>
            <div className="text-sm font-extrabold text-amber-950">
              ฿{Math.round(data.avgSpendPerDayThb).toLocaleString('en-US')}{' '}
              <span className="text-xs font-semibold text-amber-700">
                · {data.avgLengthOfStayDays.toFixed(1)}{lang === 'th' ? ' วัน' : 'd'}
              </span>
            </div>
          </div>
        </div>

        <div ref={chartElRef} className="mt-3 h-[360px] w-full sm:h-[420px]" />

        {displayMode === 'trend' && mode === 'perTrip' && (
          <div className="mt-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
            <span className="font-bold">
              {lang === 'th' ? 'หมายเหตุปี 2021 (โควิด-19): ' : '2021 COVID-19 Note: '}
            </span>
            {lang === 'th'
              ? 'ค่าใช้จ่าย/ทริปที่พุ่งสูง (~฿192,000) เกิดจาก 2 ปัจจัยตามหมายเหตุทางการของ กกท.: (1) วันพักเฉลี่ยเพิ่มจาก 9.3 วันเป็น 43.3 วัน (กักตัว ASQ/พำนักระยะยาว) แม้ค่าใช้จ่าย/วันจะลดลงกว่าครึ่งเหลือ ฿2,311 และ (2) รายรับปี 2021 (฿98.1 พันล้าน) รวมค่าใช้จ่ายของนักท่องเที่ยวที่เดินทางเข้ามาก่อนปี 2021 แต่ตัวหารนับเฉพาะผู้เดินทางเข้าใหม่ในปี 2021 (510,767 คน)'
              : 'The 2021 spike (~฿192k/trip) reflects two official MOTS COVID-era factors: (1) average stay jumped 4.7× from 9.3 to 43.3 days (14-day ASQ quarantine & long-stay visas), even though Spend/Day fell by half to ฿2,311; and (2) per MOTS’s 2021 footnote, receipts (฿98.1 Bn) include carry-over long-stay visitors who arrived before 2021, while the arrivals denominator counts only 2021 entries (510,767).'}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
            <Cloud className="h-3 w-3 text-slate-400" />
            {localizeOrigin('Cloud API', lang)} · {data.sourceName}
          </span>
          <span className="font-medium text-slate-600">
            {t.latestPrefix} {displayMode === 'trend' && hasTrend ? trendRange : data.latestPeriod}
          </span>
        </div>
      </article>

      <ChartModalShell
        open={expanded}
        title={title}
        subtitle={subtitle}
        onClose={() => setExpanded(false)}
        onOpenMethodology={onOpenDetail}
        onDownloadPng={() =>
          downloadChartPng(modalChartRef.current, `Thailand Tourist Spending ${modalMode} ${modalDisplayMode} ${modalFreq}`)
        }
        onDownloadCsv={() => handleDownloadCsv(modalMode, modalDisplayMode, modalFreq)}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {renderToggle(modalMode, setModalMode)}
          {renderDisplayToggle(modalDisplayMode, setModalDisplayMode, modalFreq, setModalFreq)}
        </div>
        <div ref={modalElRef} className="mt-3 h-[50vh] min-h-[380px] w-full sm:h-[58vh]" />
        {modalDisplayMode === 'trend' && modalMode === 'perTrip' && (
          <div className="mt-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
            <span className="font-bold">
              {lang === 'th' ? 'หมายเหตุปี 2021 (โควิด-19): ' : '2021 COVID-19 Note: '}
            </span>
            {lang === 'th'
              ? 'ค่าใช้จ่าย/ทริปที่พุ่งสูง (~฿192,000) เกิดจากวันพักเฉลี่ยเพิ่มจาก 9.3 เป็น 43.3 วัน และตามหมายเหตุ กกท. รายรับปี 2021 (฿98.1 พันล้าน) รวมค่าใช้จ่ายผู้พำนักระยะยาวที่เข้ามาก่อนปี 2021 ขณะที่ตัวหารนับเฉพาะผู้เข้าใหม่ในปี 2021 (510,767 คน)'
              : 'The 2021 spike (~฿192k/trip) reflects a 4.7× jump in average stay (9.3 → 43.3 days) plus MOTS’s official 2021 accounting note that receipts (฿98.1 Bn) include pre-2021 carry-over long-stay visitors while arrivals count only 2021 entries (510,767).'}
          </div>
        )}
      </ChartModalShell>
    </>
  );
};
