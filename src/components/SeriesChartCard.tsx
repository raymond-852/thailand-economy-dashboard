import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Cloud, Database, Flag, HardDrive, Info, Maximize2 } from 'lucide-react';
import type { Observation, OverlaySeries, PolicyEvent, SeriesItem, Timeframe, ViewMode } from '../types';
import {
  filterByTimeframe,
  formatDelta,
  formatValue,
  getFreshnessStyle,
} from '../utils/format';
import {
  formatEventDateRange,
  mapEventDateToFrequency,
  resolvePeriodRange,
} from '../utils/events';
import { downloadChartPng, downloadCsv } from '../utils/export';
import { useI18n, type Language } from '../i18n/I18nContext';
import { localizeOrigin, localizeUnit, type UiText } from '../i18n/ui';
import { ChartModalShell } from './ChartModalShell';

type NumberedPolicyEvent = PolicyEvent & { badgeIndex: number };

const MODAL_TIMEFRAMES: { id: Timeframe; label: string }[] = [
  { id: '1Y', label: '1Y' },
  { id: '3Y', label: '3Y' },
  { id: '5Y', label: '5Y' },
  { id: 'ALL', label: 'All' },
];

const MODAL_VIEW_MODES: { id: ViewMode; label: string; shortLabel: string }[] = [
  { id: 'value', label: 'Actual Level', shortLabel: 'Level' },
  { id: 'yoy', label: 'YoY % Change', shortLabel: 'YoY %' },
  { id: 'pop', label: 'MoM / QoQ %', shortLabel: 'MoM/QoQ' },
];

interface SeriesChartCardProps {
  series: SeriesItem;
  accentColor: string;
  timeframe: Timeframe;
  viewMode: ViewMode;
  events: NumberedPolicyEvent[];
  showEvents: boolean;
  onSelectEvent?: (event: PolicyEvent) => void;
  onOpenDetail: (series: SeriesItem) => void;
  highlighted?: boolean;
  className?: string;
}

