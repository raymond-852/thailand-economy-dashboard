import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Cloud, GitCompareArrows, Info, Maximize2 } from 'lucide-react';
import type { PopulationPyramidData, PyramidYearSnapshot } from '../types';
import { useI18n, type Language } from '../i18n/I18nContext';
import { localizeOrigin, type UiText } from '../i18n/ui';
import { downloadChartPng, downloadCsv } from '../utils/export';
import { ChartModalShell } from './ChartModalShell';

interface PopulationPyramidCardProps {
  pyramid: PopulationPyramidData;
  onOpenDetail: () => void;
}

type PyramidUnit = 'millions' | 'percent';

function buildPyramidOption(params: {
  snapshot: PyramidYearSnapshot;
  baseSnap?: PyramidYearSnapshot;
  selectedYear: string;
  baselineYear: string;
  unit: PyramidUnit;
  compareBaseline: boolean;
  isCompact: boolean;
  fixedBoundM: number;
  fixedBoundPct: number;
  lang: Language;
  t: UiText;
}): echarts.EChartsOption {
  const {
    snapshot,
    baseSnap,
    selectedYear,
    baselineYear,
    unit,
    compareBaseline,
    isCompact,
    fixedBoundM,
    fixedBoundPct,
    lang,
    t,
  } = params;

  const mUnit = lang === 'th' ? ' ล้าน' : 'M';
  const mShort = lang === 'th' ? 'ช' : 'M';
  const fShort = lang === 'th' ? 'ญ' : 'F';

  const ageLabels = snapshot.brackets.map((b) => b.ageGroup);
  const maleVals = snapshot.brackets.map((b) => (unit === 'millions' ? -b.maleM : -b.malePct));
  const femaleVals = snapshot.brackets.map((b) => (unit === 'millions' ? b.femaleM : b.femalePct));

  const showCompare = Boolean(compareBaseline && baseSnap && selectedYear !== baselineYear);
  const baseMaleVals = showCompare
    ? baseSnap!.brackets.map((b) => (unit === 'millions' ? -b.maleM : -b.malePct))
    : [];
  const baseFemaleVals = showCompare
    ? baseSnap!.brackets.map((b) => (unit === 'millions' ? b.femaleM : b.femalePct))
    : [];

  const axisBound = unit === 'millions' ? fixedBoundM : fixedBoundPct;
  const xInterval =
    unit === 'millions' ? (axisBound <= 3.5 ? 0.5 : 1) : axisBound <= 6 ? 1 : 2;

  const seriesList: echarts.SeriesOption[] = [
    {
      name: `${t.maleLabel} (${selectedYear})`,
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
      name: `${t.femaleLabel} (${selectedYear})`,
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
        name: `${t.maleLabel} (${baselineYear})`,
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
        name: `${t.femaleLabel} (${baselineYear})`,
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

  return {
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
        const baseB = showCompare ? baseSnap!.brackets[first.dataIndex] : null;
        const compareLine = baseB
          ? `<div style="margin-top:4px;padding-top:4px;border-top:1px solid rgba(148,163,184,0.25);color:#cbd5e1;font-size:11px">${baselineYear}: ${mShort} ${baseB.maleM.toFixed(2)}${mUnit} (${baseB.malePct}%) · ${fShort} ${baseB.femaleM.toFixed(2)}${mUnit} (${baseB.femalePct}%)</div>`
          : '';
        return [
          `<div style="font-weight:700;margin-bottom:4px">${t.ageGroupPrefix} ${b.ageGroup} (${selectedYear})</div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#60a5fa">${t.maleLabel}:</span><strong>${b.maleM.toFixed(2)}${mUnit} (${b.malePct}%)</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#fb7185">${t.femaleLabel}:</span><strong>${b.femaleM.toFixed(2)}${mUnit} (${b.femalePct}%)</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px;margin-top:2px"><span>${t.totalPopLabel}:</span><strong>${totBracket}${mUnit} (${totPct}%)</strong></div>`,
          compareLine,
        ].join('');
      },
    },
    xAxis: {
      type: 'value',
      min: -axisBound,
      max: axisBound,
      interval: xInterval,
      splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
      axisLabel: {
        color: '#64748b',
        fontSize: isCompact ? 10 : 11,
        formatter: (v: number) => {
          const abs = Math.abs(v);
          return unit === 'millions' ? `${abs.toFixed(abs % 1 === 0 ? 0 : 1)}${lang === 'th' ? ' ล.' : 'M'}` : `${abs}%`;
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
  };
}

export const PopulationPyramidCard: React.FC<PopulationPyramidCardProps> = ({
  pyramid,
  onOpenDetail,
}) => {
  const { lang, t } = useI18n();
  const mUnit = lang === 'th' ? ' ล้าน' : 'M';
  const structuralLabel = lang === 'th' ? 'โครงสร้างรายปี' : 'Annual Structural';
  const [selectedYear, setSelectedYear] = useState<string>(pyramid.latestYear);
  const [unit, setUnit] = useState<PyramidUnit>('millions');
  const [compareBaseline, setCompareBaseline] = useState<boolean>(true);
  const [isCompact, setIsCompact] = useState(false);

  // Enlarged lightbox independent state
  const [expanded, setExpanded] = useState(false);
  const [modalYear, setModalYear] = useState<string>(pyramid.latestYear);
  const [modalUnit, setModalUnit] = useState<PyramidUnit>('millions');
  const [modalCompare, setModalCompare] = useState<boolean>(true);
  const [modalCompact, setModalCompact] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const modalContainerRef = useRef<HTMLDivElement | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);

  const baselineYear = pyramid.years[0];
  const snapshot = pyramid.byYear[selectedYear] ?? pyramid.byYear[pyramid.latestYear];
  const baseSnap = pyramid.byYear[baselineYear];
  const modalSnapshot = pyramid.byYear[modalYear] ?? pyramid.byYear[pyramid.latestYear];

  // Uniform global X-axis bounds across all snapshot years so toggling years keeps axis stationary
  const { fixedBoundM, fixedBoundPct } = useMemo(() => {
    let maxM = 1;
    let maxPct = 1;
    for (const snap of Object.values(pyramid.byYear)) {
      for (const b of snap.brackets) {
        maxM = Math.max(maxM, b.maleM, b.femaleM);
        maxPct = Math.max(maxPct, b.malePct, b.femalePct);
      }
    }
    return {
      fixedBoundM: Math.ceil(maxM * 1.12 * 2) / 2,
      fixedBoundPct: Math.ceil(maxPct * 1.12),
    };
  }, [pyramid.byYear]);

  const openExpanded = useCallback(() => {
    setModalYear(selectedYear);
    setModalUnit(unit);
    setModalCompare(compareBaseline);
    setExpanded(true);
  }, [selectedYear, unit, compareBaseline]);

  // Card ECharts lifecycle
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
    chart.setOption(
      buildPyramidOption({
        snapshot,
        baseSnap,
        selectedYear,
        baselineYear,
        unit,
        compareBaseline,
        isCompact,
        fixedBoundM,
        fixedBoundPct,
        lang,
        t,
      }),
      true
    );
  }, [snapshot, baseSnap, selectedYear, baselineYear, unit, compareBaseline, isCompact, fixedBoundM, fixedBoundPct, lang, t]);

  // Enlarged Modal ECharts lifecycle
  useEffect(() => {
    if (!expanded) return;
    const el = modalContainerRef.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    modalChartRef.current = chart;
    setModalCompact(el.clientWidth < 520);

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
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;
    const chart = modalChartRef.current;
    if (!chart || !modalSnapshot) return;
    chart.setOption(
      buildPyramidOption({
        snapshot: modalSnapshot,
        baseSnap,
        selectedYear: modalYear,
        baselineYear,
        unit: modalUnit,
        compareBaseline: modalCompare,
        isCompact: modalCompact,
        fixedBoundM,
        fixedBoundPct,
        lang,
        t,
      }),
      true
    );
  }, [expanded, modalSnapshot, baseSnap, modalYear, baselineYear, modalUnit, modalCompare, modalCompact, fixedBoundM, fixedBoundPct, lang, t]);

  if (!snapshot) return null;

  const handleDownloadCsv = () => {
    if (!modalSnapshot) return;
    const includeBase = modalCompare && baseSnap && modalYear !== baselineYear;
    const headers = includeBase
      ? [
          'Age Group',
          `Male ${modalYear} (M)`,
          `Female ${modalYear} (M)`,
          `Male ${modalYear} (%)`,
          `Female ${modalYear} (%)`,
          `Male ${baselineYear} (M)`,
          `Female ${baselineYear} (M)`,
        ]
      : [
          'Age Group',
          `Male ${modalYear} (M)`,
          `Female ${modalYear} (M)`,
          `Male ${modalYear} (%)`,
          `Female ${modalYear} (%)`,
        ];

    const rows = modalSnapshot.brackets.map((b, i) => {
      const baseB = includeBase ? baseSnap!.brackets[i] : null;
      return includeBase
        ? [b.ageGroup, b.maleM, b.femaleM, b.malePct, b.femalePct, baseB?.maleM ?? '', baseB?.femaleM ?? '']
        : [b.ageGroup, b.maleM, b.femaleM, b.malePct, b.femalePct];
    });

    downloadCsv(headers, rows, `Thailand Population Pyramid ${modalYear}`);
  };

  return (
    <>
      <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5 lg:col-span-2">
        {/* Header + Controls */}
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <button
              type="button"
              onClick={onOpenDetail}
              className="group/title inline-flex min-h-[32px] max-w-full items-center gap-1.5 rounded-lg text-left transition-colors hover:text-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              title={t.methodologyTooltip}
            >
              <h3 className="text-base font-bold text-slate-900 underline-offset-2 group-hover/title:text-blue-600 group-hover/title:underline sm:text-lg">
                {t.pyramidTitle(selectedYear)}
              </h3>
              <Info className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover/title:text-blue-600" />
            </button>
            <p className="mt-0.5 text-xs text-slate-500">
              {t.pyramidSubtitle}
            </p>
          </div>

          {/* Unit, Baseline Overlay & Expand Controls */}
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
                {t.unitMillions}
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
                {t.unitPercent}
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
                <span>{t.overlayBtn(baselineYear)}</span>
              </button>
            )}

            <button
              type="button"
              onClick={openExpanded}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-500 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              aria-label={t.enlargeChart}
              title={t.enlargeChart}
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Interactive Year Selector Pills */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-slate-500">{t.snapshotYearLabel}</span>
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
            <div className="text-[11px] font-medium text-blue-700">{t.maleLabel} ({selectedYear})</div>
            <div className="text-sm font-extrabold text-blue-950">
              {snapshot.maleTotalM.toFixed(2)}{mUnit}{' '}
              <span className="text-xs font-semibold text-blue-600">({snapshot.maleSharePct}%)</span>
            </div>
          </div>
          <div className="rounded-xl bg-rose-50/70 px-3 py-2">
            <div className="text-[11px] font-medium text-rose-700">{t.femaleLabel} ({selectedYear})</div>
            <div className="text-sm font-extrabold text-rose-950">
              {snapshot.femaleTotalM.toFixed(2)}{mUnit}{' '}
              <span className="text-xs font-semibold text-rose-600">({snapshot.femaleSharePct}%)</span>
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">{t.youthLabel}</div>
            <div className="text-sm font-extrabold text-slate-900">{snapshot.youthPct}%</div>
          </div>
          <div className="rounded-xl bg-teal-50/70 px-3 py-2">
            <div className="text-[11px] font-medium text-teal-700">{t.workingAgeLabel}</div>
            <div className="text-sm font-extrabold text-teal-950">{snapshot.workingAgePct}%</div>
          </div>
          <div className="col-span-2 rounded-xl bg-amber-50/80 px-3 py-2 sm:col-span-1">
            <div className="text-[11px] font-medium text-amber-800">{t.seniorsLabel}</div>
            <div className="text-sm font-extrabold text-amber-950">{snapshot.seniorPct}%</div>
          </div>
        </div>

        {/* ECharts Pyramid Canvas */}
        <div
          ref={containerRef}
          className="mt-3 h-[360px] w-full sm:h-[420px]"
          role="img"
          aria-label={t.pyramidTitle(selectedYear)}
        />

        {/* Footer */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 font-medium text-slate-600">
              <Cloud className="h-3 w-3 text-slate-400" />
              {localizeOrigin(pyramid.origin, lang)}
            </span>
            <span className="text-slate-300">•</span>
            <span>{pyramid.sourceName}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-600">{t.latestPrefix} {pyramid.latestYear}</span>
            <span className="inline-flex items-center gap-1 font-semibold text-indigo-700">
              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
              {structuralLabel}
            </span>
          </div>
        </div>
      </article>

      {/* Click-to-Enlarge Lightbox Modal */}
      {modalSnapshot && (
        <ChartModalShell
          open={expanded}
          title={t.pyramidTitle(modalYear)}
          subtitle={t.pyramidSubtitle}
          onClose={() => setExpanded(false)}
          onOpenMethodology={onOpenDetail}
          onDownloadPng={() =>
            downloadChartPng(modalChartRef.current, `Thailand Population Pyramid ${modalYear}`)
          }
          onDownloadCsv={handleDownloadCsv}
        >
          {/* Independent Modal Controls */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-slate-500">{t.snapshotYearLabel}</span>
              {pyramid.years.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setModalYear(yr)}
                  className={`min-h-[32px] rounded-lg px-3 py-1 text-xs font-semibold transition-all ${
                    modalYear === yr
                      ? 'bg-teal-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                >
                  {yr}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setModalUnit('millions')}
                  className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                    modalUnit === 'millions'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.unitMillions}
                </button>
                <button
                  type="button"
                  onClick={() => setModalUnit('percent')}
                  className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                    modalUnit === 'percent'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.unitPercent}
                </button>
              </div>

              {modalYear !== baselineYear && (
                <button
                  type="button"
                  onClick={() => setModalCompare((v) => !v)}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                    modalCompare
                      ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <GitCompareArrows className="h-3.5 w-3.5" />
                  <span>{t.overlayBtn(baselineYear)}</span>
                </button>
              )}
            </div>
          </div>

          {/* 5 Demographic Summary Mini-Cards */}
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-xl bg-blue-50/70 px-3 py-2">
              <div className="text-[11px] font-medium text-blue-700">{t.maleLabel} ({modalYear})</div>
              <div className="text-sm font-extrabold text-blue-950">
                {modalSnapshot.maleTotalM.toFixed(2)}{mUnit}{' '}
                <span className="text-xs font-semibold text-blue-600">
                  ({modalSnapshot.maleSharePct}%)
                </span>
              </div>
            </div>
            <div className="rounded-xl bg-rose-50/70 px-3 py-2">
              <div className="text-[11px] font-medium text-rose-700">{t.femaleLabel} ({modalYear})</div>
              <div className="text-sm font-extrabold text-rose-950">
                {modalSnapshot.femaleTotalM.toFixed(2)}{mUnit}{' '}
                <span className="text-xs font-semibold text-rose-600">
                  ({modalSnapshot.femaleSharePct}%)
                </span>
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-500">{t.youthLabel}</div>
              <div className="text-sm font-extrabold text-slate-900">{modalSnapshot.youthPct}%</div>
            </div>
            <div className="rounded-xl bg-teal-50/70 px-3 py-2">
              <div className="text-[11px] font-medium text-teal-700">{t.workingAgeLabel}</div>
              <div className="text-sm font-extrabold text-teal-950">
                {modalSnapshot.workingAgePct}%
              </div>
            </div>
            <div className="col-span-2 rounded-xl bg-amber-50/80 px-3 py-2 sm:col-span-1">
              <div className="text-[11px] font-medium text-amber-800">{t.seniorsLabel}</div>
              <div className="text-sm font-extrabold text-amber-950">{modalSnapshot.seniorPct}%</div>
            </div>
          </div>

          {/* Enlarged Pyramid Canvas */}
          <div
            ref={modalContainerRef}
            className="mt-3 h-[46vh] min-h-[360px] w-full sm:h-[56vh]"
            role="img"
            aria-label={t.pyramidTitle(modalYear)}
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                <Cloud className="h-3.5 w-3.5 text-slate-400" />
                {localizeOrigin(pyramid.origin, lang)}
              </span>
              <span className="text-slate-300">•</span>
              <span>{pyramid.sourceName}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-medium text-slate-600">{t.latestPrefix} {pyramid.latestYear}</span>
              <span className="inline-flex items-center gap-1 font-semibold text-indigo-700">
                <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                {structuralLabel}
              </span>
            </div>
          </div>
        </ChartModalShell>
      )}
    </>
  );
};
