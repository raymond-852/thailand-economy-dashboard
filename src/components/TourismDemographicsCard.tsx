import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Cloud, Info, Maximize2 } from 'lucide-react';
import type { TourismAnalyticsData, TourismArrivalsTrendData } from '../types';
import { downloadChartPng, downloadCsv } from '../utils/export';
import { useI18n, type Language } from '../i18n/I18nContext';
import { localizeOrigin } from '../i18n/ui';
import { ChartModalShell } from './ChartModalShell';

type DemoView = 'nationality' | 'region';
type DisplayMode = 'ranking' | 'trend';
type TrendFreq = 'annual' | 'quarterly' | 'monthly';

interface TourismDemographicsCardProps {
  data: TourismAnalyticsData;
  onOpenDetail: () => void;
}

const REGION_COLORS: Record<string, string> = {
  'East Asia': '#0891b2',
  'South-East Asia': '#10b981',
  Europe: '#6366f1',
  'South Asia': '#f59e0b',
  'The Americas': '#ec4899',
  Oceania: '#0284c7',
  'Middle East': '#8b5cf6',
  Africa: '#64748b',
};

const NAT_PALETTE = ['#0891b2', '#10b981', '#f59e0b', '#6366f1', '#ec4899', '#0284c7'];

const REGION_TH: Record<string, string> = {
  'East Asia': 'เอเชียตะวันออก',
  'South-East Asia': 'เอเชียตะวันออกเฉียงใต้ (อาเซียน)',
  Europe: 'ยุโรป',
  'South Asia': 'เอเชียใต้',
  'The Americas': 'อเมริกา',
  Oceania: 'โอเชียเนีย',
  'Middle East': 'ตะวันออกกลาง',
  Africa: 'แอฟริกา',
};

