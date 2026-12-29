import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Info, Maximize2 } from 'lucide-react';
import type { Scorecard, SeriesItem } from '../types';
import { downloadChartPng, downloadCsv } from '../utils/export';
import { computeSectorScoreBreakdown, type SectorScoreBreakdown } from '../utils/scoring';
import { ChartModalShell } from './ChartModalShell';

interface SectorComparisonChartProps {
  scorecards: Scorecard[];
  series: SeriesItem[];
  referenceYear?: number;
  onSelectIndustry: (industryId: string) => void;
  onOpenDetail: () => void;
}

function buildComparisonOption(
  sorted: Scorecard[],
  breakdownMap: Map<string, SectorScoreBreakdown>,
  isCompact: boolean
): echarts.EChartsOption {
  return {
    animationDuration: 400,
    grid: {
      top: 12,
      right: isCompact ? 38 : 48,
      bottom: 24,
      left: 12,
      containLabel: true,
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      confine: true,
      backgroundColor: 'rgba(15, 23, 42, 0.94)',
      borderWidth: 0,
      textStyle: { color: '#f8fafc', fontSize: 12 },
      formatter: (params: unknown) => {
        const arr = Array.isArray(params) ? params : [params];
        const item = arr[0] as { dataIndex?: number } | undefined;
        if (!item || item.dataIndex === undefined) return '';
        const sc = sorted[item.dataIndex];
        const bd = breakdownMap.get(sc.industryId);
        const topDrivers = bd ? bd.scoredItems.slice(0, 3) : [];
        const driverHtml =
          topDrivers.length > 0
            ? `<div style="margin-top:6px;padding-top:5px;border-top:1px solid rgba(148,163,184,0.25);font-size:11px">` +
              `<div style="color:#94a3b8;margin-bottom:3px">Top Contributors (Σw = ${bd!.totalWeight.toFixed(1)}):</div>` +
              topDrivers
                .map((d) => {
                  const pos = d.weightedContribution >= 0;
                  const shortTitle =
                    d.series.title.length > 30
                      ? `${d.series.title.slice(0, 29)}…`
                      : d.series.title;
                  return `<div style="display:flex;justify-content:space-between;gap:12px;color:#e2e8f0"><span>${shortTitle} <span style="color:#94a3b8">(${d.weight.toFixed(1)}×)</span></span><strong style="color:${pos ? '#34d399' : '#fb7185'}">${pos ? '+' : ''}${d.weightedContribution.toFixed(1)}</strong></div>`;
                })
                .join('') +
              `</div>`
            : '';

        return `
          <div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${sc.name}</div>
          <div style="color:#e2e8f0">Status: <strong>${sc.status}</strong> · Score: <strong>${sc.prospectScore > 0 ? '+' : ''}${sc.prospectScore.toFixed(2)}</strong></div>
          ${driverHtml}
          <div style="margin-top:5px;max-width:260px;white-space:normal;color:#cbd5e1;font-size:11px">${sc.takeaway}</div>
        `;
      },
    },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
      axisLabel: { color: '#64748b', fontSize: 11 },
    },
    yAxis: {
      type: 'category',
      triggerEvent: true,
      data: sorted.map((s) => (isCompact ? s.shortName : s.name)),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: '#334155',
        fontWeight: 600,
        fontSize: isCompact ? 11 : 12,
      },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 22,
        cursor: 'pointer',
        data: sorted.map((s) => ({
          value: s.prospectScore,
          itemStyle: {
            color:
              s.status === 'Expanding'
                ? '#10b981'
                : s.status === 'Contracting'
                  ? '#f43f5e'
                  : '#f59e0b',
            borderRadius: s.prospectScore >= 0 ? [0, 6, 6, 0] : [6, 0, 0, 6],
          },
        })),
        label: {
          show: true,
          position: 'outside',
          fontSize: 11,
          fontWeight: 600,
          color: '#475569',
          formatter: (p) => {
            const v = Number(p.value ?? 0);
            return `${v > 0 ? '+' : ''}${v.toFixed(1)}`;
          },
        },
      },
    ],
  };
}

