import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Cloud, GitCompareArrows, Info } from 'lucide-react';
import type { PopulationPyramidData } from '../types';

interface PopulationPyramidCardProps {
  pyramid: PopulationPyramidData;
  onOpenDetail: () => void;
}

type PyramidUnit = 'millions' | 'percent';

export const PopulationPyramidCard: React.FC<PopulationPyramidCardProps> = ({
  pyramid,
  onOpenDetail,
}) => {
  const [selectedYear, setSelectedYear] = useState<string>(pyramid.latestYear);
  const [unit, setUnit] = useState<PyramidUnit>('millions');
  const [compareBaseline, setCompareBaseline] = useState<boolean>(true);
  const [isCompact, setIsCompact] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  const baselineYear = pyramid.years[0];
  const snapshot = pyramid.byYear[selectedYear] ?? pyramid.byYear[pyramid.latestYear];
  const baseSnap = pyramid.byYear[baselineYear];

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    chartRef.current = chart;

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
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !snapshot) return;

    const ageLabels = snapshot.brackets.map((b) => b.ageGroup);
    const maleVals = snapshot.brackets.map((b) =>
      unit === 'millions' ? -b.maleM : -b.malePct
    );
    const femaleVals = snapshot.brackets.map((b) =>
      unit === 'millions' ? b.femaleM : b.femalePct
    );

    const showCompare = compareBaseline && baseSnap && selectedYear !== baselineYear;
    const baseMaleVals = showCompare
      ? baseSnap.brackets.map((b) => (unit === 'millions' ? -b.maleM : -b.malePct))
      : [];
    const baseFemaleVals = showCompare
      ? baseSnap.brackets.map((b) => (unit === 'millions' ? b.femaleM : b.femalePct))
      : [];

    const allAbs = [
      ...maleVals.map(Math.abs),
      ...femaleVals.map(Math.abs),
      ...baseMaleVals.map(Math.abs),
      ...baseFemaleVals.map(Math.abs),
    ];
    const maxVal = Math.max(...allAbs, 1);
    const axisBound = unit === 'millions' ? Math.ceil(maxVal * 1.15 * 2) / 2 : Math.ceil(maxVal * 1.15);

    const seriesList: echarts.SeriesOption[] = [
      {
        name: `Male (${selectedYear})`,
        type: 'bar',
        stack: 'current',
        barMaxWidth: isCompact ? 12 : 16,
        itemStyle: {
          color: '#2563eb',
          borderRadius: [4, 0, 0, 4],
        },
        data: maleVals,
      },
      {
        name: `Female (${selectedYear})`,
        type: 'bar',
        stack: 'current',
        barMaxWidth: isCompact ? 12 : 16,
        itemStyle: {
          color: '#e11d48',
          borderRadius: [0, 4, 4, 0],
        },
        data: femaleVals,
      },
    ];

    if (showCompare) {
      seriesList.push(
        {
          name: `Male (${baselineYear})`,
          type: 'line',
          symbol: 'none',
          smooth: 0.25,
          lineStyle: {
            color: '#93c5fd',
            width: 1.75,
            type: 'dashed',
          },
          data: baseMaleVals,
          z: 5,
        },
        {
          name: `Female (${baselineYear})`,
          type: 'line',
          symbol: 'none',
          smooth: 0.25,
          lineStyle: {
            color: '#fda4af',
            width: 1.75,
            type: 'dashed',
          },
          data: baseFemaleVals,
          z: 5,
        }
      );
    }

    chart.setOption(
      {
        animationDuration: 350,
        grid: {
          top: 28,
          right: isCompact ? 14 : 28,
          bottom: 28,
          left: isCompact ? 14 : 28,
          containLabel: true,
        },
        legend: {
          top: 0,
          itemWidth: 12,
          itemHeight: 8,
          textStyle: { color: '#475569', fontSize: isCompact ? 10 : 11 },
        },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' },
          confine: true,
          backgroundColor: 'rgba(15, 23, 42, 0.94)',
          borderWidth: 0,
          textStyle: { color: '#f8fafc', fontSize: isCompact ? 11 : 12 },
          formatter: (params: unknown) => {
            const arr = Array.isArray(params) ? params : [params];
            const first = arr[0] as { dataIndex?: number } | undefined;
            if (!first || first.dataIndex === undefined) return '';
            const b = snapshot.brackets[first.dataIndex];
            if (!b) return '';
            const totBracket = (b.maleM + b.femaleM).toFixed(2);
            const totPct = (b.malePct + b.femalePct).toFixed(1);
            const baseB = showCompare ? baseSnap.brackets[first.dataIndex] : null;
            const compareLine = baseB
              ? `<div style="margin-top:4px;padding-top:4px;border-top:1px solid rgba(148,163,184,0.25);color:#cbd5e1;font-size:11px">${baselineYear}: M ${baseB.maleM.toFixed(2)}M (${baseB.malePct}%) · F ${baseB.femaleM.toFixed(2)}M (${baseB.femalePct}%)</div>`
              : '';
            return [
              `<div style="font-weight:700;margin-bottom:4px">Age ${b.ageGroup} (${selectedYear})</div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#60a5fa">Male:</span><strong>${b.maleM.toFixed(2)}M (${b.malePct}%)</strong></div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#fb7185">Female:</span><strong>${b.femaleM.toFixed(2)}M (${b.femalePct}%)</strong></div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px;margin-top:2px"><span>Group Total:</span><strong>${totBracket}M (${totPct}%)</strong></div>`,
              compareLine,
            ].join('');
          },
        },
        xAxis: {
          type: 'value',
          min: -axisBound,
          max: axisBound,
          splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
          axisLabel: {
            color: '#64748b',
            fontSize: isCompact ? 10 : 11,
            formatter: (v: number) => {
              const abs = Math.abs(v);
              return unit === 'millions' ? `${abs.toFixed(abs % 1 === 0 ? 0 : 1)}M` : `${abs}%`;
            },
          },
        },
        yAxis: {
          type: 'category',
          data: ageLabels,
          axisTick: { show: false },
          axisLine: { lineStyle: { color: '#cbd5e1' } },
          axisLabel: {
            color: '#334155',
            fontWeight: 600,
            fontSize: isCompact ? 10 : 11,
          },
        },
        series: seriesList,
      },
      true
    );
  }, [snapshot, baseSnap, selectedYear, baselineYear, unit, compareBaseline, isCompact]);

  if (!snapshot) return null;

  return (
    <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5 lg:col-span-2">
      {/* Header + Controls */}
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <button
            type="button"
            onClick={onOpenDetail}
            className="group/title inline-flex min-h-[32px] max-w-full items-center gap-1.5 rounded-lg text-left transition-colors hover:text-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            title="Click for calculation method, business implication & data notes"
          >
            <h3 className="text-base font-bold text-slate-900 underline-offset-2 group-hover/title:text-blue-600 group-hover/title:underline sm:text-lg">
              Thailand Population Pyramid by Sex &amp; 5-Year Age Group ({selectedYear})
            </h3>
            <Info className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover/title:text-blue-600" />
          </button>
          <p className="mt-0.5 text-xs text-slate-500">
            Visualizes Thailand&apos;s aging consumer &amp; labor bulge across 17 five-year age brackets. Switch years to compare demographic shifts.
          </p>
        </div>

        {/* Unit & Baseline Overlay Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setUnit('millions')}
              className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                unit === 'millions'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Millions
            </button>
            <button
              type="button"
              onClick={() => setUnit('percent')}
              className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                unit === 'percent'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              % Share
            </button>
          </div>

          {selectedYear !== baselineYear && (
            <button
              type="button"
              onClick={() => setCompareBaseline((v) => !v)}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                compareBaseline
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <GitCompareArrows className="h-3.5 w-3.5" />
              <span>Overlay {baselineYear}</span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Year Selector Pills */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-semibold text-slate-500">Year:</span>
        {pyramid.years.map((yr) => (
          <button
            key={yr}
            type="button"
            onClick={() => setSelectedYear(yr)}
            className={`min-h-[32px] rounded-lg px-3 py-1 text-xs font-semibold transition-all ${
              selectedYear === yr
                ? 'bg-teal-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
            }`}
          >
            {yr}
          </button>
        ))}
      </div>

      {/* Dynamic Demographic KPI Summary Strip */}
      <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl bg-blue-50/70 px-3 py-2">
          <div className="text-[11px] font-medium text-blue-700">Male ({selectedYear})</div>
          <div className="text-sm font-extrabold text-blue-950">
            {snapshot.maleTotalM.toFixed(2)}M{' '}
            <span className="text-xs font-semibold text-blue-600">({snapshot.maleSharePct}%)</span>
          </div>
        </div>
        <div className="rounded-xl bg-rose-50/70 px-3 py-2">
          <div className="text-[11px] font-medium text-rose-700">Female ({selectedYear})</div>
          <div className="text-sm font-extrabold text-rose-950">
            {snapshot.femaleTotalM.toFixed(2)}M{' '}
            <span className="text-xs font-semibold text-rose-600">({snapshot.femaleSharePct}%)</span>
          </div>
        </div>
        <div className="rounded-xl bg-slate-50 px-3 py-2">
          <div className="text-[11px] font-medium text-slate-500">Youth (0–14)</div>
          <div className="text-sm font-extrabold text-slate-900">{snapshot.youthPct}%</div>
        </div>
        <div className="rounded-xl bg-teal-50/70 px-3 py-2">
          <div className="text-[11px] font-medium text-teal-700">Working-Age (15–64)</div>
          <div className="text-sm font-extrabold text-teal-950">{snapshot.workingAgePct}%</div>
        </div>
        <div className="col-span-2 rounded-xl bg-amber-50/80 px-3 py-2 sm:col-span-1">
          <div className="text-[11px] font-medium text-amber-800">Seniors (65+)</div>
          <div className="text-sm font-extrabold text-amber-950">{snapshot.seniorPct}%</div>
        </div>
      </div>

      {/* ECharts Pyramid Canvas */}
      <div
        ref={containerRef}
        className="mt-3 h-[360px] w-full sm:h-[420px]"
        role="img"
        aria-label={`Thailand population pyramid for ${selectedYear}`}
      />

      {/* Footer */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 font-medium text-slate-600">
            <Cloud className="h-3 w-3 text-slate-400" />
            {pyramid.origin}
          </span>
          <span className="text-slate-300">•</span>
          <span>{pyramid.sourceName}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-medium text-slate-600">Latest: {pyramid.latestYear}</span>
          <span className="inline-flex items-center gap-1 font-semibold text-indigo-700">
            <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
            Annual Structural
          </span>
        </div>
      </div>
    </article>
  );
};
