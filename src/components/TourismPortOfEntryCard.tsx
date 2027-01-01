import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { HardDrive, Info, Maximize2 } from 'lucide-react';
import type { TourismPortsData, TourismPortTrendSeries } from '../types';
import { downloadChartPng, downloadCsv } from '../utils/export';
import { useI18n, type Language } from '../i18n/I18nContext';
import { ChartModalShell } from './ChartModalShell';

type PortView = 'airports' | 'yoy' | 'trend' | 'land_sea';
type TrendFreq = 'annual' | 'quarterly' | 'monthly';

interface TourismPortOfEntryCardProps {
  data?: TourismPortsData | null;
  onOpenDetail: () => void;
}

const AIRPORT_TH: Record<string, string> = {
  BKK: 'สุวรรณภูมิ (BKK)',
  DMK: 'ดอนเมือง (DMK)',
  HKT: 'ภูเก็ต (HKT)',
  CNX: 'เชียงใหม่ (CNX)',
  HDY: 'หาดใหญ่ (HDY)',
  CEI: 'แม่ฟ้าหลวง เชียงราย (CEI)',
};

const AIRPORT_COLORS: Record<string, string> = {
  BKK: '#0891b2',
  DMK: '#0284c7',
  HKT: '#10b981',
  CNX: '#6366f1',
  HDY: '#f59e0b',
  CEI: '#ec4899',
};

