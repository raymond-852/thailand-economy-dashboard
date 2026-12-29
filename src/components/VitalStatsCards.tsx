import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Flag, HardDrive, Info, Maximize2 } from 'lucide-react';
import type {
  BirthsDeathsRow,
  MarriagesDivorcesRow,
  PolicyEvent,
  VitalStatsData,
} from '../types';
import { formatEventDateRange, resolvePeriodRange } from '../utils/events';
import { downloadChartPng, downloadCsv } from '../utils/export';
import { useI18n, type Language } from '../i18n/I18nContext';
import { localizeOrigin, type UiText } from '../i18n/ui';
import { ChartModalShell } from './ChartModalShell';

type NumberedPolicyEvent = PolicyEvent & { badgeIndex: number };

interface VitalStatsCardsProps {
  vitalStats: VitalStatsData;
  events: NumberedPolicyEvent[];
  showEvents: boolean;
  onSelectEvent?: (event: PolicyEvent) => void;
  onOpenBirthsDeathsDetail: () => void;
  onOpenMarriagesDetail: () => void;
}

type BirthDeathMode = 'bySex' | 'total';

function buildBirthsDeathsOption(params: {
  rows: BirthsDeathsRow[];
  mode: BirthDeathMode;
  compact: boolean;
  events: NumberedPolicyEvent[];
  showEvents: boolean;
  enableDataZoom: boolean;
  lang: Language;
  t: UiText;
}): echarts.EChartsOption {
  const { rows, mode, compact, events, showEvents, enableDataZoom, lang, t } = params;
  const years = rows.map((r) => r.year);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const covidArea: any[] = [];
  if (showEvents) {
    let placedPeriod = 0;
    for (const ev of events) {
      if (ev.kind === 'period') {
        const r = resolvePeriodRange(ev, years, 'annual');
        if (r) {
          const offsetY = (placedPeriod % 2) * (compact ? 13 : 15);
          placedPeriod += 1;
          covidArea.push([
            {
              name: compact ? `#${ev.badgeIndex}` : ev.shortLabel,
              xAxis: r[0],
              itemStyle: { color: `${ev.color}14` },
              label: {
                show: true,
                position: 'insideTop',
                offset: [0, offsetY],
                color: ev.color,
                fontSize: 10,
                fontWeight: 600,
              },
            },
            { xAxis: r[1] },
          ]);
        }
      }
    }
  }

  const series: echarts.SeriesOption[] =
    mode === 'bySex'
      ? [
          {
            name: t.maleBirths,
            type: 'bar',
            barMaxWidth: compact ? 9 : enableDataZoom ? 20 : 14,
            itemStyle: { color: '#2563eb', borderRadius: [3, 3, 0, 0] },
            markArea: covidArea.length ? { silent: true, data: covidArea } : undefined,
            data: rows.map((r) => Math.round(r.birthsMale / 1000)),
          },
          {
            name: t.femaleBirths,
            type: 'bar',
            barMaxWidth: compact ? 9 : enableDataZoom ? 20 : 14,
            itemStyle: { color: '#ec4899', borderRadius: [3, 3, 0, 0] },
            data: rows.map((r) => Math.round(r.birthsFemale / 1000)),
          },
          {
            name: t.maleDeaths,
            type: 'line',
            smooth: 0.2,
            symbolSize: 6,
            lineStyle: { width: 2.5, color: '#0f172a' },
            itemStyle: { color: '#0f172a' },
            data: rows.map((r) => Math.round(r.deathsMale / 1000)),
          },
          {
            name: t.femaleDeaths,
            type: 'line',
            smooth: 0.2,
            symbolSize: 6,
            lineStyle: { width: 2.5, color: '#d97706', type: 'dashed' },
            itemStyle: { color: '#d97706' },
            data: rows.map((r) => Math.round(r.deathsFemale / 1000)),
          },
        ]
      : [
          {
            name: t.totalBirths,
            type: 'bar',
            barMaxWidth: compact ? 12 : enableDataZoom ? 24 : 18,
            itemStyle: { color: '#10b981', borderRadius: [3, 3, 0, 0] },
            markArea: covidArea.length ? { silent: true, data: covidArea } : undefined,
            data: rows.map((r) => Math.round(r.birthsTotal / 1000)),
          },
          {
            name: t.totalDeaths,
            type: 'bar',
            barMaxWidth: compact ? 12 : enableDataZoom ? 24 : 18,
            itemStyle: { color: '#f43f5e', borderRadius: [3, 3, 0, 0] },
            data: rows.map((r) => Math.round(r.deathsTotal / 1000)),
          },
          {
            name: t.naturalBalanceLabel,
            type: 'line',
            yAxisIndex: 1,
            smooth: 0.2,
            symbolSize: 6,
            lineStyle: { width: 2.25, color: '#334155' },
            itemStyle: { color: '#334155' },
            markLine: {
              silent: true,
              symbol: ['none', 'none'],
              lineStyle: { color: '#94a3b8', type: 'dotted', width: 1.5 },
              label: { show: false },
              data: [{ yAxis: 0 }],
            },
            data: rows.map((r) => Math.round(r.naturalBalance / 1000)),
          },
        ];

  return {
    animationDuration: 350,
    grid: {
      top: compact ? 46 : 36,
      right: mode === 'total' ? (compact ? 38 : 48) : compact ? 10 : 16,
      bottom: enableDataZoom ? 66 : 26,
      left: compact ? 40 : 48,
    },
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
            fillerColor: 'rgba(15, 118, 110, 0.12)',
            handleStyle: { color: '#0f766e', borderColor: '#0f766e' },
            textStyle: { color: '#64748b', fontSize: 10 },
          },
        ]
      : undefined,
    legend: {
      top: 0,
      itemWidth: 12,
      itemHeight: 8,
      textStyle: { color: '#475569', fontSize: compact ? 10 : 11 },
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      confine: true,
      backgroundColor: 'rgba(15, 23, 42, 0.94)',
      borderWidth: 0,
      textStyle: { color: '#f8fafc', fontSize: compact ? 11 : 12 },
      formatter: (params: unknown) => {
        const arr = Array.isArray(params) ? params : [params];
        const first = arr[0] as { dataIndex?: number } | undefined;
        if (!first || first.dataIndex === undefined) return '';
        const row = rows[first.dataIndex];
        if (!row) return '';
        const netSign = row.naturalBalance >= 0 ? '+' : '';
        const netColor = row.naturalBalance >= 0 ? '#34d399' : '#fb7185';
        const headerTitle =
          lang === 'th' ? `สถิติชีพไทย (${row.year})` : `Thailand Vital Stats (${row.year})`;
        return [
          `<div style="font-weight:700;margin-bottom:4px">${headerTitle}</div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span>${t.totalBirths}:</span><strong>${row.birthsTotal.toLocaleString()}</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px;color:#93c5fd"><span>• ${t.maleLabel} / ${t.femaleLabel}:</span><span>${row.birthsMale.toLocaleString()} / ${row.birthsFemale.toLocaleString()}</span></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px;margin-top:3px"><span>${t.totalDeaths}:</span><strong>${row.deathsTotal.toLocaleString()}</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px;color:#fcd34d"><span>• ${t.maleLabel} / ${t.femaleLabel}:</span><span>${row.deathsMale.toLocaleString()} / ${row.deathsFemale.toLocaleString()}</span></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px;margin-top:4px;padding-top:4px;border-top:1px solid rgba(148,163,184,0.25)"><span>${t.naturalBalanceLabel}:</span><strong style="color:${netColor}">${netSign}${row.naturalBalance.toLocaleString()}</strong></div>`,
        ].join('');
      },
    },
    xAxis: {
      type: 'category',
      data: years,
      axisLine: { lineStyle: { color: '#e2e8f0' } },
      axisTick: { show: false },
      axisLabel: { color: '#64748b', fontSize: compact ? 10 : 11 },
    },
    yAxis:
      mode === 'total'
        ? [
            {
              type: 'value',
              splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
              axisLabel: { color: '#64748b', fontSize: 10, formatter: '{value}K' },
            },
            {
              type: 'value',
              splitLine: { show: false },
              axisLabel: {
                color: '#475569',
                fontSize: 10,
                formatter: (v: number) => `${v > 0 ? '+' : ''}${v}K`,
              },
            },
          ]
        : {
            type: 'value',
            splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
            axisLabel: { color: '#64748b', fontSize: 10, formatter: '{value}K' },
          },
    series,
  };
}