function buildSeriesOption(params: {
  series: SeriesItem;
  observations: Observation[];
  filteredOverlays: OverlaySeries[];
  accentColor: string;
  viewMode: ViewMode;
  events: NumberedPolicyEvent[];
  showEvents: boolean;
  isCompact: boolean;
  enableDataZoom: boolean;
  lang: Language;
  t: UiText;
}): echarts.EChartsOption {
  const {
    series,
    observations,
    filteredOverlays,
    accentColor,
    viewMode,
    events,
    showEvents,
    isCompact,
    enableDataZoom,
    lang,
    t,
  } = params;

  const hasOverlays = filteredOverlays.length > 0;
  const primaryByDate = new Map(observations.map((o) => [o.date, o]));
  const overlayMaps = filteredOverlays.map((ov) => new Map(ov.observations.map((o) => [o.date, o])));

  const dates = hasOverlays
    ? Array.from(
        new Set([
          ...observations.map((o) => o.date),
          ...filteredOverlays.flatMap((ov) => ov.observations.map((o) => o.date)),
        ])
      ).sort()
    : observations.map((o) => o.date);

  const pickVal = (obs: Observation | undefined) => {
    if (!obs) return null;
    if (viewMode === 'yoy') return obs.yoy;
    if (viewMode === 'pop') return obs.pop;
    return obs.value;
  };

  const values = dates.map((d) => pickVal(primaryByDate.get(d)));
  const overlayValueArrays = overlayMaps.map((m) => dates.map((d) => pickVal(m.get(d))));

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

  const isBar = !hasOverlays && (isChangeMode || series.chartType === 'bar');
  const hasNeutral50 = !isChangeMode && series.unit.includes('50=Neutral');
  const hasReplacement21 = !isChangeMode && series.unit.includes('2.1=Replacement');

  const refLineValue = hasNeutral50 ? 50 : hasReplacement21 ? 2.1 : null;
  const refLineLabel = hasNeutral50 ? t.neutral50Ref : hasReplacement21 ? t.replacement21Ref : '';
  const localizedUnitLabel = localizeUnit(series.unit, lang);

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
    let placedPeriod = 0;
    for (const ev of events) {
      if (ev.kind === 'period') {
        const range = resolvePeriodRange(ev, dates, series.frequency);
        if (range) {
          const periodOffsetY = (placedPeriod % 2) * (isCompact ? 13 : 15);
          placedPeriod += 1;
          markAreaData.push([
            {
              name: isCompact ? `#${ev.badgeIndex}` : ev.shortLabel,
              xAxis: range[0],
              itemStyle: { color: `${ev.color}14` },
              label: {
                show: true,
                position: 'insideTop',
                offset: [0, periodOffsetY],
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

  const currentYear = new Date().getFullYear();
  const firstForecastIdx = dates.findIndex((d) => Number(d.slice(0, 4)) > currentYear);
  const hasForecast = firstForecastIdx >= 0;

  if (hasForecast && dates.length > 0) {
    const forecastZoneStart = isBar
      ? dates[firstForecastIdx]
      : dates[Math.max(0, firstForecastIdx - 1)];
    markAreaData.push([
      {
        name: t.imfForecastZone,
        xAxis: forecastZoneStart,
        itemStyle: { color: 'rgba(99, 102, 241, 0.08)' },
        label: {
          show: true,
          position: 'insideTop',
          color: '#4f46e5',
          fontSize: isCompact ? 9 : 10,
          fontWeight: 600,
          padding: [2, 6],
        },
      },
      { xAxis: dates[dates.length - 1] },
    ]);
  }

  if (hasOverlays && isChangeMode) {
    markLineData.push({
      yAxis: 0,
      lineStyle: { color: '#94a3b8', width: 1.25, type: 'dotted' },
      label: { show: false },
    });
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

  const primarySeriesName = series.primaryLabel || series.title;

  const seriesList: echarts.SeriesOption[] = hasOverlays
    ? [
        {
          name: primarySeriesName,
          type: 'line',
          smooth: 0.2,
          showSymbol: dates.length <= 16,
          symbolSize: isCompact ? 4 : 6,
          lineStyle: { width: isCompact ? 2 : 2.5, color: accentColor },
          itemStyle: { color: accentColor },
          markLine: combinedMarkLine,
          markArea: combinedMarkArea,
          data: values,
        },
        ...filteredOverlays.map((ov, idx) => ({
          name: ov.name,
          type: 'line' as const,
          smooth: 0.2,
          showSymbol: dates.length <= 16,
          symbolSize: isCompact ? 4 : 6,
          lineStyle: { width: isCompact ? 2 : 2.25, color: ov.color },
          itemStyle: { color: ov.color },
          data: overlayValueArrays[idx],
        })),
      ]
    : isBar
    ? [
        {
          name:
            viewMode === 'value'
              ? series.title
              : viewMode === 'yoy'
                ? 'YoY Change'
                : `${popLabel} Change`,
          type: 'bar',
          barMaxWidth: isCompact ? 12 : enableDataZoom ? 26 : 20,
          markLine: combinedMarkLine,
          markArea: combinedMarkArea,
          data: values.map((v, idx) => {
            const isForecastPt = hasForecast && idx >= firstForecastIdx;
            const baseColor =
              v === null || v === undefined
                ? '#cbd5e1'
                : isChangeMode
                  ? v >= 0
                    ? '#10b981'
                    : '#f43f5e'
                  : v >= 0
                    ? accentColor
                    : '#f43f5e';
            return {
              value: v,
              itemStyle: {
                color: baseColor,
                opacity: isForecastPt ? 0.58 : 1,
                borderColor: isForecastPt ? baseColor : undefined,
                borderWidth: isForecastPt ? 1.5 : 0,
                borderType: isForecastPt ? 'dashed' : 'solid',
                borderRadius: v !== null && v !== undefined && v < 0 ? [0, 0, 3, 3] : [3, 3, 0, 0],
              },
            };
          }),
        },
      ]
    : hasForecast && firstForecastIdx > 0
      ? [
          {
            name: `${series.title} (Actual)`,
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
            data: values.map((v, idx) => (idx < firstForecastIdx ? v : null)),
          },
          {
            name: `${series.title} (IMF Forecast)`,
            type: 'line',
            step: series.chartType === 'step' ? 'end' : undefined,
            smooth: series.chartType === 'step' ? false : 0.2,
            showSymbol: dates.length <= 16,
            symbol: 'emptyCircle',
            symbolSize: isCompact ? 4 : 6,
            lineStyle: {
              width: isCompact ? 2 : 2.5,
              color: accentColor,
              type: 'dashed',
            },
            itemStyle: {
              color: accentColor,
            },
            areaStyle:
              series.chartType === 'area'
                ? {
                    color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                      { offset: 0, color: `${accentColor}16` },
                      { offset: 1, color: `${accentColor}02` },
                    ]),
                  }
                : undefined,
            data: values.map((v, idx) => (idx >= firstForecastIdx - 1 ? v : null)),
          },
        ]
      : [
          {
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
          },
        ];

  const allPlottedValues = hasOverlays
    ? [...values, ...overlayValueArrays.flat()]
    : values;
  const numericVals = allPlottedValues.filter(
    (v): v is number => v !== null && v !== undefined && !Number.isNaN(v)
  );
  const yMinVal = numericVals.length ? Math.min(...numericVals) : 0;
  const yMaxVal = numericVals.length ? Math.max(...numericVals) : 0;
  const ySpan = Math.abs(yMaxVal - yMinVal);

  const yAxisTitle =
    viewMode === 'value'
      ? localizedUnitLabel
      : viewMode === 'yoy'
        ? series.isRate
          ? t.yoyChangePp
          : t.yoyChangePct
        : series.isRate
          ? t.popChangePp(popLabel)
          : t.popChangePct(popLabel);

  return {
    animationDuration: 350,
    grid: {
      top: hasOverlays ? (isCompact ? 54 : 46) : 30,
      right: isCompact ? 18 : 24,
      bottom: enableDataZoom ? 66 : isCompact ? 28 : 32,
      left: isCompact ? 48 : 60,
    },
    legend: hasOverlays
      ? {
          type: 'scroll',
          top: 2,
          right: isCompact ? 8 : 16,
          left: isCompact ? 8 : undefined,
          itemWidth: 12,
          itemHeight: 8,
          textStyle: { color: '#475569', fontSize: isCompact ? 10 : 11 },
        }
      : undefined,
    dataZoom: enableDataZoom
      ? [
          { type: 'inside', xAxisIndex: 0 },
          {
            type: 'slider',
            xAxisIndex: 0,
            bottom: 8,
            height: 24,
            borderColor: '#e2e8f0',
            backgroundColor: '#f8fafc',
            fillerColor: `${accentColor}1f`,
            handleStyle: { color: accentColor, borderColor: accentColor },
            textStyle: { color: '#64748b', fontSize: 10 },
          },
        ]
      : undefined,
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
        const dateKey = dates[first.dataIndex];
        if (!dateKey) return '';
        const hitEvents = eventsAtDate.get(dateKey) ?? [];
        const eventLines = hitEvents
          .map(
            (ev) =>
              `<div style="margin-top:4px;padding-top:4px;border-top:1px solid rgba(148,163,184,0.25);color:#fde68a;font-size:11px">★ ${ev.title}</div>`
          )
          .join('');

        if (hasOverlays) {
          const rows: string[] = [
            `<div style="font-weight:600;margin-bottom:5px;color:#e2e8f0">${dateKey}</div>`,
          ];
          const pObs = primaryByDate.get(dateKey);
          if (pObs) {
            const pVal = `${formatValue(pObs.value, series.unit)}${series.unit === '%' ? '' : ` ${localizedUnitLabel}`}`.trim();
            const rawHint =
              pObs.rawValue !== undefined && series.unit.includes('2019=100')
                ? ` <span style="color:#94a3b8;font-weight:400">(${pObs.rawValue.toLocaleString('en-US', { maximumFractionDigits: 2 })})</span>`
                : '';
            const pYoy = formatDelta(pObs.yoy, series.isRate);
            rows.push(
              `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:2px"><span style="display:inline-flex;align-items:center;gap:6px;color:#e2e8f0"><span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${accentColor};border:1px solid rgba(255,255,255,0.5)"></span>${primarySeriesName}</span><span><strong>${pVal}</strong>${rawHint} <span style="color:${(pObs.yoy ?? 0) >= 0 ? '#34d399' : '#fb7185'};font-weight:600">(${pYoy})</span></span></div>`
            );
          }
          filteredOverlays.forEach((ov, idx) => {
            const oObs = overlayMaps[idx].get(dateKey);
            if (!oObs) return;
            const oUnitDisp = localizeUnit(ov.unit, lang);
            const oVal = `${formatValue(oObs.value, ov.unit)}${ov.unit === '%' ? '' : ` ${oUnitDisp}`}`.trim();
            const rawHint =
              oObs.rawValue !== undefined && ov.unit.includes('2019=100')
                ? ` <span style="color:#94a3b8;font-weight:400">(${oObs.rawValue.toLocaleString('en-US', { maximumFractionDigits: 2 })})</span>`
                : '';
            const oYoy = formatDelta(oObs.yoy, ov.isRate);
            rows.push(
              `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:2px"><span style="display:inline-flex;align-items:center;gap:6px;color:#e2e8f0"><span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${ov.color};border:1px solid rgba(255,255,255,0.5)"></span>${ov.name}</span><span><strong>${oVal}</strong>${rawHint} <span style="color:${(oObs.yoy ?? 0) >= 0 ? '#34d399' : '#fb7185'};font-weight:600">(${oYoy})</span></span></div>`
            );
          });
          rows.push(eventLines);
          return rows.join('');
        }

        const obs = primaryByDate.get(dateKey);
        if (!obs) return '';
        const valStr = `${formatValue(obs.value, series.unit)} ${series.unit === '%' ? '' : localizedUnitLabel}`.trim();
        const yoyStr = formatDelta(obs.yoy, series.isRate);
        const popStr = formatDelta(obs.pop, series.isRate);
        const isForecastRow = Number(obs.date.slice(0, 4)) > currentYear;
        const forecastTag = isForecastRow
          ? ` <span style="color:#a5b4fc;font-weight:500">${t.imfForecastTag}</span>`
          : '';
        return [
          `<div style="font-weight:600;margin-bottom:4px;color:#e2e8f0">${obs.date}${forecastTag}</div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span>${t.levelTooltip}</span><strong>${valStr}</strong></div>`,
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
    series: seriesList,
  };
}

export const SeriesChartCard: React.FC<SeriesChartCardProps> = ({
  series,
  accentColor,
  timeframe,
  viewMode,
  events,
  showEvents,
  onSelectEvent,
  onOpenDetail,
  highlighted = false,
  className = '',
}) => {
  const { lang, t } = useI18n();
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartInstanceRef = useRef<echarts.ECharts | null>(null);
  const [isCompact, setIsCompact] = useState(false);

  // Enlarged lightbox state (independent from background page controls)
  const [expanded, setExpanded] = useState(false);
  const [modalTimeframe, setModalTimeframe] = useState<Timeframe>(timeframe);
  const [modalViewMode, setModalViewMode] = useState<ViewMode>(viewMode);
  const [modalShowEvents, setModalShowEvents] = useState<boolean>(showEvents);
  const [modalCompact, setModalCompact] = useState(false);
  const modalContainerRef = useRef<HTMLDivElement | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);

  const openExpanded = useCallback(() => {
    setModalTimeframe(timeframe);
    setModalViewMode(viewMode);
    setModalShowEvents(showEvents);
    setExpanded(true);
  }, [timeframe, viewMode, showEvents]);

  const filteredObs = useMemo(
    () => filterByTimeframe(series.observations, timeframe, series.frequency),
    [series.observations, timeframe, series.frequency]
  );

  const filteredOverlays = useMemo(
    () =>
      (series.overlaySeries ?? []).map((ov) => ({
        ...ov,
        observations: filterByTimeframe(ov.observations, timeframe, series.frequency),
      })),
    [series.overlaySeries, timeframe, series.frequency]
  );

  const modalFilteredObs = useMemo(
    () => filterByTimeframe(series.observations, modalTimeframe, series.frequency),
    [series.observations, modalTimeframe, series.frequency]
  );

  const modalFilteredOverlays = useMemo(
    () =>
      (series.overlaySeries ?? []).map((ov) => ({
        ...ov,
        observations: filterByTimeframe(ov.observations, modalTimeframe, series.frequency),
      })),
    [series.overlaySeries, modalTimeframe, series.frequency]
  );

  // Card ECharts lifecycle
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
    chart.setOption(
      buildSeriesOption({
        series,
        observations: filteredObs,
        filteredOverlays,
        accentColor,
        viewMode,
        events,
        showEvents,
        isCompact,
        enableDataZoom: false,
        lang,
        t,
      }),
      true
    );
  }, [filteredObs, filteredOverlays, viewMode, accentColor, series, isCompact, events, showEvents, lang, t]);

  // Enlarged Modal ECharts lifecycle
  useEffect(() => {
    if (!expanded) return;
    const el = modalContainerRef.current;
    if (!el) return;

    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    modalChartRef.current = chart;
    setModalCompact(el.clientWidth < 460);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setModalCompact(entry.contentRect.width < 460);
        chart.resize();
      }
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
    const chart = modalChartRef.current;
    if (!chart) return;
    chart.setOption(
      buildSeriesOption({
        series,
        observations: modalFilteredObs,
        filteredOverlays: modalFilteredOverlays,
        accentColor,
        viewMode: modalViewMode,
        events,
        showEvents: modalShowEvents,
        isCompact: modalCompact,
        enableDataZoom: true,
        lang,
        t,
      }),
      true
    );
  }, [
    expanded,
    modalFilteredObs,
    modalFilteredOverlays,
    modalViewMode,
    accentColor,
    series,
    modalCompact,
    events,
    modalShowEvents,
    lang,
    t,
  ]);

  const freshness = getFreshnessStyle(series.freshness, lang);
  const popShort =
    series.frequency === 'quarterly' ? 'QoQ' : series.frequency === 'annual' ? 'YoY' : 'MoM';
  const unitDisplay = localizeUnit(series.unit, lang);

  const displayLatest =
    series.latestValue !== null
      ? `${formatValue(series.latestValue, series.unit)}${series.unit === '%' ? '' : ` ${unitDisplay}`}`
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

  const handleDownloadCsv = () => {
    const deltaUnit = series.isRate ? 'pp' : '%';
    if (modalFilteredOverlays.length > 0) {
      const pName = series.primaryLabel || series.title;
      const pMap = new Map(modalFilteredObs.map((o) => [o.date, o]));
      const ovMaps = modalFilteredOverlays.map((ov) => new Map(ov.observations.map((o) => [o.date, o])));
      const allDates = Array.from(
        new Set([
          ...modalFilteredObs.map((o) => o.date),
          ...modalFilteredOverlays.flatMap((ov) => ov.observations.map((o) => o.date)),
        ])
      ).sort();
      const headers = [
        'Date',
        `${pName} (${series.unit})`,
        `${pName} YoY (${deltaUnit})`,
        ...modalFilteredOverlays.flatMap((ov) => [
          `${ov.name} (${ov.unit})`,
          `${ov.name} YoY (${ov.isRate ? 'pp' : '%'})`,
        ]),
      ];
      const rows = allDates.map((d) => {
        const p = pMap.get(d);
        return [
          d,
          p?.value ?? '',
          p?.yoy ?? '',
          ...ovMaps.flatMap((m) => {
            const o = m.get(d);
            return [o?.value ?? '', o?.yoy ?? ''];
          }),
        ];
      });
      downloadCsv(headers, rows, series.title);
      return;
    }

    downloadCsv(
      ['Date', `Level (${series.unit})`, `YoY (${deltaUnit})`, `${popShort} (${deltaUnit})`],
      modalFilteredObs.map((o) => [o.date, o.value, o.yoy, o.pop]),
      series.title
    );
  };

  return (
    <>
      <article
        id={`series-card-${series.id}`}
        className={`scroll-mt-32 flex flex-col rounded-2xl border bg-white p-4 shadow-xs transition-all hover:shadow-md sm:p-5 ${
          highlighted ? 'border-blue-500 ring-2 ring-blue-500/30' : 'border-slate-200/80'
        } ${className}`}
      >
        {/* Header row */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onOpenDetail(series)}
              className="group/title inline-flex min-h-[32px] max-w-full items-center gap-1.5 rounded-lg text-left transition-colors hover:text-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              title={t.methodologyTooltip}
            >
              <h3 className="text-sm font-bold leading-snug text-slate-900 underline-offset-2 group-hover/title:text-blue-600 group-hover/title:underline sm:text-base">
                {series.title}
              </h3>
              <Info className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-colors group-hover/title:text-blue-600" />
            </button>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{series.subtitle}</p>
          </div>

          {/* Latest KPI Pill + Non-Conflicting Expand Button */}
          <div className="flex items-center gap-2 sm:items-start">
            <div className="flex flex-1 flex-row items-baseline justify-between rounded-xl bg-slate-50 px-3 py-2 sm:flex-initial sm:flex-col sm:items-end sm:justify-start sm:text-right">
              <div className="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
                {displayLatest}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1.5 text-xs font-semibold">
                <span
                  className={`${yoyColor} ${
                    viewMode === 'yoy'
                      ? 'rounded-md bg-white px-1.5 py-0.5 shadow-2xs ring-1 ring-slate-200/90'
                      : viewMode === 'pop' && series.frequency !== 'annual'
                        ? 'hidden sm:inline'
                        : ''
                  }`}
                >
                  YoY {formatDelta(series.latestYoy, series.isRate)}
                </span>
                {series.frequency !== 'annual' && series.latestPop !== null && (
                  <span className="hidden text-slate-400 sm:inline">·</span>
                )}
                {series.frequency !== 'annual' && series.latestPop !== null && (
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

            <button
              type="button"
              onClick={openExpanded}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-500 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              aria-label={`${t.enlargeChart}: ${series.title}`}
              title={t.enlargeChart}
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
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
              {t.trackedSetLeaders}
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
                    <span
                      className={
                        c.yoyPct === null
                          ? 'text-slate-400'
                          : pos
                            ? 'text-emerald-600'
                            : 'text-rose-600'
                      }
                    >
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
              {localizeOrigin(series.origin, lang)}
            </span>
            <span className="text-slate-300">•</span>
            <span className="max-w-[200px] truncate sm:max-w-none" title={series.sourceName}>
              {series.sourceName}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-600">
              {t.latestPrefix} {series.latestDate ?? '—'}
            </span>
            <span className={`inline-flex items-center gap-1 font-semibold ${freshness.text}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${freshness.dot}`} />
              {freshness.label}
            </span>
          </div>
        </div>
      </article>

      {/* Click-to-Enlarge Lightbox Modal */}
      <ChartModalShell
        open={expanded}
        title={series.title}
        subtitle={series.subtitle}
        onClose={() => setExpanded(false)}
        onOpenMethodology={() => onOpenDetail(series)}
        onDownloadPng={() => downloadChartPng(modalChartRef.current, series.title)}
        onDownloadCsv={handleDownloadCsv}
        headerRight={
          <div className="hidden items-baseline gap-2 rounded-xl bg-slate-50 px-3 py-1.5 sm:inline-flex">
            <span className="text-sm font-extrabold text-slate-900">{displayLatest}</span>
            <span className={`text-xs font-semibold ${yoyColor}`}>
              YoY {formatDelta(series.latestYoy, series.isRate)}
            </span>
          </div>
        }
      >
        {/* Independent Modal Controls */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">{t.rangeLabel}</span>
            <div className="inline-flex flex-1 rounded-xl bg-slate-100 p-1 sm:flex-initial">
              {MODAL_TIMEFRAMES.map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => setModalTimeframe(tf.id)}
                  className={`min-h-[32px] flex-1 rounded-lg px-3 py-1 text-xs font-semibold transition-all sm:flex-initial ${
                    modalTimeframe === tf.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tf.id === 'ALL' ? t.rangeAll : tf.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">{t.viewLabel}</span>
            <div className="inline-flex flex-1 rounded-xl bg-slate-100 p-1 sm:flex-initial">
              {MODAL_VIEW_MODES.map((vm) => {
                const label =
                  vm.id === 'value' ? t.viewLevel : vm.id === 'yoy' ? t.viewYoy : t.viewPop;
                const shortLabel =
                  vm.id === 'value'
                    ? t.viewLevelShort
                    : vm.id === 'yoy'
                      ? t.viewYoyShort
                      : t.viewPopShort;
                return (
                  <button
                    key={vm.id}
                    type="button"
                    onClick={() => setModalViewMode(vm.id)}
                    className={`min-h-[32px] flex-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition-all sm:flex-initial sm:px-3 ${
                      modalViewMode === vm.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span className="sm:hidden">{shortLabel}</span>
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                );
              })}
            </div>

            {events.length > 0 && (
              <button
                type="button"
                onClick={() => setModalShowEvents((v) => !v)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                  modalShowEvents
                    ? 'border-amber-200 bg-amber-50 text-amber-800 shadow-2xs'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                }`}
              >
                <Flag className="h-3.5 w-3.5" />
                <span>{modalShowEvents ? t.eventsOn : t.eventsOff}</span>
              </button>
            )}
          </div>
        </div>

        {/* Tappable Policy & Event Pills inside Lightbox */}
        {modalShowEvents && events.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {events.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => onSelectEvent?.(ev)}
                className="inline-flex min-h-[28px] items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50/80 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-all hover:border-slate-300 hover:bg-white hover:shadow-2xs"
              >
                <span
                  className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-sm px-1 text-[10px] font-bold text-white"
                  style={{ backgroundColor: ev.color }}
                >
                  #{ev.badgeIndex}
                </span>
                <span className="text-slate-900">{ev.shortLabel}</span>
                <span className="text-slate-400">({formatEventDateRange(ev, lang)})</span>
              </button>
            ))}
          </div>
        )}

        {/* Enlarged Interactive Canvas with DataZoom */}
        <div
          ref={modalContainerRef}
          className="mt-3 h-[46vh] min-h-[340px] w-full sm:h-[54vh]"
          role="img"
          aria-label={`Enlarged ${series.title} trend chart`}
        />

        {/* Equity Basket Constituents inside Lightbox */}
        {series.constituents && series.constituents.length > 0 && (
          <div className="mt-3 border-t border-slate-100 pt-3">
            <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              {t.trackedSetLeaders}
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
                    <span
                      className={
                        c.yoyPct === null
                          ? 'text-slate-400'
                          : pos
                            ? 'text-emerald-600'
                            : 'text-rose-600'
                      }
                    >
                      {c.yoyPct === null ? '—' : `${pos ? '+' : ''}${c.yoyPct.toFixed(1)}%`}
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {/* Source & Freshness Footer */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1 font-medium text-slate-600">
              <OriginIcon className="h-3.5 w-3.5 text-slate-400" />
              {localizeOrigin(series.origin, lang)}
            </span>
            <span className="text-slate-300">•</span>
            <span>{series.sourceName}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-600">
              {t.latestPrefix} {series.latestDate ?? '—'}
            </span>
            <span className={`inline-flex items-center gap-1 font-semibold ${freshness.text}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${freshness.dot}`} />
              {freshness.label}
            </span>
          </div>
        </div>
      </ChartModalShell>
    </>
  );
};