export const SectorComparisonChart: React.FC<SectorComparisonChartProps> = ({
  scorecards,
  series,
  referenceYear,
  onSelectIndustry,
  onOpenDetail,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const modalContainerRef = useRef<HTMLDivElement | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);

  const [isCompact, setIsCompact] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [modalCompact, setModalCompact] = useState(false);

  const sorted = useMemo(
    () => [...scorecards].sort((a, b) => a.prospectScore - b.prospectScore),
    [scorecards]
  );

  const breakdownMap = useMemo(() => {
    const map = new Map<string, SectorScoreBreakdown>();
    for (const sc of scorecards) {
      map.set(sc.industryId, computeSectorScoreBreakdown(sc.industryId, series, referenceYear));
    }
    return map;
  }, [scorecards, series, referenceYear]);

  // Card ECharts lifecycle
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    chartRef.current = chart;

    const handleRowSelect = (idx: number) => {
      if (idx >= 0 && idx < sorted.length) {
        onSelectIndustry(sorted[idx].industryId);
      }
    };

    chart.on('click', (params: { componentType?: string; dataIndex?: number; value?: unknown }) => {
      if (params.componentType === 'yAxis' && typeof params.value === 'string') {
        const idx = sorted.findIndex((s) => s.name === params.value || s.shortName === params.value);
        handleRowSelect(idx);
      }
    });

    chart.getZr().on('click', (params: { offsetX: number; offsetY: number }) => {
      const pt = [params.offsetX, params.offsetY];
      if (chart.containPixel('grid', pt)) {
        const coord = chart.convertFromPixel({ seriesIndex: 0 }, pt);
        if (Array.isArray(coord) && typeof coord[1] === 'number') {
          handleRowSelect(Math.round(coord[1]));
        }
      }
    });

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setIsCompact(entry.contentRect.width < 520);
        chart.resize();
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, [sorted, onSelectIndustry]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.setOption(buildComparisonOption(sorted, breakdownMap, isCompact), true);
  }, [sorted, breakdownMap, isCompact]);

  // Enlarged Modal ECharts lifecycle
  useEffect(() => {
    if (!expanded) return;
    const el = modalContainerRef.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    modalChartRef.current = chart;
    setModalCompact(el.clientWidth < 520);

    const handleModalRowSelect = (idx: number) => {
      if (idx >= 0 && idx < sorted.length) {
        const targetId = sorted[idx].industryId;
        setExpanded(false);
        onSelectIndustry(targetId);
      }
    };

    chart.on('click', (params: { componentType?: string; dataIndex?: number; value?: unknown }) => {
      if (params.componentType === 'yAxis' && typeof params.value === 'string') {
        const idx = sorted.findIndex((s) => s.name === params.value || s.shortName === params.value);
        handleModalRowSelect(idx);
      }
    });

    chart.getZr().on('click', (params: { offsetX: number; offsetY: number }) => {
      const pt = [params.offsetX, params.offsetY];
      if (chart.containPixel('grid', pt)) {
        const coord = chart.convertFromPixel({ seriesIndex: 0 }, pt);
        if (Array.isArray(coord) && typeof coord[1] === 'number') {
          handleModalRowSelect(Math.round(coord[1]));
        }
      }
    });

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setModalCompact(entry.contentRect.width < 520);
        chart.resize();
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.dispose();
      modalChartRef.current = null;
    };
  }, [expanded, sorted, onSelectIndustry]);

  useEffect(() => {
    if (!expanded) return;
    const chart = modalChartRef.current;
    if (!chart) return;
    chart.setOption(buildComparisonOption(sorted, breakdownMap, modalCompact), true);
  }, [expanded, sorted, breakdownMap, modalCompact]);

  const handleDownloadCsv = () => {
    downloadCsv(
      ['Industry', 'Status', 'Momentum Score', 'Primary KPI', 'Latest Value', 'Latest Date', 'Takeaway'],
      [...sorted].reverse().map((s) => [
        s.name,
        s.status,
        s.prospectScore,
        s.primaryKpi?.label ?? '',
        s.primaryKpi ? `${s.primaryKpi.value} ${s.primaryKpi.unit}` : '',
        s.primaryKpi?.date ?? '',
        s.takeaway,
      ]),
      'Cross-Industry Business Prospect Momentum'
    );
  };

  return (
    <>
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5">
        <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <button
              type="button"
              onClick={onOpenDetail}
              className="group/title inline-flex min-h-[32px] max-w-full items-center gap-1.5 rounded-lg text-left transition-colors hover:text-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              title="Click for calculation method & scoring formula"
            >
              <h2 className="text-base font-bold text-slate-900 underline-offset-2 group-hover/title:text-blue-600 group-hover/title:underline">
                Cross-Industry Business Prospect Momentum
              </h2>
              <Info className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover/title:text-blue-600" />
            </button>
            <p className="text-xs text-slate-500">
              Weighted composite YoY momentum across official macro indicators &amp; SET corporate leaders (&ge; +2 Expanding, &le; -2 Contracting).
            </p>
          </div>
          <div className="flex items-center justify-between gap-3 sm:justify-end">
            <div className="flex items-center gap-3 text-[11px] font-medium text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" /> Expanding
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" /> Stable
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" /> Contracting
              </span>
            </div>

            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-500 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              aria-label="Enlarge Cross-Industry Business Prospect Momentum"
              title="Enlarge chart"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div
          ref={containerRef}
          className="h-[260px] w-full sm:h-[290px]"
          role="img"
          aria-label="Cross-industry business prospect momentum chart"
        />
      </section>

      {/* Click-to-Enlarge Lightbox Modal */}
      <ChartModalShell
        open={expanded}
        title="Cross-Industry Business Prospect Momentum"
        subtitle="Weighted composite YoY momentum across official macro indicators & SET corporate leaders (≥ +2 Expanding, ≤ -2 Contracting). Click any bar to jump to that sector."
        onClose={() => setExpanded(false)}
        onOpenMethodology={onOpenDetail}
        onDownloadPng={() =>
          downloadChartPng(modalChartRef.current, 'Cross-Industry Business Prospect Momentum')
        }
        onDownloadCsv={handleDownloadCsv}
      >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-500">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" /> Expanding (&ge; +2.0)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" /> Stable
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" /> Contracting (&le; -2.0)
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            Click any sector bar to explore its charts
          </span>
        </div>

        <div
          ref={modalContainerRef}
          className="h-[46vh] min-h-[340px] w-full sm:h-[54vh]"
          role="img"
          aria-label="Enlarged cross-industry business prospect momentum chart"
        />
      </ChartModalShell>
    </>
  );
};
