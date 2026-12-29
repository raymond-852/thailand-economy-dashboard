import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Database, Info, Maximize2 } from 'lucide-react';
import type { WageOccupationData } from '../types';
import { downloadChartPng, downloadCsv } from '../utils/export';
import { useI18n, type Language } from '../i18n/I18nContext';
import { localizeOrigin, type UiText } from '../i18n/ui';
import { WAGE_OCCUPATIONS_TH } from '../i18n/catalogTh';
import { ChartModalShell } from './ChartModalShell';

type OccView = 'ranked' | 'trend';

interface WageOccupationCardProps {
  data: WageOccupationData;
  onOpenDetail: () => void;
}

const OCC_TREND_KEYS = [
  { key: 'managers', label: 'Managers & Senior Officials', color: '#4f46e5' },
  { key: 'professionals', label: 'Professionals', color: '#16a34a' },
  { key: 'technicians', label: 'Technicians & Assoc. Prof.', color: '#0284c7' },
  { key: 'clerks', label: 'Clerical Support', color: '#d97706' },
  { key: 'service_sales', label: 'Service & Sales', color: '#e11d48' },
  { key: 'elementary', label: 'Elementary Occupations', color: '#64748b' },
];

function buildOccupationOption(
  data: WageOccupationData,
  mode: OccView,
  isCompact: boolean,
  enableDataZoom: boolean,
  lang: Language,
  t: UiText
): echarts.EChartsOption {
  if (mode === 'ranked') {
    const ordered = [...data.occupations].reverse();
    return {
      animationDuration: 350,
      grid: {
        top: 26,
        right: isCompact ? 58 : 76,
        bottom: 24,
        left: isCompact ? 132 : 205,
      },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        confine: true,
        backgroundColor: 'rgba(15, 23, 42, 0.94)',
        borderColor: 'rgba(148, 163, 184, 0.2)',
        textStyle: { color: '#f8fafc', fontSize: isCompact ? 11 : 12 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const p = arr[0] as { dataIndex?: number } | undefined;
          if (!p || p.dataIndex === undefined) return '';
          const item = ordered[p.dataIndex];
          if (!item) return '';
          const yoyStr =
            item.yoyPct === null
              ? 'N/A'
              : `${item.yoyPct >= 0 ? '+' : ''}${item.yoyPct.toFixed(1)}% YoY`;
          return [
            `<div style="font-weight:600;margin-bottom:4px;color:#e2e8f0">${item.name} (${data.latestPeriod})</div>`,
            `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#e2e8f0">${t.avgMonthlyWageTooltip}</span><strong>฿${Math.round(item.value).toLocaleString('en-US')}</strong></div>`,
            `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#e2e8f0">${t.yoyChangeTooltip}</span><strong style="color:${(item.yoyPct ?? 0) >= 0 ? '#34d399' : '#fb7185'}">${yoyStr}</strong></div>`,
          ].join('');
        },
      },
      xAxis: {
        type: 'value',
        name: t.thbPerMoShort,
        nameLocation: 'end',
        nameTextStyle: { color: '#475569', fontSize: 10, fontWeight: 600 },
        splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
        axisLabel: {
          color: '#64748b',
          fontSize: isCompact ? 10 : 11,
          formatter: (v: number) => `${(v / 1000).toFixed(0)}k`,
        },
      },
      yAxis: {
        type: 'category',
        data: ordered.map((o) => o.name),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: '#334155',
          fontSize: isCompact ? 10 : 11,
          fontWeight: 500,
          width: isCompact ? 124 : 196,
          overflow: 'truncate',
        },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 22,
          data: ordered.map((item) => ({
            value: item.value,
            itemStyle: {
              color:
                item.value >= 25000
                  ? '#16a34a'
                  : item.value >= 15000
                    ? '#0284c7'
                    : item.value >= 11000
                      ? '#d97706'
                      : '#64748b',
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
              const v = (p as { value?: number }).value ?? 0;
              return `฿${Math.round(v).toLocaleString('en-US')}`;
            },
          },
        },
      ],
    };
  }

  const periods = data.trendPeriods;
  return {
    animationDuration: 350,
    grid: {
      top: isCompact ? 54 : 46,
      right: isCompact ? 16 : 24,
      bottom: enableDataZoom ? 66 : 30,
      left: isCompact ? 52 : 64,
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
        const q = arr[0]?.axisValue ?? '';
        const lines = [`<div style="font-weight:600;margin-bottom:4px;color:#e2e8f0">${q}</div>`];
        for (const p of arr) {
          if (p.value === null || p.value === undefined) continue;
          lines.push(
            `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px">` +
              `<span style="display:inline-flex;align-items:center;gap:6px;color:#e2e8f0">` +
              `<span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${p.color};border:1px solid rgba(255,255,255,0.5)"></span>` +
              `${p.seriesName}</span><strong>฿${Math.round(p.value).toLocaleString('en-US')}</strong></div>`
          );
        }
        return lines.join('');
      },
    },
    xAxis: {
      type: 'category',
      data: periods,
      axisLine: { lineStyle: { color: '#e2e8f0' } },
      axisTick: { show: false },
      axisLabel: { color: '#64748b', fontSize: isCompact ? 10 : 11, hideOverlap: true },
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
        formatter: (v: number) => `${(v / 1000).toFixed(0)}k`,
      },
    },
    series: OCC_TREND_KEYS.filter((tk) => data.byOccPeriod[tk.key]).map((tk) => ({
      name: lang === 'th' ? WAGE_OCCUPATIONS_TH[tk.key] ?? tk.label : tk.label,
      type: 'line',
      smooth: 0.2,
      showSymbol: false,
      lineStyle: { width: 2.2, color: tk.color },
      itemStyle: { color: tk.color },
      data: periods.map((p) => data.byOccPeriod[tk.key]?.[p] ?? null),
    })),
  };
}