function buildMarriagesOption(params: {
  rows: MarriagesDivorcesRow[];
  compact: boolean;
  events: NumberedPolicyEvent[];
  showEvents: boolean;
  enableDataZoom: boolean;
  lang: Language;
  t: UiText;
}): echarts.EChartsOption {
  const { rows, compact, events, showEvents, enableDataZoom, lang, t } = params;
  const mdYears = rows.map((r) => r.year);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mdCovidArea: any[] = [];
  if (showEvents) {
    let placedPeriod = 0;
    for (const ev of events) {
      if (ev.kind === 'period') {
        const r = resolvePeriodRange(ev, mdYears, 'annual');
        if (r) {
          const offsetY = (placedPeriod % 2) * (compact ? 13 : 15);
          placedPeriod += 1;
          mdCovidArea.push([
            {
              name: compact ? `#${ev.badgeIndex}` : ev.shortLabel,
              xAxis: r[0],
              itemStyle: { color: `${ev.color}14` },
              label: {
                show: true,
                position: 'insideTop',
                offset: [0, offsetY],
                color: ev.color,
                fontSize: 10,
                fontWeight: 600,
              },
            },
            { xAxis: r[1] },
          ]);
        }
      }
    }
  }

  return {
    animationDuration: 350,
    grid: {
      top: compact ? 44 : 36,
      right: compact ? 38 : 48,
      bottom: enableDataZoom ? 66 : 26,
      left: compact ? 40 : 48,
    },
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
            fillerColor: 'rgba(13, 148, 136, 0.12)',
            handleStyle: { color: '#0d9488', borderColor: '#0d9488' },
            textStyle: { color: '#64748b', fontSize: 10 },
          },
        ]
      : undefined,
    legend: {
      top: 0,
      itemWidth: 12,
      itemHeight: 8,
      textStyle: { color: '#475569', fontSize: compact ? 10 : 11 },
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      confine: true,
      backgroundColor: 'rgba(15, 23, 42, 0.94)',
      borderWidth: 0,
      textStyle: { color: '#f8fafc', fontSize: compact ? 11 : 12 },
      formatter: (params: unknown) => {
        const arr = Array.isArray(params) ? params : [params];
        const first = arr[0] as { dataIndex?: number } | undefined;
        if (!first || first.dataIndex === undefined) return '';
        const row = rows[first.dataIndex];
        if (!row) return '';
        const headerTitle =
          lang === 'th' ? `สถิติการสมรสและหย่าร้าง (${row.year})` : `Family Formation (${row.year})`;
        const couplesWord = lang === 'th' ? 'คู่' : 'couples';
        return [
          `<div style="font-weight:700;margin-bottom:4px">${headerTitle}</div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#2dd4bf">${t.marriagesLabel}:</span><strong>${row.marriages.toLocaleString()} ${couplesWord}</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#fb7185">${t.divorcesLabel}:</span><strong>${row.divorces.toLocaleString()} ${couplesWord}</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px;margin-top:4px;padding-top:4px;border-top:1px solid rgba(148,163,184,0.25)"><span>${t.divorceRatioLabel}:</span><strong style="color:#fbbf24">${row.divorceToMarriagePct.toFixed(1)}%</strong></div>`,
        ].join('');
      },
    },
    xAxis: {
      type: 'category',
      data: mdYears,
      axisLine: { lineStyle: { color: '#e2e8f0' } },
      axisTick: { show: false },
      axisLabel: { color: '#64748b', fontSize: compact ? 10 : 11 },
    },
    yAxis: [
      {
        type: 'value',
        splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
        axisLabel: { color: '#64748b', fontSize: 10, formatter: '{value}K' },
      },
      {
        type: 'value',
        min: 20,
        max: 70,
        splitLine: { show: false },
        axisLabel: { color: '#d97706', fontSize: 10, formatter: '{value}%' },
      },
    ],
    series: [
      {
        name: t.marriagesLabel,
        type: 'bar',
        barMaxWidth: compact ? 12 : enableDataZoom ? 24 : 18,
        itemStyle: { color: '#0d9488', borderRadius: [3, 3, 0, 0] },
        markArea: mdCovidArea.length ? { silent: true, data: mdCovidArea } : undefined,
        data: rows.map((r) => Math.round(r.marriages / 1000)),
      },
      {
        name: t.divorcesLabel,
        type: 'bar',
        barMaxWidth: compact ? 12 : enableDataZoom ? 24 : 18,
        itemStyle: { color: '#f43f5e', borderRadius: [3, 3, 0, 0] },
        data: rows.map((r) => Math.round(r.divorces / 1000)),
      },
      {
        name: t.divorceToMarriagePct,
        type: 'line',
        yAxisIndex: 1,
        smooth: 0.25,
        symbolSize: 6,
        lineStyle: { width: 2.5, color: '#d97706' },
        itemStyle: { color: '#d97706' },
        data: rows.map((r) => r.divorceToMarriagePct),
      },
    ],
  };
}

