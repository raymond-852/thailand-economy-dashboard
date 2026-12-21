import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { HardDrive, Info } from 'lucide-react';
import type { PolicyEvent, VitalStatsData } from '../types';
import { resolvePeriodRange } from '../utils/events';

type NumberedPolicyEvent = PolicyEvent & { badgeIndex: number };

interface VitalStatsCardsProps {
  vitalStats: VitalStatsData;
  events: NumberedPolicyEvent[];
  showEvents: boolean;
  onOpenBirthsDeathsDetail: () => void;
  onOpenMarriagesDetail: () => void;
}

type BirthDeathMode = 'bySex' | 'total';

export const VitalStatsCards: React.FC<VitalStatsCardsProps> = ({
  vitalStats,
  events,
  showEvents,
  onOpenBirthsDeathsDetail,
  onOpenMarriagesDetail,
}) => {
  const [bdMode, setBdMode] = useState<BirthDeathMode>('bySex');
  const [bdCompact, setBdCompact] = useState(false);
  const [mdCompact, setMdCompact] = useState(false);

  const bdContainerRef = useRef<HTMLDivElement | null>(null);
  const bdChartRef = useRef<echarts.ECharts | null>(null);
  const mdContainerRef = useRef<HTMLDivElement | null>(null);
  const mdChartRef = useRef<echarts.ECharts | null>(null);

  const bdRows = vitalStats.birthsDeaths;
  const mdRows = vitalStats.marriagesDivorces;
  const latestBD = bdRows[bdRows.length - 1];
  const latestMD = mdRows[mdRows.length - 1];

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

  // Render Births & Deaths chart
  useEffect(() => {
    const chart = bdChartRef.current;
    if (!chart || bdRows.length === 0) return;

    const years = bdRows.map((r) => r.year);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const covidArea: any[] = [];
    if (showEvents) {
      for (const ev of events) {
        if (ev.kind === 'period') {
          const r = resolvePeriodRange(ev, years, 'annual');
          if (r) {
            covidArea.push([
              {
                name: bdCompact ? `#${ev.badgeIndex}` : ev.shortLabel,
                xAxis: r[0],
                itemStyle: { color: `${ev.color}14` },
                label: { show: true, position: 'insideTop', color: ev.color, fontSize: 10, fontWeight: 600 },
              },
              { xAxis: r[1] },
            ]);
          }
        }
      }
    }

    const series: echarts.SeriesOption[] =
      bdMode === 'bySex'
        ? [
            {
              name: 'Male Births',
              type: 'bar',
              barMaxWidth: bdCompact ? 9 : 14,
              itemStyle: { color: '#2563eb', borderRadius: [3, 3, 0, 0] },
              markArea: covidArea.length ? { silent: true, data: covidArea } : undefined,
              data: bdRows.map((r) => Math.round(r.birthsMale / 1000)),
            },
            {
              name: 'Female Births',
              type: 'bar',
              barMaxWidth: bdCompact ? 9 : 14,
              itemStyle: { color: '#ec4899', borderRadius: [3, 3, 0, 0] },
              data: bdRows.map((r) => Math.round(r.birthsFemale / 1000)),
            },
            {
              name: 'Male Deaths',
              type: 'line',
              smooth: 0.2,
              symbolSize: 6,
              lineStyle: { width: 2.5, color: '#0f172a' },
              itemStyle: { color: '#0f172a' },
              data: bdRows.map((r) => Math.round(r.deathsMale / 1000)),
            },
            {
              name: 'Female Deaths',
              type: 'line',
              smooth: 0.2,
              symbolSize: 6,
              lineStyle: { width: 2.5, color: '#d97706', type: 'dashed' },
              itemStyle: { color: '#d97706' },
              data: bdRows.map((r) => Math.round(r.deathsFemale / 1000)),
            },
          ]
        : [
            {
              name: 'Total Births',
              type: 'bar',
              barMaxWidth: bdCompact ? 12 : 18,
              itemStyle: { color: '#10b981', borderRadius: [3, 3, 0, 0] },
              markArea: covidArea.length ? { silent: true, data: covidArea } : undefined,
              data: bdRows.map((r) => Math.round(r.birthsTotal / 1000)),
            },
            {
              name: 'Total Deaths',
              type: 'bar',
              barMaxWidth: bdCompact ? 12 : 18,
              itemStyle: { color: '#f43f5e', borderRadius: [3, 3, 0, 0] },
              data: bdRows.map((r) => Math.round(r.deathsTotal / 1000)),
            },
            {
              name: 'Net Natural Balance',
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
              data: bdRows.map((r) => Math.round(r.naturalBalance / 1000)),
            },
          ];

    chart.setOption(
      {
        animationDuration: 350,
        grid: {
          top: bdCompact ? 46 : 36,
          right: bdMode === 'total' ? (bdCompact ? 38 : 48) : bdCompact ? 10 : 16,
          bottom: 26,
          left: bdCompact ? 40 : 48,
        },
        legend: {
          top: 0,
          itemWidth: 12,
          itemHeight: 8,
          textStyle: { color: '#475569', fontSize: bdCompact ? 10 : 11 },
        },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' },
          confine: true,
          backgroundColor: 'rgba(15, 23, 42, 0.94)',
          borderWidth: 0,
          textStyle: { color: '#f8fafc', fontSize: bdCompact ? 11 : 12 },
          formatter: (params: unknown) => {
            const arr = Array.isArray(params) ? params : [params];
            const first = arr[0] as { dataIndex?: number } | undefined;
            if (!first || first.dataIndex === undefined) return '';
            const row = bdRows[first.dataIndex];
            if (!row) return '';
            const netSign = row.naturalBalance >= 0 ? '+' : '';
            const netColor = row.naturalBalance >= 0 ? '#34d399' : '#fb7185';
            return [
              `<div style="font-weight:700;margin-bottom:4px">Thailand Vital Stats (${row.year})</div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px"><span>Total Births:</span><strong>${row.birthsTotal.toLocaleString()}</strong></div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px;color:#93c5fd"><span>• Male / Female:</span><span>${row.birthsMale.toLocaleString()} / ${row.birthsFemale.toLocaleString()}</span></div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px;margin-top:3px"><span>Total Deaths:</span><strong>${row.deathsTotal.toLocaleString()}</strong></div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px;color:#fcd34d"><span>• Male / Female:</span><span>${row.deathsMale.toLocaleString()} / ${row.deathsFemale.toLocaleString()}</span></div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px;margin-top:4px;padding-top:4px;border-top:1px solid rgba(148,163,184,0.25)"><span>Natural Balance:</span><strong style="color:${netColor}">${netSign}${row.naturalBalance.toLocaleString()}</strong></div>`,
            ].join('');
          },
        },
        xAxis: {
          type: 'category',
          data: years,
          axisLine: { lineStyle: { color: '#e2e8f0' } },
          axisTick: { show: false },
          axisLabel: { color: '#64748b', fontSize: bdCompact ? 10 : 11 },
        },
        yAxis:
          bdMode === 'total'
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
      },
      true
    );
  }, [bdRows, bdMode, bdCompact, events, showEvents]);

  // Render Marriages & Divorces chart
  useEffect(() => {
    const chart = mdChartRef.current;
    if (!chart || mdRows.length === 0) return;

    const mdYears = mdRows.map((r) => r.year);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mdCovidArea: any[] = [];
    if (showEvents) {
      for (const ev of events) {
        if (ev.kind === 'period') {
          const r = resolvePeriodRange(ev, mdYears, 'annual');
          if (r) {
            mdCovidArea.push([
              {
                name: mdCompact ? `#${ev.badgeIndex}` : ev.shortLabel,
                xAxis: r[0],
                itemStyle: { color: `${ev.color}14` },
                label: { show: true, position: 'insideTop', color: ev.color, fontSize: 10, fontWeight: 600 },
              },
              { xAxis: r[1] },
            ]);
          }
        }
      }
    }

    chart.setOption(
      {
        animationDuration: 350,
        grid: {
          top: mdCompact ? 44 : 36,
          right: mdCompact ? 38 : 48,
          bottom: 26,
          left: mdCompact ? 40 : 48,
        },
        legend: {
          top: 0,
          itemWidth: 12,
          itemHeight: 8,
          textStyle: { color: '#475569', fontSize: mdCompact ? 10 : 11 },
        },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' },
          confine: true,
          backgroundColor: 'rgba(15, 23, 42, 0.94)',
          borderWidth: 0,
          textStyle: { color: '#f8fafc', fontSize: mdCompact ? 11 : 12 },
          formatter: (params: unknown) => {
            const arr = Array.isArray(params) ? params : [params];
            const first = arr[0] as { dataIndex?: number } | undefined;
            if (!first || first.dataIndex === undefined) return '';
            const row = mdRows[first.dataIndex];
            if (!row) return '';
            return [
              `<div style="font-weight:700;margin-bottom:4px">Family Formation (${row.year})</div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#2dd4bf">Marriages:</span><strong>${row.marriages.toLocaleString()} couples</strong></div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#fb7185">Divorces:</span><strong>${row.divorces.toLocaleString()} couples</strong></div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px;margin-top:4px;padding-top:4px;border-top:1px solid rgba(148,163,184,0.25)"><span>Divorce / Marriage:</span><strong style="color:#fbbf24">${row.divorceToMarriagePct.toFixed(1)}%</strong></div>`,
            ].join('');
          },
        },
        xAxis: {
          type: 'category',
          data: mdRows.map((r) => r.year),
          axisLine: { lineStyle: { color: '#e2e8f0' } },
          axisTick: { show: false },
          axisLabel: { color: '#64748b', fontSize: mdCompact ? 10 : 11 },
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
            name: 'Marriages',
            type: 'bar',
            barMaxWidth: mdCompact ? 12 : 18,
            itemStyle: { color: '#0d9488', borderRadius: [3, 3, 0, 0] },
            markArea: mdCovidArea.length ? { silent: true, data: mdCovidArea } : undefined,
            data: mdRows.map((r) => Math.round(r.marriages / 1000)),
          },
          {
            name: 'Divorces',
            type: 'bar',
            barMaxWidth: mdCompact ? 12 : 18,
            itemStyle: { color: '#f43f5e', borderRadius: [3, 3, 0, 0] },
            data: mdRows.map((r) => Math.round(r.divorces / 1000)),
          },
          {
            name: 'Divorce / Marriage %',
            type: 'line',
            yAxisIndex: 1,
            smooth: 0.25,
            symbolSize: 6,
            lineStyle: { width: 2.5, color: '#d97706' },
            itemStyle: { color: '#d97706' },
            data: mdRows.map((r) => r.divorceToMarriagePct),
          },
        ],
      },
      true
    );
  }, [mdRows, mdCompact, events, showEvents]);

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
                title="Click for calculation method, business implication & data notes"
              >
                <h3 className="text-sm font-bold leading-snug text-slate-900 underline-offset-2 group-hover/title:text-blue-600 group-hover/title:underline sm:text-base">
                  Registered Births &amp; Deaths by Sex
                </h3>
                <Info className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-colors group-hover/title:text-blue-600" />
              </button>
              <p className="mt-0.5 text-xs text-slate-500">
                Annual DOPA/NSO live births &amp; deaths split by Male/Female (deaths surpassed births in 2021).
              </p>
            </div>

            <div className="inline-flex shrink-0 self-start rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setBdMode('bySex')}
                className={`min-h-[30px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                  bdMode === 'bySex'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                By Sex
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
                Total &amp; Net
              </button>
            </div>
          </div>

          {/* KPI Strip */}
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-blue-50/70 px-2.5 py-2">
              <div className="text-[10px] font-medium text-blue-700">Births ({latestBD.year})</div>
              <div className="text-sm font-extrabold text-blue-950">
                {(latestBD.birthsTotal / 1000).toFixed(1)}K
              </div>
              <div className="text-[10px] text-blue-700/80">
                M {(latestBD.birthsMale / 1000).toFixed(0)}K · F {(latestBD.birthsFemale / 1000).toFixed(0)}K
              </div>
            </div>
            <div className="rounded-xl bg-slate-100/80 px-2.5 py-2">
              <div className="text-[10px] font-medium text-slate-600">Deaths ({latestBD.year})</div>
              <div className="text-sm font-extrabold text-slate-900">
                {(latestBD.deathsTotal / 1000).toFixed(1)}K
              </div>
              <div className="text-[10px] text-slate-600">
                M {(latestBD.deathsMale / 1000).toFixed(0)}K · F {(latestBD.deathsFemale / 1000).toFixed(0)}K
              </div>
            </div>
            <div className="rounded-xl bg-rose-50/80 px-2.5 py-2">
              <div className="text-[10px] font-medium text-rose-700">Natural Balance</div>
              <div className="text-sm font-extrabold text-rose-700">
                {latestBD.naturalBalance >= 0 ? '+' : ''}
                {(latestBD.naturalBalance / 1000).toFixed(1)}K
              </div>
              <div className="text-[10px] text-rose-700/80">
                Male deaths {latestBD.deathMaleSharePct}%
              </div>
            </div>
          </div>

          <div
            ref={bdContainerRef}
            className="mt-3 h-[250px] w-full sm:h-[275px]"
            role="img"
            aria-label="Thailand registered births and deaths by sex chart"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1 font-medium text-slate-600">
              <HardDrive className="h-3 w-3 text-slate-400" />
              {vitalStats.origin} · DOPA / NSO Thailand
            </span>
            <div className="flex items-center gap-2">
              <span className="font-medium text-slate-600">Latest: {latestBD.year}</span>
              <span className="inline-flex items-center gap-1 font-semibold text-indigo-700">
                <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                Annual Civil Registry
              </span>
            </div>
          </div>
        </article>
      )}

      {/* 2. Registered Marriages vs Divorces Card */}
      {latestMD && (
        <article className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition-shadow hover:shadow-md sm:p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={onOpenMarriagesDetail}
                className="group/title inline-flex min-h-[32px] max-w-full items-center gap-1.5 rounded-lg text-left transition-colors hover:text-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                title="Click for calculation method, business implication & data notes"
              >
                <h3 className="text-sm font-bold leading-snug text-slate-900 underline-offset-2 group-hover/title:text-blue-600 group-hover/title:underline sm:text-base">
                  Registered Marriages vs. Divorces
                </h3>
                <Info className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-colors group-hover/title:text-blue-600" />
              </button>
              <p className="mt-0.5 text-xs text-slate-500">
                Annual DOPA legal marriage &amp; divorce registrations and Divorce-to-Marriage Ratio (%).
              </p>
            </div>
          </div>

          {/* KPI Strip */}
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-teal-50/70 px-2.5 py-2">
              <div className="text-[10px] font-medium text-teal-700">Marriages ({latestMD.year})</div>
              <div className="text-sm font-extrabold text-teal-950">
                {(latestMD.marriages / 1000).toFixed(1)}K
              </div>
              <div className="text-[10px] text-teal-700/80">couples</div>
            </div>
            <div className="rounded-xl bg-rose-50/70 px-2.5 py-2">
              <div className="text-[10px] font-medium text-rose-700">Divorces ({latestMD.year})</div>
              <div className="text-sm font-extrabold text-rose-950">
                {(latestMD.divorces / 1000).toFixed(1)}K
              </div>
              <div className="text-[10px] text-rose-700/80">couples</div>
            </div>
            <div className="rounded-xl bg-amber-50/80 px-2.5 py-2">
              <div className="text-[10px] font-medium text-amber-800">Divorce Ratio</div>
              <div className="text-sm font-extrabold text-amber-950">
                {latestMD.divorceToMarriagePct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-amber-800/80">of marriages</div>
            </div>
          </div>

          <div
            ref={mdContainerRef}
            className="mt-3 h-[250px] w-full sm:h-[275px]"
            role="img"
            aria-label="Thailand registered marriages and divorces chart"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1 font-medium text-slate-600">
              <HardDrive className="h-3 w-3 text-slate-400" />
              {vitalStats.origin} · DOPA / NSO Thailand
            </span>
            <div className="flex items-center gap-2">
              <span className="font-medium text-slate-600">Latest: {latestMD.year}</span>
              <span className="inline-flex items-center gap-1 font-semibold text-indigo-700">
                <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                Annual Civil Registry
              </span>
            </div>
          </div>
        </article>
      )}
    </>
  );
};
