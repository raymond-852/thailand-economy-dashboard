import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { HardDrive, Info, Maximize2 } from 'lucide-react';
import type { HouseholdSesData } from '../types';
import { downloadChartPng, downloadCsv } from '../utils/export';
import { useI18n, type Language } from '../i18n/I18nContext';
import type { UiText } from '../i18n/ui';
import { WAGE_REGIONS_TH } from '../i18n/catalogTh';
import { ChartModalShell } from './ChartModalShell';

type ViewTab = 'regional' | 'trend';

interface WageHouseholdCardProps {
  data: HouseholdSesData;
  onOpenDetail: () => void;
}

function fmtThb(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return `฿${Math.round(val).toLocaleString('en-US')}`;
}

function buildHouseholdOption(
  data: HouseholdSesData,
  mode: ViewTab,
  isCompact: boolean,
  enableDataZoom: boolean,
  lang: Language,
  t: UiText
): echarts.EChartsOption {
  if (mode === 'regional') {
    const regionalRows = data.rows.filter(
      (r) =>
        r.incomeGreaterBangkok !== null &&
        r.incomeCentral !== null &&
        r.incomeNorth !== null &&
        r.incomeNortheast !== null &&
        r.incomeSouth !== null
    );
    const regions = [
      { key: 'incomeGreaterBangkok' as const, label: lang === 'th' ? WAGE_REGIONS_TH['Greater Bangkok'] : 'Greater Bangkok' },
      { key: 'incomeCentral' as const, label: lang === 'th' ? WAGE_REGIONS_TH.Central : 'Central' },
      { key: 'incomeSouth' as const, label: lang === 'th' ? WAGE_REGIONS_TH.Southern : 'Southern' },
      { key: 'incomeNorth' as const, label: lang === 'th' ? WAGE_REGIONS_TH.Northern : 'Northern' },
      { key: 'incomeNortheast' as const, label: lang === 'th' ? WAGE_REGIONS_TH.Northeastern : 'Northeastern' },
    ];
    const palette = ['#94a3b8', '#16a34a', '#0284c7'];

    return {
      animationDuration: 350,
      grid: {
        top: isCompact ? 54 : 46,
        right: isCompact ? 14 : 24,
        bottom: isCompact ? 42 : 34,
        left: isCompact ? 54 : 66,
      },
      legend: {
        type: 'scroll',
        top: 2,
        right: isCompact ? 8 : 16,
        left: isCompact ? 8 : undefined,
        textStyle: { color: '#475569', fontSize: isCompact ? 10 : 11 },
      },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        confine: true,
        backgroundColor: 'rgba(15, 23, 42, 0.94)',
        borderColor: 'rgba(148, 163, 184, 0.2)',
        textStyle: { color: '#f8fafc', fontSize: isCompact ? 11 : 12 },
        formatter: (params: unknown) => {
          const arr = (Array.isArray(params) ? params : [params]) as {
            axisValue?: string;
            seriesName?: string;
            value?: number;
            color?: string;
          }[];
          const title = arr[0]?.axisValue ?? '';
          const lines = [`<div style="font-weight:600;margin-bottom:4px;color:#e2e8f0">${title}</div>`];
          for (const p of arr) {
            lines.push(
              `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px">` +
                `<span style="display:inline-flex;align-items:center;gap:6px;color:#e2e8f0">` +
                `<span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${p.color};border:1px solid rgba(255,255,255,0.5)"></span>` +
                `${p.seriesName}</span><strong>${fmtThb(p.value)} / mo</strong></div>`
            );
          }
          return lines.join('');
        },
      },
      xAxis: {
        type: 'category',
        data: regions.map((r) => r.label),
        axisLine: { lineStyle: { color: '#e2e8f0' } },
        axisTick: { show: false },
        axisLabel: {
          color: '#475569',
          fontSize: isCompact ? 10 : 11,
          interval: 0,
          rotate: isCompact ? 18 : 0,
        },
      },
      yAxis: {
        type: 'value',
        name: t.thbPerMonth,
        nameLocation: 'end',
        nameGap: 10,
        nameTextStyle: { align: 'left', color: '#475569', fontSize: isCompact ? 10 : 11, fontWeight: 600 },
        splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
        axisLabel: {
          color: '#64748b',
          fontSize: isCompact ? 10 : 11,
          formatter: (v: number) => `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k`,
        },
      },
      series: regionalRows.map((row, idx) => ({
        name: `SES ${row.year}`,
        type: 'bar',
        barMaxWidth: 34,
        itemStyle: {
          color: palette[idx % palette.length],
          borderRadius: [6, 6, 0, 0],
        },
        data: regions.map((reg) => row[reg.key] ?? null),
      })),
    };
  }

  // Biennial nationwide income vs. expenditure trend
  const years = data.rows.map((r) => r.year);
  const incVals = data.rows.map((r) => r.incomeWholeKingdom);
  const expVals = data.rows.map((r) => r.expenditureWholeKingdom);

  return {
    animationDuration: 350,
    grid: {
      top: isCompact ? 54 : 46,
      right: isCompact ? 16 : 24,
      bottom: enableDataZoom ? 66 : 32,
      left: isCompact ? 54 : 66,
    },
    legend: {
      type: 'scroll',
      top: 2,
      right: isCompact ? 8 : 16,
      left: isCompact ? 8 : undefined,
      textStyle: { color: '#475569', fontSize: isCompact ? 10 : 11 },
    },
    dataZoom: enableDataZoom
      ? [
          { type: 'inside', xAxisIndex: 0 },
          { type: 'slider', xAxisIndex: 0, bottom: 8, height: 24 },
        ]
      : undefined,
    tooltip: {
      trigger: 'axis',
      confine: true,
      backgroundColor: 'rgba(15, 23, 42, 0.94)',
      borderColor: 'rgba(148, 163, 184, 0.2)',
      textStyle: { color: '#f8fafc', fontSize: isCompact ? 11 : 12 },
      formatter: (params: unknown) => {
        const arr = (Array.isArray(params) ? params : [params]) as {
          axisValue?: string;
          seriesName?: string;
          value?: number | null;
          color?: string;
        }[];
        const yr = arr[0]?.axisValue ?? '';
        const lines = [`<div style="font-weight:600;margin-bottom:4px;color:#e2e8f0">NSO SES ${yr}</div>`];
        for (const p of arr) {
          if (p.value === null || p.value === undefined) continue;
          lines.push(
            `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px">` +
              `<span style="display:inline-flex;align-items:center;gap:6px;color:#e2e8f0">` +
              `<span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${p.color};border:1px solid rgba(255,255,255,0.5)"></span>` +
              `${p.seriesName}</span><strong>${fmtThb(p.value)} / mo</strong></div>`
          );
        }
        return lines.join('');
      },
    },
    xAxis: {
      type: 'category',
      data: years,
      axisLine: { lineStyle: { color: '#e2e8f0' } },
      axisTick: { show: false },
      axisLabel: { color: '#64748b', fontSize: isCompact ? 10 : 11 },
    },
      yAxis: {
        type: 'value',
        name: t.thbPerMonth,
        nameLocation: 'end',
        nameGap: 10,
        nameTextStyle: { align: 'left', color: '#475569', fontSize: isCompact ? 10 : 11, fontWeight: 600 },
        scale: true,
        splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
        axisLabel: {
          color: '#64748b',
          fontSize: isCompact ? 10 : 11,
          formatter: (v: number) => `${(v / 1000).toFixed(1)}k`,
        },
      },
      series: [
        {
          name: t.avgIncomeWkLegend,
          type: 'line',
          smooth: 0.2,
          symbolSize: 8,
          lineStyle: { width: 3, color: '#16a34a' },
          itemStyle: { color: '#16a34a' },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(22, 163, 74, 0.20)' },
              { offset: 1, color: 'rgba(22, 163, 74, 0.02)' },
            ]),
          },
          data: incVals,
        },
        {
          name: t.avgSpendWkLegend,
        type: 'line',
        smooth: 0.2,
        symbolSize: 7,
        connectNulls: false,
        lineStyle: { width: 2.5, type: 'dashed', color: '#e11d48' },
        itemStyle: { color: '#e11d48' },
        data: expVals,
      },
    ],
  };
}

