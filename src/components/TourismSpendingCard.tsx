import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Cloud, Info, Maximize2 } from 'lucide-react';
import type { TourismAnalyticsData } from '../types';
import { downloadChartPng, downloadCsv } from '../utils/export';
import { useI18n, type Language } from '../i18n/I18nContext';
import { localizeOrigin } from '../i18n/ui';
import { ChartModalShell } from './ChartModalShell';

type SpendView = 'receipts' | 'perTrip' | 'perDay';

interface TourismSpendingCardProps {
  data: NonNullable<TourismAnalyticsData['spending']>;
  onOpenDetail: () => void;
}

function buildSpendOption(
  data: NonNullable<TourismAnalyticsData['spending']>,
  mode: SpendView,
  isCompact: boolean,
  lang: Language
): echarts.EChartsOption {
  const sorted = [...data.items].sort((a, b) =>
    mode === 'receipts'
      ? b.totalReceiptsThbBn - a.totalReceiptsThbBn
      : mode === 'perTrip'
        ? b.avgSpendPerTripThb - a.avgSpendPerTripThb
        : b.avgSpendPerDayThb - a.avgSpendPerDayThb
  );
  const items = sorted.slice(0, isCompact ? 12 : 15).reverse();

  return {
    animationDuration: 350,
    grid: {
      top: 20,
      right: isCompact ? 68 : 96,
      bottom: 24,
      left: isCompact ? 96 : 140,
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      confine: true,
      backgroundColor: 'rgba(15, 23, 42, 0.94)',
      borderColor: 'rgba(148, 163, 184, 0.2)',
      textStyle: { color: '#f8fafc', fontSize: isCompact ? 11 : 12 },
      formatter: (params: unknown) => {
        const p = (Array.isArray(params) ? params[0] : params) as { dataIndex?: number } | undefined;
        if (!p || p.dataIndex === undefined) return '';
        const it = items[p.dataIndex];
        if (!it) return '';
        return [
          `<div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${it.nationality} (${data.latestPeriod})</div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'รายรับรวม:' : 'Total Receipts:'}</span><strong>฿${it.totalReceiptsThbBn.toFixed(1)} Bn (${it.sharePct.toFixed(1)}%)</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'ค่าใช้จ่าย/ทริป:' : 'Avg Spend / Trip:'}</span><strong>฿${Math.round(it.avgSpendPerTripThb).toLocaleString('en-US')}</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'ค่าใช้จ่าย/วัน:' : 'Avg Spend / Day:'}</span><strong>฿${Math.round(it.avgSpendPerDayThb).toLocaleString('en-US')}</strong></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'วันพักเฉลี่ย:' : 'Avg Stay:'}</span><strong>${it.avgLengthOfStayDays.toFixed(1)} ${lang === 'th' ? 'วัน' : 'days'}</strong></div>`,
        ].join('');
      },
    },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
      axisLabel: {
        color: '#64748b',
        fontSize: isCompact ? 10 : 11,
        formatter: (v: number) =>
          mode === 'receipts' ? `฿${v}B` : `฿${(v / 1000).toFixed(0)}k`,
      },
    },
    yAxis: {
      type: 'category',
      data: items.map((i) => i.nationality),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: '#334155', fontSize: isCompact ? 10 : 11, fontWeight: 500 },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 20,
        itemStyle: {
          color: mode === 'receipts' ? '#059669' : mode === 'perTrip' ? '#4f46e5' : '#d97706',
          borderRadius: [0, 6, 6, 0],
        },
        data: items.map((it) =>
          mode === 'receipts'
            ? it.totalReceiptsThbBn
            : mode === 'perTrip'
              ? it.avgSpendPerTripThb
              : it.avgSpendPerDayThb
        ),
        label: {
          show: true,
          position: 'right',
          color: '#0f172a',
          fontSize: isCompact ? 10 : 11,
          fontWeight: 600,
          formatter: (p: unknown) => {
            const idx = (p as { dataIndex?: number }).dataIndex ?? 0;
            const it = items[idx];
            if (!it) return '';
            if (mode === 'receipts') return `฿${it.totalReceiptsThbBn.toFixed(1)}B (${it.sharePct.toFixed(1)}%)`;
            if (mode === 'perTrip') return `฿${Math.round(it.avgSpendPerTripThb).toLocaleString('en-US')}`;
            return `฿${Math.round(it.avgSpendPerDayThb).toLocaleString('en-US')} (${it.avgLengthOfStayDays.toFixed(1)}d)`;
          },
        },
      },
    ],
  };
}