function fmtArrivals(v: number, lang: Language): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}${lang === 'th' ? ' ล้าน' : 'M'}`;
  if (v >= 1_000) return `${Math.round(v / 1_000).toLocaleString('en-US')}K`;
  return v.toLocaleString('en-US');
}

function getArrivalsTrend(data: TourismAnalyticsData, freq: TrendFreq): TourismArrivalsTrendData | null {
  if (freq === 'annual' && data.annualTrend?.periods.length) return data.annualTrend;
  if (freq === 'quarterly' && data.quarterlyTrend?.periods.length) return data.quarterlyTrend;
  if (freq === 'monthly' && data.monthlyTrend?.periods.length) return data.monthlyTrend;
  return data.annualTrend ?? data.quarterlyTrend ?? data.monthlyTrend ?? null;
}

function buildOption(
  data: TourismAnalyticsData,
  mode: DemoView,
  displayMode: DisplayMode,
  freq: TrendFreq,
  isCompact: boolean,
  lang: Language
): echarts.EChartsOption {
  const tr = displayMode === 'trend' ? getArrivalsTrend(data, freq) : null;

  if (displayMode === 'trend' && tr && tr.periods.length > 0) {
    const periods = tr.periods;
    const isNat = mode === 'nationality';
    const isDense = periods.length > 20;
    const seriesList: echarts.SeriesOption[] = isNat
      ? data.byNationality
          .filter((n) => Boolean(tr.byNationality[n.name]))
          .slice(0, 6)
          .map((n, idx) => ({
            name: n.name,
            type: 'line',
            smooth: 0.2,
            connectNulls: false,
            symbol: isDense ? 'none' : 'circle',
            symbolSize: isDense ? 4 : 6,
            lineStyle: { width: isDense ? 2 : 2.4, color: NAT_PALETTE[idx % NAT_PALETTE.length] },
            itemStyle: { color: NAT_PALETTE[idx % NAT_PALETTE.length] },
            emphasis: { focus: 'series' },
            data: tr.byNationality[n.name] ?? [],
          }))
      : data.byRegion
          .filter((r) => Boolean(tr.byRegion[r.region]))
          .map((r) => ({
            name: lang === 'th' ? REGION_TH[r.region] ?? r.region : r.region,
            type: 'line',
            smooth: 0.2,
            connectNulls: false,
            symbol: isDense ? 'none' : 'circle',
            symbolSize: isDense ? 4 : 6,
            lineStyle: { width: isDense ? 2 : 2.4, color: REGION_COLORS[r.region] ?? '#0891b2' },
            itemStyle: { color: REGION_COLORS[r.region] ?? '#0891b2' },
            emphasis: { focus: 'series' },
            data: tr.byRegion[r.region] ?? [],
          }));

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
          const totVal = tr.total[pIdx];
          const lines: string[] = [
            `<div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${pLabel}</div>`,
          ];
          if (totVal !== null && totVal !== undefined) {
            lines.push(
              `<div style="margin-bottom:4px;padding-bottom:4px;border-bottom:1px solid rgba(148,163,184,0.25);color:#cbd5e1">${lang === 'th' ? 'นักท่องเที่ยวรวมทั้งหมด:' : 'All Foreigners Total:'} <strong style="color:#38bdf8">${totVal.toLocaleString('en-US')}</strong></div>`
            );
          }
          for (const rawP of arr) {
            const p = rawP as { seriesName?: string; value?: number | null; color?: string };
            if (p.value === null || p.value === undefined) continue;
            lines.push(
              `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;margin-top:2px"><span><span style="display:inline-block;width:8px;height:8px;border-radius:999px;background:${p.color ?? '#94a3b8'};margin-right:6px"></span>${p.seriesName}</span><strong>${Number(p.value).toLocaleString('en-US')}</strong></div>`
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
          interval:
            freq === 'annual'
              ? isCompact
                ? 1
                : 0
              : freq === 'quarterly'
                ? isCompact
                  ? 5
                  : 3
                : isCompact
                  ? 5
                  : 3,
        },
      },
      yAxis: {
        type: 'value',
        name: lang === 'th' ? 'จำนวนคน' : 'Arrivals',
        nameTextStyle: { color: '#64748b', fontSize: 10 },
        splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
        axisLabel: {
          color: '#64748b',
          fontSize: isCompact ? 10 : 11,
          formatter: (v: number) =>
            v >= 1_000_000
              ? `${Number((v / 1_000_000).toFixed(v < 10_000_000 ? 1 : 0))}M`
              : v >= 1_000
                ? `${Math.round(v / 1_000)}K`
                : `${v}`,
        },
      },
      series: seriesList,
    };
  }

  if (mode === 'nationality') {
    const items = [...data.byNationality.slice(0, isCompact ? 12 : 15)].reverse();
    return {
      animationDuration: 350,
      grid: {
        top: 20,
        right: isCompact ? 62 : 90,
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
          const yoyStr =
            it.yoyPct === null
              ? 'N/A'
              : `${it.yoyPct >= 0 ? '+' : ''}${it.yoyPct.toFixed(1)}% YoY`;
          return [
            `<div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${it.name} (${data.arrivalsPeriod})</div>`,
            `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'นักท่องเที่ยว:' : 'Arrivals:'}</span><strong>${it.arrivals.toLocaleString('en-US')}</strong></div>`,
            `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'สัดส่วน:' : 'Share:'}</span><strong>${it.sharePct.toFixed(1)}%</strong></div>`,
            `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">YoY:</span><strong style="color:${(it.yoyPct ?? 0) >= 0 ? '#34d399' : '#fb7185'}">${yoyStr}</strong></div>`,
          ].join('');
        },
      },
      xAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
        axisLabel: {
          color: '#64748b',
          fontSize: isCompact ? 10 : 11,
          formatter: (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : `${(v / 1_000).toFixed(0)}K`),
        },
      },
      yAxis: {
        type: 'category',
        data: items.map((i) => i.name),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: '#334155', fontSize: isCompact ? 10 : 11, fontWeight: 500 },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 20,
          data: items.map((it) => ({
            value: it.arrivals,
            itemStyle: {
              color: REGION_COLORS[it.region] ?? '#0891b2',
              borderRadius: [0, 6, 6, 0],
            },
          })),
          label: {
            show: true,
            position: 'right',
            color: '#0f172a',
            fontSize: isCompact ? 10 : 11,
            fontWeight: 600,
            formatter: (p: unknown) => {
              const idx = (p as { dataIndex?: number }).dataIndex ?? 0;
              const it = items[idx];
              return it ? `${fmtArrivals(it.arrivals, lang)} (${it.sharePct.toFixed(1)}%)` : '';
            },
          },
        },
      ],
    };
  }

  const items = [...data.byRegion].reverse();
  return {
    animationDuration: 350,
    grid: {
      top: 20,
      right: isCompact ? 72 : 105,
      bottom: 24,
      left: isCompact ? 115 : 165,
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
        const regName = lang === 'th' ? REGION_TH[it.region] ?? it.region : it.region;
        const yoyStr =
          it.yoyPct === null ? 'N/A' : `${it.yoyPct >= 0 ? '+' : ''}${it.yoyPct.toFixed(1)}% YoY`;
        return [
          `<div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${regName}</div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'นักท่องเที่ยว:' : 'Arrivals:'}</span><strong>${it.arrivals.toLocaleString('en-US')}</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'สัดส่วน:' : 'Share:'}</span><strong>${it.sharePct.toFixed(1)}%</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">YoY:</span><strong style="color:${(it.yoyPct ?? 0) >= 0 ? '#34d399' : '#fb7185'}">${yoyStr}</strong></div>`,
        ].join('');
      },
    },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
      axisLabel: {
        color: '#64748b',
        fontSize: isCompact ? 10 : 11,
        formatter: (v: number) => `${(v / 1_000_000).toFixed(1)}M`,
      },
    },
    yAxis: {
      type: 'category',
      data: items.map((i) => (lang === 'th' ? REGION_TH[i.region] ?? i.region : i.region)),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: '#334155', fontSize: isCompact ? 10 : 11, fontWeight: 600 },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 24,
        data: items.map((it) => ({
          value: it.arrivals,
          itemStyle: { color: REGION_COLORS[it.region] ?? '#0891b2', borderRadius: [0, 6, 6, 0] },
        })),
        label: {
          show: true,
          position: 'right',
          color: '#0f172a',
          fontSize: isCompact ? 10 : 11,
          fontWeight: 600,
          formatter: (p: unknown) => {
            const idx = (p as { dataIndex?: number }).dataIndex ?? 0;
            const it = items[idx];
            return it ? `${fmtArrivals(it.arrivals, lang)} (${it.sharePct.toFixed(1)}%)` : '';
          },
        },
      },
    ],
  };
}

