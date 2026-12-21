import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Cloud, Database, HardDrive, Info } from 'lucide-react';
import type { PolicyEvent, SeriesItem, Timeframe, ViewMode } from '../types';
import {
  filterByTimeframe,
  formatDelta,
  formatValue,
  getFreshnessStyle,
} from '../utils/format';
import { mapEventDateToFrequency, resolvePeriodRange } from '../utils/events';

type NumberedPolicyEvent = PolicyEvent & { badgeIndex: number };

interface SeriesChartCardProps {
  series: SeriesItem;
  accentColor: string;
  timeframe: Timeframe;
  viewMode: ViewMode;
  events: NumberedPolicyEvent[];
  showEvents: boolean;
  onOpenDetail: (series: SeriesItem) => void;
}

export const SeriesChartCard: React.FC<SeriesChartCardProps> = ({
  series,
  accentColor,
  timeframe,
  viewMode,
  events,
  showEvents,
  onOpenDetail,
}) => {
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartInstanceRef = useRef<echarts.ECharts | null>(null);
  const [isCompact, setIsCompact] = useState(false);

  const filteredObs = useMemo(
    () => filterByTimeframe(series.observations, timeframe, series.frequency),
    [series.observations, timeframe, series.frequency]
  );

  // Measure container width via ResizeObserver so mobile / iPad / notebook all adapt cleanly
  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;

    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    chartInstanceRef.current = chart;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        setIsCompact(w < 420);
        chart.resize();
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.dispose();
      chartInstanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartInstanceRef.current;
    if (!chart) return;

    const dates = filteredObs.map((o) => o.date);
    const values = filteredObs.map((o) => {
      if (viewMode === 'yoy') return o.yoy;
      if (viewMode === 'pop') return o.pop;
      return o.value;
    });

    const isChangeMode = viewMode !== 'value';
    const popLabel =
      series.frequency === 'quarterly'
        ? 'QoQ'
        : series.frequency === 'annual'
          ? 'YoY'
          : 'MoM';
    const unitLabel = isChangeMode
      ? series.isRate
        ? 'pp'
        : '%'
      : series.unit;

    const isBar = isChangeMode || series.chartType === 'bar';
    const hasNeutral50 = !isChangeMode && series.unit.includes('50=Neutral');
    const hasReplacement21 = !isChangeMode && series.unit.includes('2.1=Replacement');

    const refLineValue = hasNeutral50 ? 50 : hasReplacement21 ? 2.1 : null;
    const refLineLabel = hasNeutral50 ? '50 Neutral' : hasReplacement21 ? '2.1 Replacement' : '';

    // Build combined markLine data (horizontal reference line + vertical policy event lines)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const markLineData: any[] = [];
    if (refLineValue !== null) {
      markLineData.push({
        yAxis: refLineValue,
        lineStyle: { color: '#64748b', width: 1.75, type: 'dotted' },
        label: {
          show: true,
          position: 'insideEndTop',
          formatter: refLineLabel,
          color: '#475569',
          fontSize: isCompact ? 10 : 11,
          fontWeight: 600,
          backgroundColor: 'rgba(255,255,255,0.88)',
          padding: [2, 5],
          borderRadius: 4,
        },
      });
    }

    // Build markArea data for period shocks (e.g., COVID-19 disruption band)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const markAreaData: any[] = [];
    const dateSet = new Set(dates);
    const eventsAtDate = new Map<string, NumberedPolicyEvent[]>();

    if (showEvents && events.length > 0 && dates.length > 0) {
      let placedVertical = 0;
      for (const ev of events) {
        if (ev.kind === 'period') {
          const range = resolvePeriodRange(ev, dates, series.frequency);
          if (range) {
            markAreaData.push([
              {
                name: isCompact ? `#${ev.badgeIndex}` : ev.shortLabel,
                xAxis: range[0],
                itemStyle: { color: `${ev.color}14` },
                label: {
                  show: true,
                  position: 'insideTop',
                  color: ev.color,
                  fontSize: isCompact ? 9 : 10,
                  fontWeight: 600,
                  padding: [2, 4],
                },
              },
              { xAxis: range[1] },
            ]);
          }
        } else if (ev.kind === 'point' && ev.date) {
          const mapped = mapEventDateToFrequency(ev.date, series.frequency);
          if (dateSet.has(mapped)) {
            const list = eventsAtDate.get(mapped) ?? [];
            list.push(ev);
            eventsAtDate.set(mapped, list);

            // Alternate top offset slightly so adjacent monthly policies don't collide
            const staggerOffset = (placedVertical % 2) * (isCompact ? 14 : 16);
            placedVertical += 1;
            markLineData.push({
              xAxis: mapped,
              lineStyle: { color: ev.color, width: 1.25, type: 'dashed', opacity: 0.78 },
              label: {
                show: true,
                position: 'insideEndTop',
                distance: [0, staggerOffset],
                formatter: isCompact ? `#${ev.badgeIndex}` : ev.shortLabel,
                color: ev.color,
                fontSize: isCompact ? 9 : 10,
                fontWeight: 600,
                backgroundColor: 'rgba(255,255,255,0.9)',
                padding: [1, 4],
                borderRadius: 3,
              },
            });
          }
        }
      }
    }

    const combinedMarkLine =
      markLineData.length > 0
        ? {
            silent: true,
            symbol: ['none', 'none'],
            data: markLineData,
          }
        : undefined;

    const combinedMarkArea =
      markAreaData.length > 0
        ? {
            silent: true,
            data: markAreaData,
          }
        : undefined;

    const seriesConfig: echarts.SeriesOption = isBar
      ? {
          name: viewMode === 'value' ? series.title : viewMode === 'yoy' ? 'YoY Change' : `${popLabel} Change`,
          type: 'bar',
          barMaxWidth: isCompact ? 12 : 20,
          markLine: combinedMarkLine,
          markArea: combinedMarkArea,
          data: values.map((v) => ({
            value: v,
            itemStyle: {
              color:
                v === null || v === undefined
                  ? '#cbd5e1'
                  : isChangeMode
                    ? v >= 0
                      ? '#10b981'
                      : '#f43f5e'
                    : v >= 0
                      ? accentColor
                      : '#f43f5e',
              borderRadius: v !== null && v !== undefined && v < 0 ? [0, 0, 3, 3] : [3, 3, 0, 0],
            },
          })),
        }
      : {
          name: series.title,
          type: 'line',
          step: series.chartType === 'step' ? 'end' : undefined,
          smooth: series.chartType === 'step' ? false : 0.2,
          showSymbol: dates.length <= 16,
          symbolSize: isCompact ? 4 : 6,
          lineStyle: {
            width: isCompact ? 2 : 2.5,
            color: accentColor,
          },
          itemStyle: {
            color: accentColor,
          },
          areaStyle:
            series.chartType === 'area'
              ? {
                  color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                    { offset: 0, color: `${accentColor}33` },
                    { offset: 1, color: `${accentColor}03` },
                  ]),
                }
              : undefined,
          markLine: combinedMarkLine,
          markArea: combinedMarkArea,
          data: values,
        };

    const numericVals = values.filter(
      (v): v is number => v !== null && v !== undefined && !Number.isNaN(v)
    );
    const yMinVal = numericVals.length ? Math.min(...numericVals) : 0;
    const yMaxVal = numericVals.length ? Math.max(...numericVals) : 0;
    const ySpan = Math.abs(yMaxVal - yMinVal);

    const yAxisTitle =
      viewMode === 'value'
        ? series.unit
        : viewMode === 'yoy'
          ? series.isRate
            ? 'YoY Change (pp)'
            : 'YoY % Change'
          : series.isRate
            ? `${popLabel} Change (pp)`
            : `${popLabel} % Change`;

    const option: echarts.EChartsOption = {
      animationDuration: 350,
      grid: {
        top: 30,
        right: isCompact ? 14 : 24,
        bottom: isCompact ? 28 : 32,
        left: isCompact ? 48 : 60,
      },
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: 'rgba(15, 23, 42, 0.94)',
        borderColor: 'rgba(148, 163, 184, 0.2)',
        borderWidth: 1,
        textStyle: {
          color: '#f8fafc',
          fontSize: isCompact ? 11 : 12,
        },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const first = arr[0] as { dataIndex?: number; axisValue?: string } | undefined;
          if (!first || first.dataIndex === undefined) return '';
          const obs = filteredObs[first.dataIndex];
          if (!obs) return '';
          const valStr = `${formatValue(obs.value, series.unit)} ${series.unit === '%' ? '' : series.unit}`.trim();
          const yoyStr = formatDelta(obs.yoy, series.isRate);
          const popStr = formatDelta(obs.pop, series.isRate);
          const hitEvents = eventsAtDate.get(obs.date) ?? [];
          const eventLines = hitEvents
            .map(
              (ev) =>
                `<div style="margin-top:4px;padding-top:4px;border-top:1px solid rgba(148,163,184,0.25);color:#fde68a;font-size:11px">★ ${ev.title}</div>`
            )
            .join('');
          return [
            `<div style="font-weight:600;margin-bottom:4px;color:#e2e8f0">${obs.date}</div>`,
            `<div style="display:flex;justify-content:space-between;gap:14px"><span>Level:</span><strong>${valStr}</strong></div>`,
            `<div style="display:flex;justify-content:space-between;gap:14px"><span>YoY:</span><strong style="color:${(obs.yoy ?? 0) >= 0 ? '#34d399' : '#fb7185'}">${yoyStr}</strong></div>`,
            `<div style="display:flex;justify-content:space-between;gap:14px"><span>${popLabel}:</span><strong style="color:${(obs.pop ?? 0) >= 0 ? '#34d399' : '#fb7185'}">${popStr}</strong></div>`,
            eventLines,
          ].join('');
        },
      },
      xAxis: {
        type: 'category',
        data: dates,
        boundaryGap: isBar,
        axisLine: { lineStyle: { color: '#e2e8f0' } },
        axisTick: { show: false },
        axisLabel: {
          color: '#64748b',
          fontSize: isCompact ? 10 : 11,
          hideOverlap: true,
          interval: 'auto',
        },
      },
      yAxis: {
        type: 'value',
        name: yAxisTitle,
        nameLocation: 'end',
        nameGap: 10,
        nameTextStyle: {
          align: 'left',
          color: '#475569',
          fontSize: isCompact ? 10 : 11,
          fontWeight: 600,
          padding: [0, 0, 0, -6],
        },
        scale: !isBar,
        min: hasNeutral50
          ? (v) => Math.floor(Math.min(v.min, 48))
          : hasReplacement21
            ? (v) => Math.floor(Math.min(v.min, 1.0) * 10) / 10
            : undefined,
        max: hasNeutral50
          ? (v) => Math.ceil(Math.max(v.max, 52))
          : hasReplacement21
            ? (v) => Math.ceil(Math.max(v.max, 2.3) * 10) / 10
            : undefined,
        splitNumber: isCompact ? 4 : 5,
        splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
        axisLabel: {
          color: '#64748b',
          fontSize: isCompact ? 10 : 11,
          formatter: (val: number) => {
            if (unitLabel === '%' || unitLabel === 'pp') {
              const decimals = ySpan < 1 ? 2 : ySpan < 10 ? 1 : 0;
              const formatted = Number(val.toFixed(decimals)).toString();
              return `${formatted}${unitLabel}`;
            }
            if (Math.abs(val) >= 1000) {
              if (ySpan < 30) {
                return val.toLocaleString('en-US', { maximumFractionDigits: 1 });
              }
              if (ySpan < 500) {
                return `${(val / 1000).toFixed(2)}k`;
              }
              return `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k`;
            }
            if (ySpan < 2) {
              return val.toFixed(2);
            }
            if (ySpan < 15 && !Number.isInteger(val)) {
              return val.toFixed(1);
            }
            return `${val}`;
          },
        },
      },
      series: [seriesConfig],
    };

    chart.setOption(option, true);
  }, [filteredObs, viewMode, accentColor, series, isCompact, events, showEvents]);

  const freshness = getFreshnessStyle(series.freshness);
  const popShort =
    series.frequency === 'quarterly' ? 'QoQ' : series.frequency === 'annual' ? 'YoY' : 'MoM';

  const displayLatest =
    series.latestValue !== null
      ? `${formatValue(series.latestValue, series.unit)}${series.unit === '%' ? '' : ` ${series.unit}`}`
      : '—';

  const yoyColor =
    series.latestYoy === null
      ? 'text-slate-500'
      : series.polarity === 'lower_better'
        ? series.latestYoy <= 0
          ? 'text-emerald-600'
          : 'text-rose-600'
        : series.latestYoy >= 0
          ? 'text-emerald-600'
          : 'text-rose-600';

  const popColor =
    series.latestPop === null
      ? 'text-slate-500'
      : series.polarity === 'lower_better'
        ? series.latestPop <= 0
          ? 'text-emerald-600'
          : 'text-rose-600'
        : series.latestPop >= 0
          ? 'text-emerald-600'
          : 'text-rose-600';

  const OriginIcon =
    series.origin === 'Local ETL'
      ? HardDrive
      : series.origin === 'BOT Open API'
        ? Database
        : Cloud;

  return (
    <article className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition-shadow hover:shadow-md sm:p-5">
      {/* Header row */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onOpenDetail(series)}
            className="group/title inline-flex min-h-[32px] max-w-full items-center gap-1.5 rounded-lg text-left transition-colors hover:text-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            title="Click for calculation method, business implication & data notes"
          >
            <h3 className="text-sm font-bold leading-snug text-slate-900 underline-offset-2 group-hover/title:text-blue-600 group-hover/title:underline sm:text-base">
              {series.title}
            </h3>
            <Info className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-colors group-hover/title:text-blue-600" />
          </button>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{series.subtitle}</p>
        </div>

        {/* Latest KPI Pill */}
        <div className="flex flex-row items-baseline justify-between rounded-xl bg-slate-50 px-3 py-2 sm:flex-col sm:items-end sm:justify-start sm:text-right">
          <div className="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
            {displayLatest}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1.5 text-xs font-semibold">
            <span
              className={`${yoyColor} ${
                viewMode === 'yoy'
                  ? 'rounded-md bg-white px-1.5 py-0.5 shadow-2xs ring-1 ring-slate-200/90'
                  : viewMode === 'pop'
                    ? 'hidden sm:inline'
                    : ''
              }`}
            >
              YoY {formatDelta(series.latestYoy, series.isRate)}
            </span>
            {series.latestPop !== null && (
              <span className="hidden text-slate-400 sm:inline">·</span>
            )}
            {series.latestPop !== null && (
              <span
                className={`${
                  viewMode === 'pop'
                    ? `${popColor} rounded-md bg-white px-1.5 py-0.5 shadow-2xs ring-1 ring-slate-200/90`
                    : 'hidden text-slate-500 sm:inline'
                }`}
              >
                {popShort} {formatDelta(series.latestPop, series.isRate)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ECharts Canvas */}
      <div
        ref={chartContainerRef}
        className="mt-3 h-[230px] w-full sm:h-[260px] lg:h-[280px]"
        role="img"
        aria-label={`${series.title} trend chart`}
      />

      {/* Optional Equity Basket Constituents Strip */}
      {series.constituents && series.constituents.length > 0 && (
        <div className="mt-2.5 border-t border-slate-100 pt-2.5">
          <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Tracked SET Leaders (1Y YoY)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {series.constituents.map((c) => {
              const pos = (c.yoyPct ?? 0) >= 0;
              return (
                <span
                  key={c.symbol}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200/70"
                  title={`${c.symbol}: ฿${c.latestPrice} (${c.latestDate})`}
                >
                  <span className="font-semibold text-slate-900">{c.ticker}</span>
                  <span className={c.yoyPct === null ? 'text-slate-400' : pos ? 'text-emerald-600' : 'text-rose-600'}>
                    {c.yoyPct === null ? '—' : `${pos ? '+' : ''}${c.yoyPct.toFixed(1)}%`}
                  </span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Footer: Freshness, Source, Origin */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex items-center gap-1 font-medium text-slate-600">
            <OriginIcon className="h-3 w-3 text-slate-400" />
            {series.origin}
          </span>
          <span className="text-slate-300">•</span>
          <span className="truncate max-w-[200px] sm:max-w-none" title={series.sourceName}>
            {series.sourceName}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-medium text-slate-600">
            Latest: {series.latestDate ?? '—'}
          </span>
          <span className={`inline-flex items-center gap-1 font-semibold ${freshness.text}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${freshness.dot}`} />
            {freshness.label}
          </span>
        </div>
      </div>
    </article>
  );
};
