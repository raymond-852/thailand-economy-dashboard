import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Database, Info, Maximize2 } from 'lucide-react';
import type { WageIndustryLciItem, WageRankedItem, WageScopeMode } from '../types';
import { downloadChartPng, downloadCsv } from '../utils/export';
import { useI18n } from '../i18n/I18nContext';
import { localizeOrigin, type UiText } from '../i18n/ui';
import { ChartModalShell } from './ChartModalShell';

type IndCompareView = 'wage' | 'lci';

interface WageIndustryCompareCardProps {
  industryEarnings: {
    latestPeriod: string;
    primary: WageRankedItem[];
    alternative?: WageRankedItem[];
  };
  industryLci?: {
    latestPeriod: string;
    items: WageIndustryLciItem[];
  } | null;
  scope: WageScopeMode;
  scopeLabel: string;
  onOpenDetail: () => void;
}

function buildIndustryOption(params: {
  mode: IndCompareView;
  wageItems: WageRankedItem[];
  wagePeriod: string;
  scopeLabel: string;
  lciItems: WageIndustryLciItem[];
  lciPeriod: string;
  isCompact: boolean;
  t: UiText;
}): echarts.EChartsOption {
  const { mode, wageItems, wagePeriod, scopeLabel, lciItems, lciPeriod, isCompact, t } = params;

  if (mode === 'wage') {
    const ordered = [...wageItems].reverse();
    return {
      animationDuration: 350,
      grid: {
        top: 26,
        right: isCompact ? 58 : 78,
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
        formatter: (pList: unknown) => {
          const arr = Array.isArray(pList) ? pList : [pList];
          const p = arr[0] as { dataIndex?: number } | undefined;
          if (!p || p.dataIndex === undefined) return '';
          const item = ordered[p.dataIndex];
          if (!item) return '';
          const yoyStr =
            item.yoyPct === null
              ? 'N/A'
              : `${item.yoyPct >= 0 ? '+' : ''}${item.yoyPct.toFixed(1)}% YoY`;
          return [
            `<div style="font-weight:600;margin-bottom:4px;color:#e2e8f0">${item.name} (${wagePeriod})</div>`,
            `<div style="font-size:11px;color:#94a3b8;margin-bottom:4px">${t.wageIndustryScopeBadge(scopeLabel)}</div>`,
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
        data: ordered.map((i) => i.name),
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
          barMaxWidth: 20,
          data: ordered.map((item) => ({
            value: item.value,
            itemStyle: {
              color:
                item.value >= 24000
                  ? '#16a34a'
                  : item.value >= 16000
                    ? '#0284c7'
                    : item.value >= 12000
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

  // Latest Labour Cost Index YoY % by industry (2026-Q2)
  const sortedLci = [...lciItems]
    .filter((i) => i.yoyPct !== null)
    .sort((a, b) => (a.yoyPct ?? 0) - (b.yoyPct ?? 0));

  return {
    animationDuration: 350,
    grid: {
      top: 26,
      right: isCompact ? 50 : 66,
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
      formatter: (pList: unknown) => {
        const arr = Array.isArray(pList) ? pList : [pList];
        const p = arr[0] as { dataIndex?: number } | undefined;
        if (!p || p.dataIndex === undefined) return '';
        const item = sortedLci[p.dataIndex];
        if (!item) return '';
        const yoy = item.yoyPct ?? 0;
        return [
          `<div style="font-weight:600;margin-bottom:4px;color:#e2e8f0">${item.name} (${lciPeriod})</div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#e2e8f0">${t.labourCostIndexTooltip}</span><strong>${item.indexValue.toFixed(1)}</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#e2e8f0">${t.yoyCostChangeTooltip}</span><strong style="color:${yoy >= 0 ? '#34d399' : '#fb7185'}">${yoy >= 0 ? '+' : ''}${yoy.toFixed(1)}%</strong></div>`,
        ].join('');
      },
    },
    xAxis: {
      type: 'value',
      name: 'YoY %',
      nameLocation: 'end',
      nameTextStyle: { color: '#475569', fontSize: 10, fontWeight: 600 },
      splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
      axisLabel: {
        color: '#64748b',
        fontSize: isCompact ? 10 : 11,
        formatter: (v: number) => `${v > 0 ? '+' : ''}${v}%`,
      },
    },
    yAxis: {
      type: 'category',
      data: sortedLci.map((i) => i.name),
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
        barMaxWidth: 20,
        data: sortedLci.map((item) => {
          const val = item.yoyPct ?? 0;
          return {
            value: val,
            itemStyle: {
              color: item.isTotal ? '#0f172a' : val >= 0 ? '#16a34a' : '#f43f5e',
              borderRadius: val >= 0 ? [0, 6, 6, 0] : [6, 0, 0, 6],
            },
          };
        }),
        label: {
          show: true,
          position: 'right',
          color: '#0f172a',
          fontSize: isCompact ? 10 : 11,
          fontWeight: 600,
          formatter: (p: unknown) => {
            const v = (p as { value?: number }).value ?? 0;
            return `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
          },
        },
      },
    ],
  };
}

export const WageIndustryCompareCard: React.FC<WageIndustryCompareCardProps> = ({
  industryEarnings,
  industryLci,
  scope,
  scopeLabel,
  onOpenDetail,
}) => {
  const { lang, t } = useI18n();
  const [mode, setMode] = useState<IndCompareView>('wage');
  const [expanded, setExpanded] = useState(false);
  const [modalMode, setModalMode] = useState<IndCompareView>('wage');
  const [isCompact, setIsCompact] = useState(false);
  const [modalCompact, setModalCompact] = useState(false);

  const chartElRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const modalElRef = useRef<HTMLDivElement | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);

  const activeWageItems =
    scope === 'alternative' && industryEarnings.alternative && industryEarnings.alternative.length > 0
      ? industryEarnings.alternative
      : industryEarnings.primary;

  const lciItems = industryLci?.items ?? [];
  const lciPeriod = industryLci?.latestPeriod ?? '';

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
    chartRef.current.setOption(
      buildIndustryOption({
        mode,
        wageItems: activeWageItems,
        wagePeriod: industryEarnings.latestPeriod,
        scopeLabel,
        lciItems,
        lciPeriod,
        isCompact,
        t,
      }),
      true
    );
  }, [mode, activeWageItems, industryEarnings.latestPeriod, scopeLabel, lciItems, lciPeriod, isCompact, t]);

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
      buildIndustryOption({
        mode: modalMode,
        wageItems: activeWageItems,
        wagePeriod: industryEarnings.latestPeriod,
        scopeLabel,
        lciItems,
        lciPeriod,
        isCompact: modalCompact,
        t,
      }),
      true
    );
  }, [expanded, modalMode, activeWageItems, industryEarnings.latestPeriod, scopeLabel, lciItems, lciPeriod, modalCompact, t]);

  const handleDownloadCsv = () => {
    if (modalMode === 'wage') {
      downloadCsv(
        ['Industry', `Avg Monthly Wage (${scopeLabel}, ${industryEarnings.latestPeriod}, THB)`, 'YoY %'],
        activeWageItems.map((i) => [i.name, i.value, i.yoyPct ?? '']),
        'Thailand_Wages_By_Industry'
      );
      return;
    }
    downloadCsv(
      ['Industry', `Labour Cost Index (${lciPeriod})`, 'YoY %'],
      lciItems.map((i) => [i.name, i.indexValue, i.yoyPct ?? '']),
      'Thailand_Labour_Cost_Index_By_Industry'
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
                  {t.wageIndustryTitle}
                </h3>
                <Info className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover/title:text-blue-600" />
              </button>
              {mode === 'wage' ? (
                <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                  {t.wageIndustryScopeBadge(scopeLabel)}
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  {t.wageIndustryLciBadge(lciPeriod)}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {mode === 'wage'
                ? t.wageIndustrySubWage(industryEarnings.latestPeriod, scopeLabel)
                : t.wageIndustrySubLci(lciPeriod)}
            </p>
          </div>

          <div className="flex items-center gap-2 self-start">
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setMode('wage')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                  mode === 'wage' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.monthlyWageBtn}
              </button>
              {lciItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMode('lci')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                    mode === 'lci' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.labourCostYoyBtn(lciPeriod)}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={openExpanded}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              aria-label={`${t.enlargeChart}: ${t.wageIndustryTitle}`}
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div ref={chartElRef} className="mt-3 h-[340px] w-full sm:h-[380px]" />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1 font-medium text-slate-600">
            <Database className="h-3 w-3 text-slate-400" />
            {localizeOrigin('BOT Open API', lang)} •{' '}
            {lang === 'th' ? 'ธนาคารแห่งประเทศไทย / สสช. EC_RL_014 & LCI' : 'Bank of Thailand / NSO EC_RL_014 & LCI'}
          </span>
          <span className="font-medium text-slate-600">
            {t.latestPrefix} {mode === 'wage' ? industryEarnings.latestPeriod : lciPeriod}
          </span>
        </div>
      </article>

      <ChartModalShell
        open={expanded}
        title={t.wageIndustryTitle}
        subtitle={
          modalMode === 'wage'
            ? t.wageIndustrySubWage(industryEarnings.latestPeriod, scopeLabel)
            : t.wageIndustrySubLci(lciPeriod)
        }
        onClose={() => setExpanded(false)}
        onOpenMethodology={onOpenDetail}
        onDownloadPng={() => downloadChartPng(modalChartRef.current, 'Thailand_Industry_Wages')}
        onDownloadCsv={handleDownloadCsv}
      >
        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setModalMode('wage')}
            className={`rounded-lg px-3 py-1 text-xs font-semibold ${
              modalMode === 'wage' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            {t.monthlyWageBtn} ({scopeLabel})
          </button>
          {lciItems.length > 0 && (
            <button
              type="button"
              onClick={() => setModalMode('lci')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                modalMode === 'lci' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              {t.labourCostYoyBtn(lciPeriod)}
            </button>
          )}
        </div>
        <div ref={modalElRef} className="mt-3 h-[50vh] min-h-[360px] w-full sm:h-[58vh]" />
      </ChartModalShell>
    </>
  );
};