function fmtPassengers(v: number, lang: Language): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}${lang === 'th' ? ' ล้าน' : 'M'}`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return v.toLocaleString('en-US');
}

function getTrendSeries(data: TourismPortsData, freq: TrendFreq): TourismPortTrendSeries | null {
  if (freq === 'monthly' && data.monthlyTrend?.periods.length) return data.monthlyTrend;
  if (freq === 'quarterly' && data.quarterlyTrend?.periods.length) return data.quarterlyTrend;
  if (data.annualTrend?.periods.length) return data.annualTrend;
  return data.quarterlyTrend ?? data.monthlyTrend ?? null;
}

function buildPortOption(
  data: TourismPortsData,
  mode: PortView,
  freq: TrendFreq,
  isCompact: boolean,
  lang: Language
): echarts.EChartsOption {
  const ts = mode === 'trend' ? getTrendSeries(data, freq) : null;
  if (mode === 'trend' && ts && ts.periods.length >= 2) {
    const isDense = ts.periods.length > 20;
    const series: echarts.SeriesOption[] = data.airports
      .filter((a) => Boolean(ts.byAirport[a.code]))
      .map((a) => ({
        name: lang === 'th' ? AIRPORT_TH[a.code] ?? `${a.name} (${a.code})` : `${a.name} (${a.code})`,
        type: 'line',
        smooth: 0.2,
        connectNulls: false,
        symbol: isDense ? 'none' : 'circle',
        symbolSize: isDense ? 4 : 6,
        lineStyle: { width: isDense ? 2 : 2.4, color: AIRPORT_COLORS[a.code] ?? '#64748b' },
        itemStyle: { color: AIRPORT_COLORS[a.code] ?? '#64748b' },
        emphasis: { focus: 'series' },
        data: ts.byAirport[a.code] ?? [],
      }));

    return {
      animationDuration: 350,
      grid: { top: isCompact ? 76 : 56, right: isCompact ? 16 : 24, bottom: 28, left: isCompact ? 50 : 64 },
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
          const pLabel = first?.axisValueLabel ?? ts.periods[pIdx] ?? '';
          const totVal = ts.total[pIdx];
          const lines: string[] = [
            `<div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${pLabel}</div>`,
          ];
          if (totVal !== null && totVal !== undefined) {
            lines.push(
              `<div style="margin-bottom:4px;padding-bottom:4px;border-bottom:1px solid rgba(148,163,184,0.25);color:#cbd5e1">${lang === 'th' ? 'รวม 6 สนามบิน AOT:' : 'Total AOT 6 Airports:'} <strong style="color:#38bdf8">${totVal.toLocaleString('en-US')}</strong></div>`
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
        data: ts.periods,
        boundaryGap: false,
        axisLine: { lineStyle: { color: '#cbd5e1' } },
        axisLabel: {
          color: '#475569',
          fontSize: isCompact ? 10 : 11,
          fontWeight: freq === 'annual' ? 600 : 500,
          interval: freq === 'monthly' ? (isCompact ? 17 : 11) : freq === 'quarterly' ? (isCompact ? 5 : 3) : 0,
        },
      },
      yAxis: {
        type: 'value',
        name: lang === 'th' ? 'ผู้โดยสาร' : 'Passengers',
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
      series,
    };
  }

  if (mode === 'yoy') {
    const items = [...data.airports]
      .filter((a) => a.yoyPct !== null && a.arrivals >= 100_000)
      .sort((a, b) => (b.yoyPct ?? 0) - (a.yoyPct ?? 0))
      .reverse();
    return {
      animationDuration: 350,
      grid: { top: 20, right: isCompact ? 58 : 74, bottom: 24, left: isCompact ? 115 : 175 },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        confine: true,
        backgroundColor: 'rgba(15, 23, 42, 0.94)',
        textStyle: { color: '#f8fafc', fontSize: isCompact ? 11 : 12 },
        formatter: (params: unknown) => {
          const p = (Array.isArray(params) ? params[0] : params) as { dataIndex?: number } | undefined;
          if (!p || p.dataIndex === undefined) return '';
          const it = items[p.dataIndex];
          if (!it) return '';
          const label = lang === 'th' ? AIRPORT_TH[it.code] ?? `${it.name} (${it.code})` : `${it.name} (${it.code})`;
          return [
            `<div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${label} (${data.latestPeriod})</div>`,
            `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'เติบโต YoY:' : 'YoY Growth:'}</span><strong style="color:#34d399">+${(it.yoyPct ?? 0).toFixed(2)}%</strong></div>`,
            `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'ผู้โดยสารระหว่างประเทศ:' : 'Intl. Passengers:'}</span><strong>${it.arrivals.toLocaleString('en-US')}</strong></div>`,
          ].join('');
        },
      },
      xAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
        axisLabel: { color: '#64748b', fontSize: isCompact ? 10 : 11, formatter: '+{value}%' },
      },
      yAxis: {
        type: 'category',
        data: items.map((a) => (lang === 'th' ? AIRPORT_TH[a.code] ?? `${a.name} (${a.code})` : `${a.name} (${a.code})`)),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: '#334155', fontSize: isCompact ? 10 : 11, fontWeight: 500 },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 24,
          itemStyle: { color: '#10b981', borderRadius: [0, 6, 6, 0] },
          data: items.map((a) => a.yoyPct),
          label: {
            show: true,
            position: 'right',
            color: '#065f46',
            fontSize: isCompact ? 10 : 11,
            fontWeight: 700,
            formatter: (p: unknown) => {
              const v = (p as { value?: number }).value ?? 0;
              return `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
            },
          },
        },
      ],
    };
  }

  const rows =
    mode === 'land_sea'
      ? [
          ...data.landBorders.map((l) => ({
            label: l.borderCountry ? `${l.name} (${l.borderCountry})` : l.name,
            arrivals: l.arrivals,
            sharePct: l.sharePct,
            yoyPct: l.yoyPct,
            color: '#10b981',
          })),
          ...data.seaports.map((s) => ({
            label: `${s.name} (Sea)`,
            arrivals: s.arrivals,
            sharePct: s.sharePct,
            yoyPct: s.yoyPct,
            color: '#6366f1',
          })),
        ]
      : data.airports.map((a) => ({
          label: lang === 'th' ? AIRPORT_TH[a.code] ?? `${a.name} (${a.code})` : `${a.name} (${a.code})`,
          arrivals: a.arrivals,
          sharePct: a.sharePct,
          yoyPct: a.yoyPct,
          color: AIRPORT_COLORS[a.code] ?? '#6366f1',
        }));

  const ordered = [...rows].reverse();
  return {
    animationDuration: 350,
    grid: { top: 20, right: isCompact ? 76 : 110, bottom: 24, left: isCompact ? 120 : 195 },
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
        const r = ordered[p.dataIndex];
        if (!r) return '';
        const yoyStr =
          r.yoyPct === null
            ? 'N/A'
            : r.yoyPct > 500
              ? `+${Math.round(r.yoyPct).toLocaleString('en-US')}% (reopening base)`
              : `${r.yoyPct >= 0 ? '+' : ''}${r.yoyPct.toFixed(2)}% YoY`;
        return [
          `<div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${r.label} (${data.latestPeriod})</div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'ผู้โดยสารระหว่างประเทศ:' : 'Intl. Passengers:'}</span><strong>${r.arrivals.toLocaleString('en-US')}</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'สัดส่วน AOT:' : 'AOT Share:'}</span><strong>${r.sharePct.toFixed(1)}%</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">YoY:</span><strong style="color:${(r.yoyPct ?? 0) >= 0 ? '#34d399' : '#fb7185'}">${yoyStr}</strong></div>`,
        ].join('');
      },
    },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
      axisLabel: {
        color: '#64748b',
        fontSize: isCompact ? 10 : 11,
        formatter: (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(0)}M` : `${(v / 1_000).toFixed(0)}K`),
      },
    },
    yAxis: {
      type: 'category',
      data: ordered.map((r) => r.label),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: '#334155', fontSize: isCompact ? 10 : 11, fontWeight: 500 },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 24,
        data: ordered.map((r) => ({
          value: r.arrivals,
          itemStyle: { color: r.color, borderRadius: [0, 6, 6, 0] },
        })),
        label: {
          show: true,
          position: 'right',
          color: '#0f172a',
          fontSize: isCompact ? 10 : 11,
          fontWeight: 600,
          formatter: (p: unknown) => {
            const idx = (p as { dataIndex?: number }).dataIndex ?? 0;
            const r = ordered[idx];
            return r ? `${fmtPassengers(r.arrivals, lang)} (${r.sharePct.toFixed(1)}%)` : '';
          },
        },
      },
    ],
  };
}

export const TourismPortOfEntryCard: React.FC<TourismPortOfEntryCardProps> = ({
  data,
  onOpenDetail,
}) => {
  const { lang, t } = useI18n();
  const [mode, setMode] = useState<PortView>('airports');
  const [freq, setFreq] = useState<TrendFreq>('annual');
  const [expanded, setExpanded] = useState(false);
  const [modalMode, setModalMode] = useState<PortView>('airports');
  const [modalFreq, setModalFreq] = useState<TrendFreq>('annual');
  const [isCompact, setIsCompact] = useState(false);
  const [modalCompact, setModalCompact] = useState(false);

  const chartElRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const modalElRef = useRef<HTMLDivElement | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!data) return;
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
  }, [data]);

  useEffect(() => {
    if (!data) return;
    chartRef.current?.setOption(buildPortOption(data, mode, freq, isCompact, lang), true);
  }, [data, mode, freq, isCompact, lang]);

  useEffect(() => {
    if (!expanded || !data) return;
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
  }, [expanded, data]);

  useEffect(() => {
    if (!expanded || !data) return;
    modalChartRef.current?.setOption(buildPortOption(data, modalMode, modalFreq, modalCompact, lang), true);
  }, [expanded, data, modalMode, modalFreq, modalCompact, lang]);

  if (!data || data.airports.length === 0) return null;

  const hasLandSea = data.landBorders.length > 0 || data.seaports.length > 0;
  const hasTrend = Boolean(
    (data.annualTrend && data.annualTrend.periods.length >= 2) ||
      (data.quarterlyTrend && data.quarterlyTrend.periods.length >= 2) ||
      (data.monthlyTrend && data.monthlyTrend.periods.length >= 2)
  );
  const activeTrend = mode === 'trend' ? getTrendSeries(data, freq) : null;
  const trendRange =
    activeTrend && activeTrend.periods.length >= 2
      ? `${activeTrend.periods[0]}–${activeTrend.periods[activeTrend.periods.length - 1]}`
      : data.latestPeriod;

  const totalAir = data.airports.reduce((acc, a) => acc + a.arrivals, 0);
  const topAirport = data.airports[0];
  const fastestMajor = [...data.airports]
    .filter((a) => a.arrivals >= 100_000 && a.yoyPct !== null)
    .sort((a, b) => (b.yoyPct ?? 0) - (a.yoyPct ?? 0))[0];

  const title =
    lang === 'th'
      ? `ผู้โดยสารระหว่างประเทศแยกตามสนามบินหลัก (AOT 6 แห่ง · ${mode === 'trend' ? trendRange : data.latestPeriod})`
      : `International Airport Passenger Traffic (AOT 6 Airports · ${mode === 'trend' ? trendRange : data.latestPeriod})`;
  const subtitle =
    lang === 'th'
      ? 'ปริมาณผู้โดยสารระหว่างประเทศ (ขาเข้า+ขาออก) จาก บมจ. ท่าอากาศยานไทย (AOT): สุวรรณภูมิ (BKK), ดอนเมือง (DMK), ภูเก็ต (HKT), เชียงใหม่ (CNX), หาดใหญ่ (HDY) และเชียงราย (CEI)'
      : 'Official Airports of Thailand (AOT) international passenger movements across BKK, DMK, HKT, CNX, HDY & CEI';

  const renderToggle = (active: PortView, onChange: (v: PortView) => void) => (
    <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
      <button
        type="button"
        onClick={() => onChange('airports')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'airports' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'ปริมาณผู้โดยสาร' : 'Passenger Volume'}
      </button>
      <button
        type="button"
        onClick={() => onChange('yoy')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'yoy' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'เติบโต YoY %' : 'YoY % Growth'}
      </button>
      {hasTrend && (
        <button
          type="button"
          onClick={() => onChange('trend')}
          className={`rounded-lg px-2.5 py-1 transition-all ${active === 'trend' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
        >
          {lang === 'th' ? 'แนวโน้ม' : 'Trend'}
        </button>
      )}
      {hasLandSea && (
        <button
          type="button"
          onClick={() => onChange('land_sea')}
          className={`rounded-lg px-2.5 py-1 transition-all ${active === 'land_sea' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
        >
          {lang === 'th' ? 'ด่านบกและท่าเรือ' : 'Land & Sea'}
        </button>
      )}
    </div>
  );

  const renderFreqToggle = (activeFreq: TrendFreq, onChange: (f: TrendFreq) => void) => (
    <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100/90 p-1 text-[11px] font-semibold">
      {data.annualTrend && data.annualTrend.periods.length >= 2 && (
        <button
          type="button"
          onClick={() => onChange('annual')}
          className={`rounded-lg px-2.5 py-0.5 transition-all ${
            activeFreq === 'annual' ? 'bg-white text-cyan-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {lang === 'th' ? 'รายปี' : 'Annual'}
        </button>
      )}
      {data.quarterlyTrend && data.quarterlyTrend.periods.length >= 2 && (
        <button
          type="button"
          onClick={() => onChange('quarterly')}
          className={`rounded-lg px-2.5 py-0.5 transition-all ${
            activeFreq === 'quarterly' ? 'bg-white text-cyan-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {lang === 'th' ? 'รายไตรมาส' : 'Quarterly'}
        </button>
      )}
      {data.monthlyTrend && data.monthlyTrend.periods.length >= 2 && (
        <button
          type="button"
          onClick={() => onChange('monthly')}
          className={`rounded-lg px-2.5 py-0.5 transition-all ${
            activeFreq === 'monthly' ? 'bg-white text-cyan-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {lang === 'th' ? 'รายเดือน' : 'Monthly'}
        </button>
      )}
    </div>
  );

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

        {mode === 'trend' && hasTrend && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            {renderFreqToggle(freq, setFreq)}
            <span className="text-[11px] font-medium text-slate-500">
              {lang === 'th'
                ? 'คลิกที่ชื่อสนามบินในคำอธิบายกราฟเพื่อซ่อนหรือแยกดูเฉพาะแห่ง'
                : 'Tip: Click any legend item to hide or isolate airports'}
            </span>
          </div>
        )}

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-xl bg-cyan-50/70 px-3 py-2">
            <div className="text-[11px] font-medium text-cyan-800">
              {lang === 'th' ? `รวม 6 สนามบิน AOT (${data.latestPeriod})` : `Total AOT 6 Airports (${data.latestPeriod})`}
            </div>
            <div className="text-sm font-extrabold text-cyan-950">
              {fmtPassengers(totalAir, lang)}{' '}
              <span className="text-xs font-bold text-emerald-600">+5.5% YoY</span>
            </div>
          </div>
          {topAirport && (
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-500">
                {lang === 'th' ? 'ประตูหลักอันดับ 1' : '#1 Air Gateway'}
              </div>
              <div className="text-sm font-extrabold text-slate-900">
                {lang === 'th' ? AIRPORT_TH[topAirport.code] ?? topAirport.name : `${topAirport.name} (${topAirport.code})`}{' '}
                <span className="text-xs font-semibold text-cyan-700">({topAirport.sharePct.toFixed(1)}%)</span>
              </div>
            </div>
          )}
          {fastestMajor && (
            <div className="rounded-xl bg-emerald-50/70 px-3 py-2">
              <div className="text-[11px] font-medium text-emerald-800">
                {lang === 'th' ? 'สนามบินหลักที่โตเร็วสุด' : 'Fastest-Growing Major Hub'}
              </div>
              <div className="text-sm font-extrabold text-emerald-950">
                {lang === 'th' ? AIRPORT_TH[fastestMajor.code] ?? fastestMajor.name : `${fastestMajor.name} (${fastestMajor.code})`}{' '}
                <span className="text-xs font-bold text-emerald-700">+{(fastestMajor.yoyPct ?? 0).toFixed(1)}% YoY</span>
              </div>
            </div>
          )}
        </div>

        <div ref={chartElRef} className="mt-3 h-[280px] w-full sm:h-[310px]" />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
            <HardDrive className="h-3 w-3 text-slate-400" />
            Local ETL · {lang === 'th' ? 'บมจ. ท่าอากาศยานไทย (AOT)' : 'Airports of Thailand (AOT)'}
          </span>
          <span className="font-medium text-slate-600">
            {t.latestPrefix} {mode === 'trend' ? trendRange : data.latestPeriod}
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
          downloadChartPng(modalChartRef.current, `Thailand AOT Airports ${modalMode} ${modalFreq}`)
        }
        onDownloadCsv={() => {
          const ts = modalMode === 'trend' ? getTrendSeries(data, modalFreq) : null;
          if (ts) {
            const codes = data.airports.map((a) => a.code);
            downloadCsv(
              ['Period', 'Total AOT 6 Airports', ...codes],
              ts.periods.map((per, idx) => [per, ts.total[idx] ?? null, ...codes.map((c) => ts.byAirport[c]?.[idx] ?? null)]),
              `Thailand AOT International Airport Traffic ${modalFreq} Trend`
            );
            return;
          }
          const all = [...data.airports, ...data.landBorders, ...data.seaports];
          downloadCsv(
            ['Mode', 'Code', 'Airport / Checkpoint', 'Intl. Passengers', 'Share (%)', 'YoY (%)'],
            all.map((p) => [p.mode, p.code, p.name, p.arrivals, p.sharePct, p.yoyPct]),
            `Thailand AOT International Airport Traffic ${data.latestPeriod}`
          );
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {renderToggle(modalMode, setModalMode)}
          {modalMode === 'trend' && hasTrend && renderFreqToggle(modalFreq, setModalFreq)}
        </div>
        <div ref={modalElRef} className="mt-3 h-[46vh] min-h-[340px] w-full sm:h-[54vh]" />
      </ChartModalShell>
    </>
  );
};