export const VitalStatsCards: React.FC<VitalStatsCardsProps> = ({
  vitalStats,
  events,
  showEvents,
  onSelectEvent,
  onOpenBirthsDeathsDetail,
  onOpenMarriagesDetail,
}) => {
  const { lang, t } = useI18n();
  const mShort = lang === 'th' ? 'ช' : 'M';
  const fShort = lang === 'th' ? 'ญ' : 'F';
  const couplesWord = lang === 'th' ? 'คู่' : 'couples';
  const ofMarriagesText = lang === 'th' ? 'ของการสมรส' : 'of marriages';
  const civilRegistryLabel = lang === 'th' ? 'ทะเบียนราษฎรรายปี' : 'Annual Civil Registry';
  const sourceOrgLabel = lang === 'th' ? 'กรมการปกครอง (DOPA) / สสช.' : 'DOPA / NSO Thailand';
  const [bdMode, setBdMode] = useState<BirthDeathMode>('bySex');
  const [bdCompact, setBdCompact] = useState(false);
  const [mdCompact, setMdCompact] = useState(false);

  // Enlarged lightbox independent state
  const [expandedChart, setExpandedChart] = useState<'bd' | 'md' | null>(null);
  const [modalBdMode, setModalBdMode] = useState<BirthDeathMode>('bySex');
  const [modalShowEvents, setModalShowEvents] = useState<boolean>(showEvents);
  const [modalCompact, setModalCompact] = useState(false);

  const bdContainerRef = useRef<HTMLDivElement | null>(null);
  const bdChartRef = useRef<echarts.ECharts | null>(null);
  const mdContainerRef = useRef<HTMLDivElement | null>(null);
  const mdChartRef = useRef<echarts.ECharts | null>(null);
  const modalContainerRef = useRef<HTMLDivElement | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);

  const bdRows = vitalStats.birthsDeaths;
  const mdRows = vitalStats.marriagesDivorces;
  const latestBD = bdRows[bdRows.length - 1];
  const latestMD = mdRows[mdRows.length - 1];

  const periodEvents = events.filter((ev) => ev.kind === 'period');

  const openBdModal = useCallback(() => {
    setModalBdMode(bdMode);
    setModalShowEvents(showEvents);
    setExpandedChart('bd');
  }, [bdMode, showEvents]);

  const openMdModal = useCallback(() => {
    setModalShowEvents(showEvents);
    setExpandedChart('md');
  }, [showEvents]);

  // Births & Deaths ECharts lifecycle
  useEffect(() => {
    const el = bdContainerRef.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    bdChartRef.current = chart;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setBdCompact(entry.contentRect.width < 460);
        chart.resize();
      }
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.dispose();
      bdChartRef.current = null;
    };
  }, []);

  // Marriages & Divorces ECharts lifecycle
  useEffect(() => {
    const el = mdContainerRef.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    mdChartRef.current = chart;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setMdCompact(entry.contentRect.width < 460);
        chart.resize();
      }
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.dispose();
      mdChartRef.current = null;
    };
  }, []);

  // Render Births & Deaths card chart
  useEffect(() => {
    const chart = bdChartRef.current;
    if (!chart || bdRows.length === 0) return;
    chart.setOption(
      buildBirthsDeathsOption({
        rows: bdRows,
        mode: bdMode,
        compact: bdCompact,
        events,
        showEvents,
        enableDataZoom: false,
        lang,
        t,
      }),
      true
    );
  }, [bdRows, bdMode, bdCompact, events, showEvents, lang, t]);

  // Render Marriages & Divorces card chart
  useEffect(() => {
    const chart = mdChartRef.current;
    if (!chart || mdRows.length === 0) return;
    chart.setOption(
      buildMarriagesOption({
        rows: mdRows,
        compact: mdCompact,
        events,
        showEvents,
        enableDataZoom: false,
        lang,
        t,
      }),
      true
    );
  }, [mdRows, mdCompact, events, showEvents, lang, t]);

  // Enlarged Modal ECharts lifecycle
  useEffect(() => {
    if (!expandedChart) return;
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
  }, [expandedChart]);

  // Render Enlarged Modal chart
  useEffect(() => {
    if (!expandedChart) return;
    const chart = modalChartRef.current;
    if (!chart) return;
    if (expandedChart === 'bd' && bdRows.length > 0) {
      chart.setOption(
        buildBirthsDeathsOption({
          rows: bdRows,
          mode: modalBdMode,
          compact: modalCompact,
          events,
          showEvents: modalShowEvents,
          enableDataZoom: true,
          lang,
          t,
        }),
        true
      );
    } else if (expandedChart === 'md' && mdRows.length > 0) {
      chart.setOption(
        buildMarriagesOption({
          rows: mdRows,
          compact: modalCompact,
          events,
          showEvents: modalShowEvents,
          enableDataZoom: true,
          lang,
          t,
        }),
        true
      );
    }
  }, [expandedChart, bdRows, mdRows, modalBdMode, modalCompact, events, modalShowEvents, lang, t]);

  const handleDownloadCsv = () => {
    if (expandedChart === 'bd') {
      downloadCsv(
        [
          'Year',
          'Total Births',
          'Male Births',
          'Female Births',
          'Total Deaths',
          'Male Deaths',
          'Female Deaths',
          'Natural Balance',
        ],
        bdRows.map((r) => [
          r.year,
          r.birthsTotal,
          r.birthsMale,
          r.birthsFemale,
          r.deathsTotal,
          r.deathsMale,
          r.deathsFemale,
          r.naturalBalance,
        ]),
        'Registered Births and Deaths by Sex'
      );
    } else if (expandedChart === 'md') {
      downloadCsv(
        ['Year', 'Marriages', 'Divorces', 'Divorce-to-Marriage (%)'],
        mdRows.map((r) => [r.year, r.marriages, r.divorces, r.divorceToMarriagePct]),
        'Registered Marriages vs Divorces'
      );
    }
  };

  return (
    <>
      {/* 1. Births vs Deaths by Sex Card */}
      {latestBD && (
        <article className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition-shadow hover:shadow-md sm:p-5">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={onOpenBirthsDeathsDetail}
                className="group/title inline-flex min-h-[32px] max-w-full items-center gap-1.5 rounded-lg text-left transition-colors hover:text-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                title={t.methodologyTooltip}
              >
                <h3 className="text-sm font-bold leading-snug text-slate-900 underline-offset-2 group-hover/title:text-blue-600 group-hover/title:underline sm:text-base">
                  {t.birthsDeathsTitle}
                </h3>
                <Info className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-colors group-hover/title:text-blue-600" />
              </button>
              <p className="mt-0.5 text-xs text-slate-500">
                {t.birthsDeathsSub}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2 self-start">
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setBdMode('bySex')}
                  className={`min-h-[30px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                    bdMode === 'bySex'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.modeBySex}
                </button>
                <button
                  type="button"
                  onClick={() => setBdMode('total')}
                  className={`min-h-[30px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                    bdMode === 'total'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.modeTotalNet}
                </button>
              </div>

              <button
                type="button"
                onClick={openBdModal}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-500 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                aria-label={t.enlargeChart}
                title={t.enlargeChart}
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* KPI Strip */}
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-blue-50/70 px-2.5 py-2">
              <div className="text-[10px] font-medium text-blue-700">{t.birthsLabel} ({latestBD.year})</div>
              <div className="text-sm font-extrabold text-blue-950">
                {(latestBD.birthsTotal / 1000).toFixed(1)}K
              </div>
              <div className="text-[10px] text-blue-700/80">
                {mShort} {(latestBD.birthsMale / 1000).toFixed(0)}K · {fShort} {(latestBD.birthsFemale / 1000).toFixed(0)}K
              </div>
            </div>
            <div className="rounded-xl bg-slate-100/80 px-2.5 py-2">
              <div className="text-[10px] font-medium text-slate-600">{t.deathsLabel} ({latestBD.year})</div>
              <div className="text-sm font-extrabold text-slate-900">
                {(latestBD.deathsTotal / 1000).toFixed(1)}K
              </div>
              <div className="text-[10px] text-slate-600">
                {mShort} {(latestBD.deathsMale / 1000).toFixed(0)}K · {fShort} {(latestBD.deathsFemale / 1000).toFixed(0)}K
              </div>
            </div>
            <div className="rounded-xl bg-rose-50/80 px-2.5 py-2">
              <div className="text-[10px] font-medium text-rose-700">{t.naturalBalanceLabel}</div>
              <div className="text-sm font-extrabold text-rose-700">
                {latestBD.naturalBalance >= 0 ? '+' : ''}
                {(latestBD.naturalBalance / 1000).toFixed(1)}K
              </div>
              <div className="text-[10px] text-rose-700/80">
                {lang === 'th' ? `ชายเสียชีวิต ${latestBD.deathMaleSharePct}%` : `Male deaths ${latestBD.deathMaleSharePct}%`}
              </div>
            </div>
          </div>

          <div
            ref={bdContainerRef}
            className="mt-3 h-[250px] w-full sm:h-[275px]"
            role="img"
            aria-label={t.birthsDeathsTitle}
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1 font-medium text-slate-600">
              <HardDrive className="h-3 w-3 text-slate-400" />
              {localizeOrigin(vitalStats.origin, lang)} · {sourceOrgLabel}
            </span>
            <div className="flex items-center gap-2">
              <span className="font-medium text-slate-600">{t.latestPrefix} {latestBD.year}</span>
              <span className="inline-flex items-center gap-1 font-semibold text-indigo-700">
                <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                {civilRegistryLabel}
              </span>
            </div>
          </div>
        </article>
      )}

      {/* 2. Registered Marriages vs Divorces Card */}
      {latestMD && (
        <article className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition-shadow hover:shadow-md sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={onOpenMarriagesDetail}
                className="group/title inline-flex min-h-[32px] max-w-full items-center gap-1.5 rounded-lg text-left transition-colors hover:text-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                title={t.methodologyTooltip}
              >
                <h3 className="text-sm font-bold leading-snug text-slate-900 underline-offset-2 group-hover/title:text-blue-600 group-hover/title:underline sm:text-base">
                  {t.marriagesTitle}
                </h3>
                <Info className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-colors group-hover/title:text-blue-600" />
              </button>
              <p className="mt-0.5 text-xs text-slate-500">
                {t.marriagesSub}
              </p>
            </div>

            <button
              type="button"
              onClick={openMdModal}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-500 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              aria-label={t.enlargeChart}
              title={t.enlargeChart}
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* KPI Strip */}
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-teal-50/70 px-2.5 py-2">
              <div className="text-[10px] font-medium text-teal-700">{t.marriagesLabel} ({latestMD.year})</div>
              <div className="text-sm font-extrabold text-teal-950">
                {(latestMD.marriages / 1000).toFixed(1)}K
              </div>
              <div className="text-[10px] text-teal-700/80">{couplesWord}</div>
            </div>
            <div className="rounded-xl bg-rose-50/70 px-2.5 py-2">
              <div className="text-[10px] font-medium text-rose-700">{t.divorcesLabel} ({latestMD.year})</div>
              <div className="text-sm font-extrabold text-rose-950">
                {(latestMD.divorces / 1000).toFixed(1)}K
              </div>
              <div className="text-[10px] text-rose-700/80">{couplesWord}</div>
            </div>
            <div className="rounded-xl bg-amber-50/80 px-2.5 py-2">
              <div className="text-[10px] font-medium text-amber-800">{t.divorceRatioLabel}</div>
              <div className="text-sm font-extrabold text-amber-950">
                {latestMD.divorceToMarriagePct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-amber-800/80">{ofMarriagesText}</div>
            </div>
          </div>

          <div
            ref={mdContainerRef}
            className="mt-3 h-[250px] w-full sm:h-[275px]"
            role="img"
            aria-label={t.marriagesTitle}
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1 font-medium text-slate-600">
              <HardDrive className="h-3 w-3 text-slate-400" />
              {localizeOrigin(vitalStats.origin, lang)} · {sourceOrgLabel}
            </span>
            <div className="flex items-center gap-2">
              <span className="font-medium text-slate-600">{t.latestPrefix} {latestMD.year}</span>
              <span className="inline-flex items-center gap-1 font-semibold text-indigo-700">
                <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                {civilRegistryLabel}
              </span>
            </div>
          </div>
        </article>
      )}

      {/* Click-to-Enlarge Lightbox Modal for Vital Stats */}
      <ChartModalShell
        open={expandedChart !== null}
        title={expandedChart === 'bd' ? t.birthsDeathsTitle : t.marriagesTitle}
        subtitle={expandedChart === 'bd' ? t.birthsDeathsSub : t.marriagesSub}
        onClose={() => setExpandedChart(null)}
        onOpenMethodology={
          expandedChart === 'bd' ? onOpenBirthsDeathsDetail : onOpenMarriagesDetail
        }
        onDownloadPng={() =>
          downloadChartPng(
            modalChartRef.current,
            expandedChart === 'bd'
              ? 'Registered Births and Deaths by Sex'
              : 'Registered Marriages vs Divorces'
          )
        }
        onDownloadCsv={handleDownloadCsv}
      >
        {/* Independent Modal Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {expandedChart === 'bd' ? (
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setModalBdMode('bySex')}
                className={`min-h-[32px] rounded-lg px-3 py-1 text-xs font-semibold transition-all ${
                  modalBdMode === 'bySex'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.modeBySex}
              </button>
              <button
                type="button"
                onClick={() => setModalBdMode('total')}
                className={`min-h-[32px] rounded-lg px-3 py-1 text-xs font-semibold transition-all ${
                  modalBdMode === 'total'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.modeTotalNet}
              </button>
            </div>
          ) : (
            <div />
          )}

          {periodEvents.length > 0 && (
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

        {/* Tappable Event Pills */}
        {modalShowEvents && periodEvents.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {periodEvents.map((ev) => (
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

        {/* KPI Strip */}
        {expandedChart === 'bd' && latestBD && (
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-blue-50/70 px-3 py-2">
              <div className="text-[11px] font-medium text-blue-700">{t.birthsLabel} ({latestBD.year})</div>
              <div className="text-sm font-extrabold text-blue-950">
                {(latestBD.birthsTotal / 1000).toFixed(1)}K
              </div>
              <div className="text-[11px] text-blue-700/80">
                {mShort} {(latestBD.birthsMale / 1000).toFixed(0)}K · {fShort} {(latestBD.birthsFemale / 1000).toFixed(0)}K
              </div>
            </div>
            <div className="rounded-xl bg-slate-100/80 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-600">{t.deathsLabel} ({latestBD.year})</div>
              <div className="text-sm font-extrabold text-slate-900">
                {(latestBD.deathsTotal / 1000).toFixed(1)}K
              </div>
              <div className="text-[11px] text-slate-600">
                {mShort} {(latestBD.deathsMale / 1000).toFixed(0)}K · {fShort} {(latestBD.deathsFemale / 1000).toFixed(0)}K
              </div>
            </div>
            <div className="rounded-xl bg-rose-50/80 px-3 py-2">
              <div className="text-[11px] font-medium text-rose-700">{t.naturalBalanceLabel}</div>
              <div className="text-sm font-extrabold text-rose-700">
                {latestBD.naturalBalance >= 0 ? '+' : ''}
                {(latestBD.naturalBalance / 1000).toFixed(1)}K
              </div>
              <div className="text-[11px] text-rose-700/80">
                {lang === 'th' ? `ชายเสียชีวิต ${latestBD.deathMaleSharePct}%` : `Male deaths ${latestBD.deathMaleSharePct}%`}
              </div>
            </div>
          </div>
        )}

        {expandedChart === 'md' && latestMD && (
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-teal-50/70 px-3 py-2">
              <div className="text-[11px] font-medium text-teal-700">
                {t.marriagesLabel} ({latestMD.year})
              </div>
              <div className="text-sm font-extrabold text-teal-950">
                {(latestMD.marriages / 1000).toFixed(1)}K
              </div>
              <div className="text-[11px] text-teal-700/80">{couplesWord}</div>
            </div>
            <div className="rounded-xl bg-rose-50/70 px-3 py-2">
              <div className="text-[11px] font-medium text-rose-700">
                {t.divorcesLabel} ({latestMD.year})
              </div>
              <div className="text-sm font-extrabold text-rose-950">
                {(latestMD.divorces / 1000).toFixed(1)}K
              </div>
              <div className="text-[11px] text-rose-700/80">{couplesWord}</div>
            </div>
            <div className="rounded-xl bg-amber-50/80 px-3 py-2">
              <div className="text-[11px] font-medium text-amber-800">{t.divorceRatioLabel}</div>
              <div className="text-sm font-extrabold text-amber-950">
                {latestMD.divorceToMarriagePct.toFixed(1)}%
              </div>
              <div className="text-[11px] text-amber-800/80">{ofMarriagesText}</div>
            </div>
          </div>
        )}

        {/* Enlarged Interactive Canvas with DataZoom */}
        <div
          ref={modalContainerRef}
          className="mt-3 h-[46vh] min-h-[340px] w-full sm:h-[54vh]"
          role="img"
          aria-label={expandedChart === 'bd' ? t.birthsDeathsTitle : t.marriagesTitle}
        />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1 font-medium text-slate-600">
            <HardDrive className="h-3.5 w-3.5 text-slate-400" />
            {localizeOrigin(vitalStats.origin, lang)} · {sourceOrgLabel}
          </span>
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-600">
              {t.latestPrefix} {expandedChart === 'bd' ? latestBD?.year : latestMD?.year}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-indigo-700">
              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
              {civilRegistryLabel}
            </span>
          </div>
        </div>
      </ChartModalShell>
    </>
  );
};
