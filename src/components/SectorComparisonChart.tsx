import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Info } from 'lucide-react';
import type { Scorecard } from '../types';

interface SectorComparisonChartProps {
  scorecards: Scorecard[];
  onSelectIndustry: (industryId: string) => void;
  onOpenDetail: () => void;
}

export const SectorComparisonChart: React.FC<SectorComparisonChartProps> = ({
  scorecards,
  onSelectIndustry,
  onOpenDetail,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const [isCompact, setIsCompact] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    chartRef.current = chart;

    chart.on('click', (params: { dataIndex?: number }) => {
      if (params.dataIndex !== undefined && scorecards[params.dataIndex]) {
        onSelectIndustry(scorecards[params.dataIndex].industryId);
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
  }, [scorecards, onSelectIndustry]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const sorted = [...scorecards].sort((a, b) => a.prospectScore - b.prospectScore);

    chart.setOption(
      {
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
          return `
            <div style="font-weight:700;margin-bottom:4px">${sc.name}</div>
            <div>Status: <strong>${sc.status}</strong></div>
            <div>Momentum Score: <strong>${sc.prospectScore > 0 ? '+' : ''}${sc.prospectScore.toFixed(1)}</strong></div>
            <div style="margin-top:4px;max-width:220px;white-space:normal;color:#cbd5e1;font-size:11px">${sc.takeaway}</div>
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
            formatter: (p: { value: number }) => `${p.value > 0 ? '+' : ''}${Number(p.value).toFixed(1)}`,
          },
        },
      ],
      },
      true
    );
  }, [scorecards, isCompact]);

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5">
      <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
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
      </div>

      <div
        ref={containerRef}
        className="h-[260px] w-full sm:h-[290px]"
        role="img"
        aria-label="Cross-industry business prospect momentum chart"
      />
    </section>
  );
};