export const TourismDemographicsCard: React.FC<TourismDemographicsCardProps> = ({
  data,
  onOpenDetail,
}) => {
  const { lang, t } = useI18n();
  const [mode, setMode] = useState<DemoView>('nationality');
  const [displayMode, setDisplayMode] = useState<DisplayMode>('ranking');
  const [freq, setFreq] = useState<TrendFreq>('annual');
  const [expanded, setExpanded] = useState(false);
  const [modalMode, setModalMode] = useState<DemoView>('nationality');
  const [modalDisplayMode, setModalDisplayMode] = useState<DisplayMode>('ranking');
  const [modalFreq, setModalFreq] = useState<TrendFreq>('annual');
  const [isCompact, setIsCompact] = useState(false);
  const [modalCompact, setModalCompact] = useState(false);

  const chartElRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const modalElRef = useRef<HTMLDivElement | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);

  const activeTrend = getArrivalsTrend(data, freq);
  const hasTrend = Boolean(activeTrend && activeTrend.periods.length > 0);
  const trendRange =
    activeTrend && activeTrend.periods.length > 0
      ? `${activeTrend.periods[0]}–${activeTrend.periods[activeTrend.periods.length - 1]}`
      : data.arrivalsPeriod;
  const topNat = data.byNationality[0];
  const secondNat = data.byNationality[1];
  const topReg = data.byRegion[0];

  useEffect(() => {
    const el = chartElRef.current;
    if (!el) return;
    const chart = echarts.init(el);
    chartRef.current = chart;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 600;
      setIsCompact(w < 500);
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
    if (!chartRef.current) return;
    chartRef.current.setOption(buildOption(data, mode, displayMode, freq, isCompact, lang), true);
  }, [data, mode, displayMode, freq, isCompact, lang]);

  useEffect(() => {
    if (!expanded) return;
    const el = modalElRef.current;
    if (!el) return;
    const chart = echarts.init(el);
    modalChartRef.current = chart;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 800;
      setModalCompact(w < 500);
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
    if (!expanded || !modalChartRef.current) return;
    modalChartRef.current.setOption(
      buildOption(data, modalMode, modalDisplayMode, modalFreq, modalCompact, lang),
      true
    );
  }, [expanded, data, modalMode, modalDisplayMode, modalFreq, modalCompact, lang]);

  const handleDownloadCsv = (curMode: DemoView, curDisp: DisplayMode, curFreq: TrendFreq) => {
    const tr = getArrivalsTrend(data, curFreq);
    if (curDisp === 'trend' && tr && tr.periods.length > 0) {
      const rng = `${tr.periods[0]}-${tr.periods[tr.periods.length - 1]}`;
      if (curMode === 'region') {
        const regs = data.byRegion.filter((r) => Boolean(tr.byRegion[r.region])).map((r) => r.region);
        downloadCsv(
          ['Period', 'All Foreigners', ...regs],
          tr.periods.map((p, idx) => [p, tr.total[idx] ?? null, ...regs.map((r) => tr.byRegion[r]?.[idx] ?? null)]),
          `Thailand Arrivals ${curFreq} by Region (${rng})`
        );
        return;
      }
      const nats = data.byNationality.filter((n) => Boolean(tr.byNationality[n.name])).slice(0, 6).map((n) => n.name);
      downloadCsv(
        ['Period', 'All Foreigners', ...nats],
        tr.periods.map((p, idx) => [p, tr.total[idx] ?? null, ...nats.map((n) => tr.byNationality[n]?.[idx] ?? null)]),
        `Thailand Arrivals ${curFreq} by Nationality (${rng})`
      );
      return;
    }
    if (curMode === 'region') {
      downloadCsv(
        ['Region', `Arrivals (${data.arrivalsPeriod})`, 'Share (%)', 'YoY (%)'],
        data.byRegion.map((r) => [r.region, r.arrivals, r.sharePct, r.yoyPct]),
        `Thailand Tourist Arrivals by Region ${data.arrivalsPeriod}`
      );
      return;
    }
    downloadCsv(
      ['Nationality', 'Region', `Arrivals (${data.arrivalsPeriod})`, 'Share (%)', 'YoY (%)'],
      data.byNationality.map((n) => [n.name, n.region, n.arrivals, n.sharePct, n.yoyPct]),
      `Thailand Tourist Arrivals by Nationality ${data.arrivalsPeriod}`
    );
  };

  const title =
    lang === 'th'
      ? `นักท่องเที่ยวต่างชาติแยกตามสัญชาติและภูมิภาค (${displayMode === 'trend' && hasTrend ? trendRange : data.arrivalsPeriod})`
      : `Foreign Tourist Arrivals by Nationality & Region (${displayMode === 'trend' && hasTrend ? trendRange : data.arrivalsPeriod})`;
  const subtitle =
    displayMode === 'trend' && hasTrend
      ? lang === 'th'
        ? `แนวโน้ม (${trendRange}) จาก กกท. (MOTS) แยก 6 สัญชาติหลัก และ 8 ภูมิภาคโลก`
        : `Official MOTS Thailand arrivals trend (${trendRange}) across top 6 nationalities and all 8 world regions`
      : lang === 'th'
        ? 'ข้อมูลทางการจากกระทรวงการท่องเที่ยวและกีฬา (กกท.) แยกสัญชาติหลัก 18 ประเทศ และ 8 ภูมิภาคโลก'
        : 'Official MOTS Thailand international visitor breakdown across top 18 nationalities and 8 world regions';

  const renderToggle = (active: DemoView, onChange: (v: DemoView) => void) => (
    <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
      <button
        type="button"
        onClick={() => onChange('nationality')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'nationality' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'สัญชาติ' : 'Nationality'}
      </button>
      <button
        type="button"
        onClick={() => onChange('region')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'region' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'ภูมิภาค' : 'Region'}
      </button>
    </div>
  );

  const renderDisplayToggle = (
    active: DisplayMode,
    onChange: (v: DisplayMode) => void,
    curFreq: TrendFreq,
    onFreqChange: (f: TrendFreq) => void
  ) => {
    if (!hasTrend) return null;
    return (
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100/90 p-1 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => onChange('ranking')}
            className={`rounded-lg px-2.5 py-0.5 transition-all ${
              active === 'ranking' ? 'bg-white text-cyan-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lang === 'th' ? 'จัดอันดับ' : 'Ranking'}
          </button>
          <button
            type="button"
            onClick={() => onChange('trend')}
            className={`rounded-lg px-2.5 py-0.5 transition-all ${
              active === 'trend' ? 'bg-white text-cyan-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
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
            {data.monthlyTrend?.periods.length ? (
              <button
                type="button"
                onClick={() => onFreqChange('monthly')}
                className={`rounded-lg px-2.5 py-0.5 transition-all ${
                  curFreq === 'monthly' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'th' ? 'รายเดือน' : 'Monthly'}
              </button>
            ) : null}
          </div>
        )}
      </div>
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
                  ? 'คลิกที่ชื่อตลาดในคำอธิบายกราฟเพื่อซ่อนหรือแยกดูเฉพาะกลุ่ม'
                  : 'Tip: Click any legend item to hide or isolate markets'}
              </span>
            )}
          </div>
        )}

        {/* 4 Summary KPI Tiles */}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl bg-cyan-50/70 px-3 py-2">
            <div className="text-[11px] font-medium text-cyan-800">
              {lang === 'th' ? `นักท่องเที่ยวสะสม (${data.arrivalsPeriod})` : `Total Arrivals (${data.arrivalsPeriod})`}
            </div>
            <div className="text-sm font-extrabold text-cyan-950">
              {fmtArrivals(data.totalArrivals, lang)}
              {data.totalArrivalsYoyPct !== null && (
                <span className={`ml-1.5 text-xs font-bold ${data.totalArrivalsYoyPct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {data.totalArrivalsYoyPct >= 0 ? '+' : ''}
                  {data.totalArrivalsYoyPct.toFixed(1)}%
                </span>
              )}
            </div>
          </div>
          {topNat && (
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-500">
                {lang === 'th' ? 'ตลาดอันดับ 1' : '#1 Source Market'}
              </div>
              <div className="text-sm font-extrabold text-slate-900">
                {topNat.name}{' '}
                <span className="text-xs font-semibold text-cyan-700">({topNat.sharePct.toFixed(1)}%)</span>
              </div>
            </div>
          )}
          {secondNat && (
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-500">
                {lang === 'th' ? 'ตลาดอันดับ 2' : '#2 Source Market'}
              </div>
              <div className="text-sm font-extrabold text-slate-900">
                {secondNat.name}{' '}
                <span className="text-xs font-semibold text-emerald-700">({secondNat.sharePct.toFixed(1)}%)</span>
              </div>
            </div>
          )}
          {topReg && (
            <div className="rounded-xl bg-indigo-50/70 px-3 py-2">
              <div className="text-[11px] font-medium text-indigo-700">
                {lang === 'th' ? 'ภูมิภาคหลักอันดับ 1' : 'Top Region'}
              </div>
              <div className="truncate text-sm font-extrabold text-indigo-950">
                {lang === 'th' ? REGION_TH[topReg.region] ?? topReg.region : topReg.region}{' '}
                <span className="text-xs font-semibold text-indigo-600">({topReg.sharePct.toFixed(1)}%)</span>
              </div>
            </div>
          )}
        </div>

        <div ref={chartElRef} className="mt-3 h-[360px] w-full sm:h-[420px]" />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
            <Cloud className="h-3 w-3 text-slate-400" />
            {localizeOrigin(data.origin, lang)} · {data.arrivalsSourceName}
          </span>
          <span className="font-medium text-slate-600">
            {t.latestPrefix} {displayMode === 'trend' && hasTrend ? trendRange : data.arrivalsPeriod}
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
          downloadChartPng(modalChartRef.current, `Thailand Tourism ${modalMode} ${modalDisplayMode} ${modalFreq}`)
        }
        onDownloadCsv={() => handleDownloadCsv(modalMode, modalDisplayMode, modalFreq)}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {renderToggle(modalMode, setModalMode)}
          {renderDisplayToggle(modalDisplayMode, setModalDisplayMode, modalFreq, setModalFreq)}
        </div>
        <div ref={modalElRef} className="mt-3 h-[50vh] min-h-[380px] w-full sm:h-[58vh]" />
      </ChartModalShell>
    </>
  );
};