export const TourismSpendingCard: React.FC<TourismSpendingCardProps> = ({
  data,
  onOpenDetail,
}) => {
  const { lang, t } = useI18n();
  const [mode, setMode] = useState<SpendView>('receipts');
  const [expanded, setExpanded] = useState(false);
  const [modalMode, setModalMode] = useState<SpendView>('receipts');
  const [isCompact, setIsCompact] = useState(false);
  const [modalCompact, setModalCompact] = useState(false);

  const chartElRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const modalElRef = useRef<HTMLDivElement | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);

  const topRev = data.items[0];
  const topTrip = [...data.items].sort((a, b) => b.avgSpendPerTripThb - a.avgSpendPerTripThb)[0];

  useEffect(() => {
    const el = chartElRef.current;
    if (!el) return;
    const chart = echarts.init(el);
    chartRef.current = chart;
    const ro = new ResizeObserver((entries) => {
      setIsCompact((entries[0]?.contentRect.width ?? 600) < 500);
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
    chartRef.current?.setOption(buildSpendOption(data, mode, isCompact, lang), true);
  }, [data, mode, isCompact, lang]);

  useEffect(() => {
    if (!expanded) return;
    const el = modalElRef.current;
    if (!el) return;
    const chart = echarts.init(el);
    modalChartRef.current = chart;
    const ro = new ResizeObserver((entries) => {
      setModalCompact((entries[0]?.contentRect.width ?? 800) < 500);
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
    if (!expanded) return;
    modalChartRef.current?.setOption(buildSpendOption(data, modalMode, modalCompact, lang), true);
  }, [expanded, data, modalMode, modalCompact, lang]);

  const title =
    lang === 'th'
      ? `รายรับและค่าใช้จ่ายนักท่องเที่ยวต่างชาติแยกตามสัญชาติ (${data.latestPeriod})`
      : `Foreign Tourist Spending & Receipts by Nationality (${data.latestPeriod})`;
  const subtitle =
    lang === 'th'
      ? 'รายรับท่องเที่ยวรวม (พันล้านบาท) ค่าใช้จ่ายเฉลี่ยต่อทริป ค่าใช้จ่ายต่อวัน และจำนวนวันพักเฉลี่ยจาก กกท. (MOTS)'
      : 'Official MOTS total tourism receipts (THB Bn), average spend per trip, spend per day, and length of stay across top markets';

  const renderToggle = (active: SpendView, onChange: (v: SpendView) => void) => (
    <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
      <button
        type="button"
        onClick={() => onChange('receipts')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'receipts' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'รายรับรวม (พันล้าน)' : 'Total Receipts'}
      </button>
      <button
        type="button"
        onClick={() => onChange('perTrip')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'perTrip' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'บาท/ทริป' : 'Spend / Trip'}
      </button>
      <button
        type="button"
        onClick={() => onChange('perDay')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'perDay' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'บาท/วัน' : 'Spend / Day'}
      </button>
    </div>
  );

  const handleDownloadCsv = () => {
    downloadCsv(
      ['Nationality', 'Region', 'Arrivals', 'Total Receipts (THB Bn)', 'Share (%)', 'Avg Spend/Trip (THB)', 'Avg Spend/Day (THB)', 'Avg Stay (Days)'],
      data.items.map((it) => [
        it.nationality,
        it.region,
        it.arrivals,
        it.totalReceiptsThbBn,
        it.sharePct,
        it.avgSpendPerTripThb,
        it.avgSpendPerDayThb,
        it.avgLengthOfStayDays,
      ]),
      `Thailand Tourist Spending by Nationality ${data.latestPeriod}`
    );
  };

  return (
    <>
      <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5 lg:col-span-2">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <button
              type="button"
              onClick={onOpenDetail}
              className="group/title inline-flex items-center gap-1.5 text-left transition-colors hover:text-blue-600"
              title={t.methodologyTooltip}
            >
              <h3 className="text-base font-bold text-slate-900 group-hover/title:text-blue-600 group-hover/title:underline sm:text-lg">
                {title}
              </h3>
              <Info className="h-4 w-4 shrink-0 text-slate-400 group-hover/title:text-blue-600" />
            </button>
            <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {renderToggle(mode, setMode)}
            <button
              type="button"
              onClick={() => {
                setModalMode(mode);
                setExpanded(true);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900"
              aria-label={t.enlargeChart}
              title={t.enlargeChart}
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl bg-emerald-50/70 px-3 py-2">
            <div className="text-[11px] font-medium text-emerald-800">
              {lang === 'th' ? 'รายรับต่างชาติรวม' : 'Total Foreign Receipts'}
            </div>
            <div className="text-sm font-extrabold text-emerald-950">
              ฿{data.totalReceiptsThbBn.toLocaleString('en-US', { maximumFractionDigits: 1 })} Bn
            </div>
          </div>
          {topRev && (
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-500">
                {lang === 'th' ? 'ตลาดสร้างรายได้อันดับ 1' : '#1 Revenue Market'}
              </div>
              <div className="text-sm font-extrabold text-slate-900">
                {topRev.nationality}{' '}
                <span className="text-xs font-semibold text-emerald-700">(฿{topRev.totalReceiptsThbBn.toFixed(0)}B)</span>
              </div>
            </div>
          )}
          {topTrip && (
            <div className="rounded-xl bg-indigo-50/70 px-3 py-2">
              <div className="text-[11px] font-medium text-indigo-700">
                {lang === 'th' ? 'ใช้จ่ายต่อทริปสูงสุด' : 'Highest Spend / Trip'}
              </div>
              <div className="text-sm font-extrabold text-indigo-950">
                {topTrip.nationality}{' '}
                <span className="text-xs font-semibold text-indigo-600">
                  (฿{Math.round(topTrip.avgSpendPerTripThb).toLocaleString('en-US')})
                </span>
              </div>
            </div>
          )}
          <div className="rounded-xl bg-amber-50/70 px-3 py-2">
            <div className="text-[11px] font-medium text-amber-800">
              {lang === 'th' ? 'เฉลี่ยต่อวัน / วันพัก' : 'Avg Spend / Day & Stay'}
            </div>
            <div className="text-sm font-extrabold text-amber-950">
              ฿{Math.round(data.avgSpendPerDayThb).toLocaleString('en-US')}{' '}
              <span className="text-xs font-semibold text-amber-700">
                · {data.avgLengthOfStayDays.toFixed(1)}{lang === 'th' ? ' วัน' : 'd'}
              </span>
            </div>
          </div>
        </div>

        <div ref={chartElRef} className="mt-3 h-[360px] w-full sm:h-[420px]" />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
            <Cloud className="h-3 w-3 text-slate-400" />
            {localizeOrigin('Cloud API', lang)} · {data.sourceName}
          </span>
          <span className="font-medium text-slate-600">
            {t.latestPrefix} {data.latestPeriod}
          </span>
        </div>
      </article>

      <ChartModalShell
        open={expanded}
        title={title}
        subtitle={subtitle}
        onClose={() => setExpanded(false)}
        onOpenMethodology={onOpenDetail}
        onDownloadPng={() => downloadChartPng(modalChartRef.current, `Thailand Tourist Spending ${modalMode}`)}
        onDownloadCsv={handleDownloadCsv}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {renderToggle(modalMode, setModalMode)}
        </div>
        <div ref={modalElRef} className="mt-3 h-[50vh] min-h-[380px] w-full sm:h-[58vh]" />
      </ChartModalShell>
    </>
  );
};