export const WageOccupationCard: React.FC<WageOccupationCardProps> = ({ data, onOpenDetail }) => {
  const { lang, t } = useI18n();
  const [mode, setMode] = useState<OccView>('ranked');
  const [expanded, setExpanded] = useState(false);
  const [modalMode, setModalMode] = useState<OccView>('ranked');
  const [isCompact, setIsCompact] = useState(false);
  const [modalCompact, setModalCompact] = useState(false);

  const chartElRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const modalElRef = useRef<HTMLDivElement | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = chartElRef.current;
    if (!el) return;
    const chart = echarts.init(el);
    chartRef.current = chart;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? el.clientWidth;
      setIsCompact(w < 460);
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
    chartRef.current.setOption(buildOccupationOption(data, mode, isCompact, false, lang, t), true);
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
      buildOccupationOption(data, modalMode, modalCompact, modalMode === 'trend', lang, t),
      true
    );
  }, [expanded, data, modalMode, modalCompact, lang, t]);

  const handleDownloadCsv = () => {
    if (modalMode === 'ranked') {
      downloadCsv(
        ['Occupation (ISCO)', `Avg Monthly Wage (${data.latestPeriod}, THB)`, 'YoY %'],
        data.occupations.map((o) => [o.name, o.value, o.yoyPct ?? '']),
        'Thailand_Wages_By_Occupation'
      );
      return;
    }
    const headers = ['Quarter', ...data.occupations.map((o) => `${o.name} (THB/mo)`)];
    const rows = data.trendPeriods.map((p) => [
      p,
      ...data.occupations.map((o) => data.byOccPeriod[o.code]?.[p] ?? ''),
    ]);
    downloadCsv(headers, rows, 'Thailand_Wages_By_Occupation_Trend');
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
                  {t.wageOccupationTitle(data.latestPeriod)}
                </h3>
                <Info className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover/title:text-blue-600" />
              </button>
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                {t.wageOccupationBadge}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{t.wageOccupationSub}</p>
          </div>

          <div className="flex items-center gap-2 self-start">
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setMode('ranked')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                  mode === 'ranked' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.rankedRoles}
              </button>
              <button
                type="button"
                onClick={() => setMode('trend')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                  mode === 'trend' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.quarterlyTrend}
              </button>
            </div>
            <button
              type="button"
              onClick={openExpanded}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              aria-label={`${t.enlargeChart}: ${t.wageOccupationTitle(data.latestPeriod)}`}
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div ref={chartElRef} className="mt-3 h-[300px] w-full sm:h-[340px]" />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1 font-medium text-slate-600">
            <Database className="h-3 w-3 text-slate-400" />
            {localizeOrigin('BOT Open API', lang)} •{' '}
            {lang === 'th' ? 'ธนาคารแห่งประเทศไทย / สสช. EC_RL_018' : 'Bank of Thailand / NSO EC_RL_018'}
          </span>
          <span className="font-medium text-slate-600">
            {t.latestPrefix} {data.latestPeriod}
          </span>
        </div>
      </article>

      <ChartModalShell
        open={expanded}
        title={t.wageOccupationTitle(data.latestPeriod)}
        subtitle={t.wageOccupationSub}
        onClose={() => setExpanded(false)}
        onOpenMethodology={onOpenDetail}
        onDownloadPng={() => downloadChartPng(modalChartRef.current, 'Thailand_Wages_By_Occupation')}
        onDownloadCsv={handleDownloadCsv}
      >
        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setModalMode('ranked')}
            className={`rounded-lg px-3 py-1 text-xs font-semibold ${
              modalMode === 'ranked' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            {t.rankedRoles}
          </button>
          <button
            type="button"
            onClick={() => setModalMode('trend')}
            className={`rounded-lg px-3 py-1 text-xs font-semibold ${
              modalMode === 'trend' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            {t.quarterlyTrend}
          </button>
        </div>
        <div ref={modalElRef} className="mt-3 h-[48vh] min-h-[340px] w-full sm:h-[56vh]" />
      </ChartModalShell>
    </>
  );
};