export const WageHouseholdCard: React.FC<WageHouseholdCardProps> = ({ data, onOpenDetail }) => {
  const { lang, t } = useI18n();
  const [mode, setMode] = useState<ViewTab>('regional');
  const [expanded, setExpanded] = useState(false);
  const [modalMode, setModalMode] = useState<ViewTab>('regional');
  const [isCompact, setIsCompact] = useState(false);
  const [modalCompact, setModalCompact] = useState(false);

  const chartElRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const modalElRef = useRef<HTMLDivElement | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);

  const latestRow = data.rows[data.rows.length - 1];
  const prevRow = data.rows.length >= 2 ? data.rows[data.rows.length - 2] : null;
  const incDeltaPct = useMemo(() => {
    if (!latestRow || !prevRow || prevRow.incomeWholeKingdom <= 0) return null;
    return ((latestRow.incomeWholeKingdom - prevRow.incomeWholeKingdom) / prevRow.incomeWholeKingdom) * 100;
  }, [latestRow, prevRow]);

  const surplus =
    latestRow && latestRow.expenditureWholeKingdom !== null
      ? latestRow.incomeWholeKingdom - latestRow.expenditureWholeKingdom
      : null;

  useEffect(() => {
    const el = chartElRef.current;
    if (!el) return;
    const chart = echarts.init(el);
    chartRef.current = chart;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? el.clientWidth;
      setIsCompact(w < 440);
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
    chartRef.current.setOption(buildHouseholdOption(data, mode, isCompact, false, lang, t), true);
  }, [data, mode, isCompact, lang, t]);

  const openExpanded = useCallback(() => {
    setModalMode(mode);
    setExpanded(true);
  }, [mode]);

  useEffect(() => {
    if (!expanded) return;
    const el = modalElRef.current;
    if (!el) return;
    const chart = echarts.init(el);
    modalChartRef.current = chart;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? el.clientWidth;
      setModalCompact(w < 480);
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
      buildHouseholdOption(data, modalMode, modalCompact, modalMode === 'trend', lang, t),
      true
    );
  }, [expanded, data, modalMode, modalCompact, lang, t]);

  const handleDownloadCsv = () => {
    downloadCsv(
      [
        'Year',
        'Whole Kingdom Income (THB/mo)',
        'Whole Kingdom Expenditure (THB/mo)',
        'Greater Bangkok (THB/mo)',
        'Central (THB/mo)',
        'South (THB/mo)',
        'North (THB/mo)',
        'Northeast (THB/mo)',
      ],
      data.rows.map((r) => [
        r.year,
        r.incomeWholeKingdom,
        r.expenditureWholeKingdom ?? '',
        r.incomeGreaterBangkok ?? '',
        r.incomeCentral ?? '',
        r.incomeSouth ?? '',
        r.incomeNorth ?? '',
        r.incomeNortheast ?? '',
      ]),
      'Thailand_Household_Income_SES'
    );
  };

  return (
    <>
      <article className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition-all hover:shadow-md sm:p-5 lg:col-span-2">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenDetail}
                className="group/title inline-flex items-center gap-1.5 text-left focus:outline-none"
              >
                <h3 className="text-sm font-bold text-slate-900 underline-offset-2 group-hover/title:text-blue-600 group-hover/title:underline sm:text-base">
                  {t.wageHouseholdTitle}
                </h3>
                <Info className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover/title:text-blue-600" />
              </button>
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                {t.wageHouseholdBadge}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{t.wageHouseholdSub}</p>
          </div>

          <div className="flex items-center gap-2 self-start">
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setMode('regional')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                  mode === 'regional' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.byRegion}
              </button>
              <button
                type="button"
                onClick={() => setMode('trend')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                  mode === 'trend' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.incomeVsSpend}
              </button>
            </div>
            <button
              type="button"
              onClick={openExpanded}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              aria-label={`${t.enlargeChart}: ${t.wageHouseholdTitle}`}
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* 4 Summary KPI Mini-Cards */}
        {latestRow && (
          <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl bg-emerald-50/70 px-3 py-2.5 ring-1 ring-emerald-200/70">
              <div className="text-[11px] font-semibold text-emerald-800">
                {t.wholeKingdom} ({latestRow.year})
              </div>
              <div className="mt-0.5 text-base font-extrabold text-slate-900">{fmtThb(latestRow.incomeWholeKingdom)}</div>
              <div className={`text-[11px] font-semibold ${(incDeltaPct ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                {incDeltaPct !== null
                  ? `${incDeltaPct >= 0 ? '+' : ''}${incDeltaPct.toFixed(1)}% ${t.vsPriorYear(prevRow?.year ?? '')}`
                  : t.perMonth}
              </div>
            </div>
            <div className="rounded-xl bg-blue-50/70 px-3 py-2.5 ring-1 ring-blue-200/70">
              <div className="text-[11px] font-semibold text-blue-800">
                {t.greaterBangkok} ({latestRow.year})
              </div>
              <div className="mt-0.5 text-base font-extrabold text-slate-900">{fmtThb(latestRow.incomeGreaterBangkok)}</div>
              <div className="text-[11px] text-slate-500">{t.highestRegionalMarket}</div>
            </div>
            <div className="rounded-xl bg-rose-50/60 px-3 py-2.5 ring-1 ring-rose-200/70">
              <div className="text-[11px] font-semibold text-rose-800">
                {t.monthlySpend} ({latestRow.year})
              </div>
              <div className="mt-0.5 text-base font-extrabold text-slate-900">{fmtThb(latestRow.expenditureWholeKingdom)}</div>
              <div className="text-[11px] text-slate-500">{t.avgHouseholdOutlay}</div>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/80">
              <div className="text-[11px] font-semibold text-slate-600">
                {t.monthlySurplus} ({latestRow.year})
              </div>
              <div className="mt-0.5 text-base font-extrabold text-slate-900">{fmtThb(surplus)}</div>
              <div className="text-[11px] text-slate-500">{t.incomeMinusSpend}</div>
            </div>
          </div>
        )}

        <div ref={chartElRef} className="mt-3 h-[260px] w-full sm:h-[300px]" />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1 font-medium text-slate-600">
            <HardDrive className="h-3 w-3 text-slate-400" />
            {data.origin} • {data.sourceName}
          </span>
          <span className="font-medium text-slate-600">
            {t.latestPrefix} {data.latestYear} •{' '}
            <span className="font-semibold text-indigo-700">{t.biennialStructural}</span>
          </span>
        </div>
      </article>

      <ChartModalShell
        open={expanded}
        title={t.wageHouseholdTitle}
        subtitle={t.wageHouseholdModalSub}
        onClose={() => setExpanded(false)}
        onOpenMethodology={onOpenDetail}
        onDownloadPng={() => downloadChartPng(modalChartRef.current, 'Thailand_Household_Income_SES')}
        onDownloadCsv={handleDownloadCsv}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setModalMode('regional')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                modalMode === 'regional' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              {t.byRegionFull}
            </button>
            <button
              type="button"
              onClick={() => setModalMode('trend')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                modalMode === 'trend' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              {t.incomeVsSpendFull}
            </button>
          </div>
        </div>
        <div ref={modalElRef} className="mt-3 h-[46vh] min-h-[340px] w-full sm:h-[54vh]" />
      </ChartModalShell>
    </>
  );
};
