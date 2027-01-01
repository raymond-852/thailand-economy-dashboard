import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { ExternalLink, HardDrive, Info, Maximize2 } from 'lucide-react';
import type { RestaurantAnalyticsData, RestaurantSubCategoryData } from '../types';
import { downloadChartPng, downloadCsv } from '../utils/export';
import { useI18n, type Language } from '../i18n/I18nContext';
import { ChartModalShell } from './ChartModalShell';

type MetricView = 'fb_trend' | 'receipts' | 'establishments';
type ScaleMode = 'actual' | 'indexed';
type TrendFreq = 'quarterly' | 'annual';

interface RestaurantBreakdownCardProps {
  data?: RestaurantAnalyticsData | null;
  onOpenDetail: () => void;
}

const QRS_TH: Record<string, string> = {
  food_beverage: 'การบริการอาหารและเครื่องดื่ม',
  retail_trade: 'การขายปลีก',
  accommodation: 'ที่พักแรมและโรงแรม',
  personal_services: 'บริการส่วนบุคคลและซ่อมแซม',
  arts_entertainment: 'ศิลปะ บันเทิง และนันทนาการ',
  media_broadcast: 'ภาพยนตร์ สื่อ และกระจายเสียง',
  rental_leasing: 'การให้เช่าของใช้ส่วนบุคคล',
};

interface LineSeriesDef {
  code: string;
  nameEn: string;
  nameTh: string;
  color: string;
  sourceCodes: string[];
}

const LINE_DEFS: LineSeriesDef[] = [
  {
    code: '56101',
    nameEn: 'Restaurants & Eateries (56101)',
    nameTh: 'ภัตตาคารและร้านอาหาร (56101)',
    color: '#ea580c',
    sourceCodes: ['56101'],
  },
  {
    code: '56302',
    nameEn: 'Cafés & Coffee Shops (56302)',
    nameTh: 'คาเฟ่และเครื่องดื่มไม่มีแอลกอฮอล์ (56302)',
    color: '#0d9488',
    sourceCodes: ['56302'],
  },
  {
    code: '56301',
    nameEn: 'Bars & Pubs (56301)',
    nameTh: 'บาร์และเครื่องดื่มแอลกอฮอล์ (56301)',
    color: '#7c3aed',
    sourceCodes: ['56301'],
  },
  {
    code: '56210',
    nameEn: 'Event Catering (56210)',
    nameTh: 'บริการจัดเลี้ยงนอกสถานที่ (56210)',
    color: '#2563eb',
    sourceCodes: ['56210'],
  },
  {
    code: '5629',
    nameEn: 'Other Food Services (5629)',
    nameTh: 'โรงอาหารและบริการอาหารอื่นๆ (5629)',
    color: '#64748b',
    sourceCodes: ['56291', '56292', '56299'],
  },
];

interface BuiltLineSeries {
  def: LineSeriesDef;
  actualValues: (number | null)[]; // THB Bn for receipts, count for establishments
  indexedValues: (number | null)[];
  shares: (number | null)[];
  avgPerStoreK: (number | null)[];
}

function buildSubCategoryLines(
  sub: RestaurantSubCategoryData,
  metric: 'receipts' | 'establishments'
): BuiltLineSeries[] {
  const years = sub.years;
  return LINE_DEFS.map((def) => {
    const actualValues: (number | null)[] = [];
    const shares: (number | null)[] = [];
    const avgPerStoreK: (number | null)[] = [];

    for (const yr of years) {
      const yrData = sub.byYear[yr];
      if (!yrData) {
        actualValues.push(null);
        shares.push(null);
        avgPerStoreK.push(null);
        continue;
      }
      const matched = yrData.items.filter((it) => def.sourceCodes.includes(it.code));
      if (matched.length === 0) {
        actualValues.push(null);
        shares.push(null);
        avgPerStoreK.push(null);
        continue;
      }
      const recSumMn = matched.reduce((acc, it) => acc + (it.receiptsThbMn ?? 0), 0);
      const hasRec = matched.some((it) => it.receiptsThbMn !== null);
      const estSum = matched.reduce((acc, it) => acc + (it.establishments ?? 0), 0);
      const hasEst = matched.some((it) => it.establishments !== null);

      if (metric === 'receipts') {
        const valBn = hasRec ? Number((recSumMn / 1000).toFixed(3)) : null;
        actualValues.push(valBn);
        shares.push(
          hasRec && yrData.totalReceiptsThbMn && yrData.totalReceiptsThbMn > 0
            ? Number(((recSumMn / yrData.totalReceiptsThbMn) * 100).toFixed(1))
            : null
        );
      } else {
        actualValues.push(hasEst ? estSum : null);
        shares.push(
          hasEst && yrData.totalEstablishments && yrData.totalEstablishments > 0
            ? Number(((estSum / yrData.totalEstablishments) * 100).toFixed(1))
            : null
        );
      }
      avgPerStoreK.push(hasRec && hasEst && estSum > 0 ? Number(((recSumMn * 1000) / estSum).toFixed(1)) : null);
    }

    const baseVal = actualValues[0];
    const indexedValues = actualValues.map((v) =>
      v !== null && baseVal !== null && baseVal > 0 ? Number(((v / baseVal) * 100).toFixed(1)) : null
    );

    return { def, actualValues, indexedValues, shares, avgPerStoreK };
  });
}

function formatThbBn(valBn: number): string {
  if (valBn >= 1) return `฿${valBn.toFixed(1)}B`;
  return `฿${Math.round(valBn * 1000).toLocaleString('en-US')}M`;
}

function formatAvgPerStore(avgK: number | null): string {
  if (avgK === null || Number.isNaN(avgK)) return '—';
  if (avgK >= 1000) return `฿${(avgK / 1000).toFixed(2)}M`;
  return `฿${Math.round(avgK).toLocaleString('en-US')}K`;
}

function buildRestOption(
  data: RestaurantAnalyticsData,
  metric: MetricView,
  scaleMode: ScaleMode,
  trendFreq: TrendFreq,
  isCompact: boolean,
  lang: Language
): echarts.EChartsOption {
  if (metric === 'fb_trend') {
    const sub = data.fbSubCategories;
    const useAnnual = trendFreq === 'annual' && Boolean(sub && sub.years.length > 0);
    const periods = useAnnual ? sub!.years : data.trendPeriods;
    const fbRec = data.receiptsByTypePeriod.food_beverage ?? {};
    const fbEst = data.establishmentsByTypePeriod.food_beverage ?? {};
    const recSeriesData = useAnnual
      ? periods.map((yr) => {
          const v = sub!.byYear[yr]?.totalReceiptsThbMn;
          return v !== null && v !== undefined ? Number((v / 1000).toFixed(1)) : null;
        })
      : periods.map((p) => (fbRec[p] !== undefined ? Number((fbRec[p] / 1000).toFixed(1)) : null));
    const estSeriesData = useAnnual
      ? periods.map((yr) => {
          const v = sub!.byYear[yr]?.totalEstablishments;
          return v !== null && v !== undefined ? Number((v / 1000).toFixed(1)) : null;
        })
      : periods.map((p) => (fbEst[p] !== undefined ? Number((fbEst[p] / 1000).toFixed(1)) : null));
    return {
      animationDuration: 350,
      grid: { top: 40, right: isCompact ? 50 : 64, bottom: 26, left: isCompact ? 52 : 66 },
      legend: { top: 2, textStyle: { color: '#475569', fontSize: isCompact ? 10 : 11 } },
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: 'rgba(15, 23, 42, 0.94)',
        textStyle: { color: '#f8fafc', fontSize: 12 },
      },
      xAxis: {
        type: 'category',
        data: periods,
        axisLabel: { color: '#64748b', fontSize: isCompact ? 10 : 11 },
      },
      yAxis: [
        {
          type: 'value',
          name: lang === 'th' ? 'พันล้านบาท' : 'THB Bn',
          splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
          axisLabel: { color: '#ea580c', fontSize: 10, formatter: (v: number) => `฿${v}B` },
        },
        {
          type: 'value',
          name: lang === 'th' ? 'พันแห่ง' : 'K Stores',
          scale: true,
          splitLine: { show: false },
          axisLabel: { color: '#0f766e', fontSize: 10, formatter: (v: number) => `${v}K` },
        },
      ],
      series: [
        {
          name: lang === 'th' ? 'รายรับธุรกิจอาหารและเครื่องดื่ม (พันล้านบาท)' : 'F&B Receipts (THB Bn)',
          type: 'bar',
          barMaxWidth: useAnnual ? 36 : 26,
          itemStyle: { color: '#ea580c', borderRadius: [4, 4, 0, 0] },
          data: recSeriesData,
        },
        {
          name: lang === 'th' ? 'จำนวนสถานประกอบการ (พันแห่ง)' : 'F&B Establishments (Thousands)',
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.2,
          symbolSize: 6,
          lineStyle: { width: 2.5, color: '#0f766e' },
          itemStyle: { color: '#0f766e' },
          data: estSeriesData,
        },
      ],
    };
  }

  // Multi-year line chart across official 5-digit TSIC Division 56 F&B Sub-Categories
  const sub = data.fbSubCategories;
  if (sub && sub.years.length > 0) {
    const years = sub.years;
    const baseYear = years[0] ?? '2014';
    const lines = buildSubCategoryLines(sub, metric);
    const isIndexed = scaleMode === 'indexed';

    return {
      animationDuration: 350,
      grid: {
        top: isCompact ? 76 : 56,
        right: isCompact ? 16 : 24,
        bottom: 28,
        left: isCompact ? 54 : 68,
      },
      legend: {
        top: 0,
        type: 'scroll',
        selectedMode: true,
        itemWidth: 14,
        itemHeight: 8,
        textStyle: { color: '#334155', fontSize: isCompact ? 10 : 11, fontWeight: 500 },
      },
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: 'rgba(15, 23, 42, 0.96)',
        borderColor: 'rgba(148, 163, 184, 0.25)',
        textStyle: { color: '#f8fafc', fontSize: 12 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const first = arr[0] as { dataIndex?: number; axisValueLabel?: string } | undefined;
          const yrIdx = first?.dataIndex ?? 0;
          const yrLabel = first?.axisValueLabel ?? years[yrIdx] ?? '';
          const rowsHtml = lines
            .map((line) => {
              const act = line.actualValues[yrIdx];
              const idxVal = line.indexedValues[yrIdx];
              if (act === null) return null;
              const sh = line.shares[yrIdx];
              const avgK = line.avgPerStoreK[yrIdx];
              const name = lang === 'th' ? line.def.nameTh : line.def.nameEn;
              const valStr = metric === 'receipts' ? formatThbBn(act) : act.toLocaleString('en-US');
              const shareStr = sh !== null ? ` (${sh.toFixed(1)}%)` : '';
              const idxStr = isIndexed && idxVal !== null ? ` · <b>Idx ${idxVal.toFixed(1)}</b>` : '';
              const avgStr =
                avgK !== null
                  ? ` <span style="color:#fbbf24;">· ${formatAvgPerStore(avgK)}/${lang === 'th' ? 'แห่ง' : 'store'}</span>`
                  : '';
              return `<div style="display:flex;align-items:center;gap:6px;margin-top:3px;"><span style="display:inline-block;width:8px;height:8px;border-radius:999px;background:${line.def.color};flex-shrink:0;"></span><span>${name}: <b>${valStr}</b>${shareStr}${idxStr}${avgStr}</span></div>`;
            })
            .filter(Boolean)
            .join('');
          return `<div style="font-weight:700;margin-bottom:4px;">${lang === 'th' ? 'ปีสำรวจ' : 'Survey Year'} ${yrLabel}</div>${rowsHtml}`;
        },
      },
      xAxis: {
        type: 'category',
        data: years,
        boundaryGap: false,
        axisLine: { lineStyle: { color: '#cbd5e1' } },
        axisLabel: { color: '#475569', fontSize: isCompact ? 10 : 11, fontWeight: 600 },
      },
      yAxis: {
        type: 'value',
        name: isIndexed
          ? lang === 'th'
            ? `ดัชนี (${baseYear}=100)`
            : `Index (${baseYear}=100)`
          : metric === 'receipts'
            ? lang === 'th'
              ? 'พันล้านบาท'
              : 'THB Bn'
            : lang === 'th'
              ? 'จำนวนแห่ง'
              : 'Stores',
        nameTextStyle: { color: '#64748b', fontSize: 10, padding: [0, 0, 0, 6] },
        splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
        axisLabel: {
          color: '#64748b',
          fontSize: isCompact ? 10 : 11,
          formatter: (v: number) => {
            if (isIndexed) return `${Number(v.toFixed(1))}`;
            if (metric === 'receipts') {
              if (v >= 10) return `฿${Number(v.toFixed(0))}B`;
              if (v >= 1) return `฿${Number(v.toFixed(1))}B`;
              return `฿${Math.round(v * 1000)}M`;
            }
            if (v >= 1000) return `${Number((v / 1000).toFixed(v < 10000 ? 1 : 0))}K`;
            return `${v}`;
          },
        },
      },
      series: lines.map((line) => ({
        name: lang === 'th' ? line.def.nameTh : line.def.nameEn,
        type: 'line' as const,
        smooth: 0.15,
        connectNulls: false,
        symbol: 'circle',
        symbolSize: 7,
        lineStyle: { width: 2.5, color: line.def.color },
        itemStyle: { color: line.def.color },
        emphasis: { focus: 'series' as const },
        data: isIndexed ? line.indexedValues : line.actualValues,
        ...(isIndexed && line.def.code === '56101'
          ? {
              markLine: {
                silent: true,
                symbol: 'none',
                lineStyle: { color: '#94a3b8', type: 'dashed', width: 1 },
                label: { show: false },
                data: [{ yAxis: 100 }],
              },
            }
          : {}),
      })),
    };
  }

  // Fallback to 7-sector QRS bar comparison if TSIC 56 sub-categories are not loaded
  const items = [...data.byType]
    .filter((i) => (metric === 'receipts' ? i.receiptsThbMn !== null : i.establishments !== null))
    .sort((a, b) =>
      metric === 'receipts'
        ? (b.receiptsThbMn ?? 0) - (a.receiptsThbMn ?? 0)
        : (b.establishments ?? 0) - (a.establishments ?? 0)
    )
    .reverse();

  return {
    animationDuration: 350,
    grid: { top: 20, right: isCompact ? 68 : 100, bottom: 24, left: isCompact ? 130 : 210 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      confine: true,
      backgroundColor: 'rgba(15, 23, 42, 0.94)',
      textStyle: { color: '#f8fafc', fontSize: 12 },
    },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
      axisLabel: {
        color: '#64748b',
        formatter: (v: number) =>
          metric === 'receipts'
            ? `฿${v >= 1000 ? `${(v / 1000).toFixed(0)}B` : `${v}M`}`
            : v >= 1000
              ? `${(v / 1000).toFixed(0)}K`
              : `${v}`,
      },
    },
    yAxis: {
      type: 'category',
      data: items.map((i) => (lang === 'th' ? QRS_TH[i.code] ?? i.name : i.name)),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: '#334155', fontSize: isCompact ? 10 : 11, fontWeight: 500, width: isCompact ? 120 : 200, overflow: 'truncate' },
    },
    series: [
      {
        name:
          metric === 'receipts'
            ? lang === 'th' ? 'รายรับ (ล้านบาท)' : 'Receipts (THB Mn)'
            : lang === 'th' ? 'จำนวนสถานประกอบการ (แห่ง)' : 'Establishments',
        type: 'bar',
        barMaxWidth: 22,
        data: items.map((i) => ({
          value: metric === 'receipts' ? i.receiptsThbMn : i.establishments,
          itemStyle: {
            color: i.code === 'food_beverage' ? '#ea580c' : metric === 'receipts' ? '#94a3b8' : '#cbd5e1',
            borderRadius: [0, 6, 6, 0],
          },
        })),
      },
    ],
  };
}

export const RestaurantBreakdownCard: React.FC<RestaurantBreakdownCardProps> = ({
  data,
  onOpenDetail,
}) => {
  const { lang, t } = useI18n();
  const [metric, setMetric] = useState<MetricView>('fb_trend');
  const [scaleMode, setScaleMode] = useState<ScaleMode>('actual');
  const [trendFreq, setTrendFreq] = useState<TrendFreq>('quarterly');
  const [expanded, setExpanded] = useState(false);
  const [modalMetric, setModalMetric] = useState<MetricView>('fb_trend');
  const [modalScaleMode, setModalScaleMode] = useState<ScaleMode>('actual');
  const [modalTrendFreq, setModalTrendFreq] = useState<TrendFreq>('quarterly');
  const [isCompact, setIsCompact] = useState(false);
  const [modalCompact, setModalCompact] = useState(false);

  const chartElRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const modalElRef = useRef<HTMLDivElement | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);

  const sub = data?.fbSubCategories ?? null;
  const latestYr = sub?.latestYear ?? '2024';
  const baseYr = sub?.years[0] ?? '2014';
  const isSubView = metric !== 'fb_trend' && Boolean(sub);
  const latestYrData = sub ? sub.byYear[latestYr] : null;
  const topSubItem = latestYrData?.items[0] ?? null;

  useEffect(() => {
    if (!data) return;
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
  }, [data]);

  useEffect(() => {
    if (!data) return;
    chartRef.current?.setOption(buildRestOption(data, metric, scaleMode, trendFreq, isCompact, lang), true);
  }, [data, metric, scaleMode, trendFreq, isCompact, lang]);

  useEffect(() => {
    if (!expanded || !data) return;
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
  }, [expanded, data]);

  useEffect(() => {
    if (!expanded || !data) return;
    modalChartRef.current?.setOption(buildRestOption(data, modalMetric, modalScaleMode, modalTrendFreq, modalCompact, lang), true);
  }, [expanded, data, modalMetric, modalScaleMode, modalTrendFreq, modalCompact, lang]);

  const isAnnualTrend = metric === 'fb_trend' && trendFreq === 'annual' && Boolean(sub);
  const title =
    lang === 'th'
      ? `รายรับและจำนวนสถานประกอบการร้านอาหารแยกตามประเภท (สสช.)`
      : `Restaurant Receipts & Establishments by Restaurant Type (NSO)`;
  const subtitle = isSubView
    ? lang === 'th'
      ? `แนวโน้มรายปี (${baseYr}–${latestYr}) จำแนกตามประเภทย่อยธุรกิจอาหารและเครื่องดื่ม TSIC 56 (ภัตตาคาร คาเฟ่ บาร์ จัดเลี้ยง และอื่นๆ)`
      : `Multi-year trend (${baseYr}–${latestYr}) across official NSO TSIC Division 56 F&B sub-categories (Restaurants, Cafés, Bars, Catering & Other)`
    : isAnnualTrend
      ? lang === 'th'
        ? `แนวโน้มรายปี (${baseYr}–${latestYr}) จากโครงการสำรวจธุรกิจทางการค้าและบริการ / สำมะโนธุรกิจ สสช.`
        : `10-year biennial annual trend (${baseYr}–${latestYr}) from NSO Business Trade & Services Survey / Census`
      : lang === 'th'
        ? 'ข้อมูลการสำรวจยอดขายรายไตรมาสจากสำนักงานสถิติแห่งชาติ (สสช.) แยกรายรับและจำนวนสถานประกอบการธุรกิจอาหารและเครื่องดื่ม'
        : 'Official NSO Thailand Quarterly Sales Survey tracking food & beverage receipts and active establishments';

  const renderToggle = (active: MetricView, onChange: (v: MetricView) => void) => (
    <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
      <button
        type="button"
        onClick={() => onChange('fb_trend')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'fb_trend' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'แนวโน้ม F&B' : 'F&B Trend'}
      </button>
      <button
        type="button"
        onClick={() => onChange('receipts')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'receipts' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'รายรับแยกประเภท' : 'Receipts by Type'}
      </button>
      <button
        type="button"
        onClick={() => onChange('establishments')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'establishments' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'จำนวนสถานประกอบการ' : 'Establishments'}
      </button>
    </div>
  );

  const renderTrendFreqToggle = (curFreq: TrendFreq, onChange: (f: TrendFreq) => void) => {
    if (!sub || sub.years.length === 0) return null;
    return (
      <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100/90 p-1 text-[11px] font-semibold">
        <button
          type="button"
          onClick={() => onChange('quarterly')}
          className={`rounded-lg px-2.5 py-0.5 transition-all ${
            curFreq === 'quarterly' ? 'bg-white text-orange-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {lang === 'th' ? 'รายไตรมาส (2023–2025)' : 'Quarterly (2023–2025)'}
        </button>
        <button
          type="button"
          onClick={() => onChange('annual')}
          className={`rounded-lg px-2.5 py-0.5 transition-all ${
            curFreq === 'annual' ? 'bg-white text-orange-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {lang === 'th' ? `รายปี (${baseYr}–${latestYr})` : `Annual (${baseYr}–${latestYr})`}
        </button>
      </div>
    );
  };

  const renderScaleToggle = (curMode: ScaleMode, onChange: (m: ScaleMode) => void) => (
    <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100/90 p-1 text-[11px] font-semibold">
      <button
        type="button"
        onClick={() => onChange('actual')}
        className={`rounded-lg px-2.5 py-0.5 transition-all ${
          curMode === 'actual' ? 'bg-white text-orange-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        {lang === 'th' ? 'ค่าจริง' : 'Actual'}
      </button>
      <button
        type="button"
        onClick={() => onChange('indexed')}
        className={`rounded-lg px-2.5 py-0.5 transition-all ${
          curMode === 'indexed' ? 'bg-white text-orange-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        {lang === 'th' ? `ดัชนี (${baseYr}=100)` : `Indexed (${baseYr}=100)`}
      </button>
    </div>
  );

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
          {data && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {renderToggle(metric, setMetric)}
              <button
                type="button"
                onClick={() => {
                  setModalMetric(metric);
                  setModalScaleMode(scaleMode);
                  setModalTrendFreq(trendFreq);
                  setExpanded(true);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900"
                aria-label={t.enlargeChart}
                title={t.enlargeChart}
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {!data ? (
          <div className="mt-4 rounded-xl border border-dashed border-orange-200 bg-orange-50/40 p-5">
            <div className="flex items-start gap-3">
              <HardDrive className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" />
              <div className="min-w-0 flex-1">
                <h4 className="text-sm font-bold text-slate-900">
                  {lang === 'th'
                    ? 'พร้อมเชื่อมต่อไฟล์ CSV ทางการจาก สสช. (NSO Quarterly Sales Survey)'
                    : 'Ready for Official NSO Quarterly Sales Survey CSV Drop'}
                </h4>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {lang === 'th'
                    ? 'ดาวน์โหลดไฟล์ CSV ทางการ 2 ไฟล์ด้านล่างจาก catalog.nso.go.th (ป้องกันบอตด้วย Cloudflare) แล้ววางไว้ใน data/local_drop/ จากนั้นรัน Local ETL เพื่อแสดงกราฟจริงทันที'
                    : 'Download the 2 official NSO CSV files below in your browser (Cloudflare-protected) and save them into data/local_drop/ as nso_qrs_receipts.csv and nso_qrs_establishments.csv, then run Local ETL.'}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a
                    href="https://catalogapi.nso.go.th/api/index?table=QRS_ADD_0504_14_0013_01&format=csv"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-orange-700 ring-1 ring-orange-200 hover:bg-orange-50"
                  >
                    <span>NSO Receipts CSV (nso_qrs_receipts.csv)</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <a
                    href="https://catalogapi.nso.go.th/api/index?table=QRS_ADD_0504_14_0012_01&format=csv"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-50"
                  >
                    <span>NSO Establishments CSV (nso_qrs_establishments.csv)</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            {isSubView && latestYrData ? (
              <>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  {renderScaleToggle(scaleMode, setScaleMode)}
                  <span className="text-[11px] font-medium text-slate-500">
                    {lang === 'th'
                      ? 'คลิกที่ชื่อหมวดในคำอธิบายกราฟเพื่อซ่อน/แยกดูเฉพาะหมวดย่อย'
                      : 'Tip: Click any legend item to hide or isolate sub-categories'}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-xl bg-orange-50/70 px-3 py-2">
                    <div className="text-[11px] font-medium text-orange-800">
                      {lang === 'th' ? `รายรับ F&B รวม (${latestYr})` : `Total F&B Receipts (${latestYr})`}
                    </div>
                    <div className="text-sm font-extrabold text-orange-950">
                      {latestYrData.totalReceiptsThbMn !== null
                        ? `฿${(latestYrData.totalReceiptsThbMn / 1000).toFixed(1)} Bn`
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-teal-50/70 px-3 py-2">
                    <div className="text-[11px] font-medium text-teal-800">
                      {lang === 'th' ? 'ประเภทย่อยอันดับ 1' : '#1 F&B Sub-Category'}
                    </div>
                    <div className="truncate text-sm font-extrabold text-teal-950">
                      {topSubItem
                        ? `${lang === 'th' ? topSubItem.nameTh : topSubItem.name} (${topSubItem.receiptsSharePct?.toFixed(1)}%)`
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-amber-50/70 px-3 py-2">
                    <div className="text-[11px] font-medium text-amber-800">
                      {lang === 'th' ? `สถานประกอบการ (${latestYr})` : `Establishments (${latestYr})`}
                    </div>
                    <div className="text-sm font-extrabold text-amber-950">
                      {latestYrData.totalEstablishments !== null
                        ? latestYrData.totalEstablishments.toLocaleString('en-US')
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 px-3 py-2">
                    <div className="text-[11px] font-medium text-slate-500">
                      {lang === 'th' ? 'รายรับเฉลี่ย/แห่ง/ปี' : 'Avg Annual Receipts / Store'}
                    </div>
                    <div className="text-sm font-extrabold text-slate-900">
                      {latestYrData.totalReceiptsThbMn && latestYrData.totalEstablishments
                        ? formatAvgPerStore((latestYrData.totalReceiptsThbMn * 1000) / latestYrData.totalEstablishments)
                        : '—'}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <>
                {sub && sub.years.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    {renderTrendFreqToggle(trendFreq, setTrendFreq)}
                  </div>
                )}
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <div className="rounded-xl bg-orange-50/70 px-3 py-2">
                    <div className="text-[11px] font-medium text-orange-800">
                      {isAnnualTrend
                        ? lang === 'th' ? `รายรับ F&B รวม (${latestYr})` : `Annual F&B Receipts (${latestYr})`
                        : lang === 'th' ? `รายรับ F&B (${data.latestPeriod})` : `F&B Receipts (${data.latestPeriod})`}
                    </div>
                    <div className="text-sm font-extrabold text-orange-950">
                      {isAnnualTrend && latestYrData?.totalReceiptsThbMn !== null && latestYrData?.totalReceiptsThbMn !== undefined
                        ? `฿${(latestYrData.totalReceiptsThbMn / 1000).toFixed(1)} Bn`
                        : data.totalReceiptsThbMn !== null
                          ? `฿${(data.totalReceiptsThbMn / 1000).toFixed(1)} Bn`
                          : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-amber-50/70 px-3 py-2">
                    <div className="text-[11px] font-medium text-amber-800">
                      {lang === 'th' ? 'สถานประกอบการ F&B' : 'F&B Establishments'}
                    </div>
                    <div className="text-sm font-extrabold text-amber-950">
                      {isAnnualTrend && latestYrData?.totalEstablishments !== null && latestYrData?.totalEstablishments !== undefined
                        ? latestYrData.totalEstablishments.toLocaleString('en-US')
                        : data.totalEstablishments !== null
                          ? data.totalEstablishments.toLocaleString('en-US')
                          : '—'}
                    </div>
                  </div>
                  <div className="col-span-2 rounded-xl bg-slate-50 px-3 py-2 sm:col-span-1">
                    <div className="text-[11px] font-medium text-slate-500">
                      {isAnnualTrend
                        ? lang === 'th' ? 'เฉลี่ยรายรับ/แห่ง (ต่อปี)' : 'Avg Annual Receipts / Store'
                        : lang === 'th' ? 'เฉลี่ยรายรับ/แห่ง (ไตรมาส)' : 'Avg Quarterly Receipts / Store'}
                    </div>
                    <div className="text-sm font-extrabold text-slate-900">
                      {isAnnualTrend && latestYrData?.totalReceiptsThbMn && latestYrData?.totalEstablishments
                        ? formatAvgPerStore((latestYrData.totalReceiptsThbMn * 1000) / latestYrData.totalEstablishments)
                        : data.totalReceiptsThbMn && data.totalEstablishments
                          ? `฿${Math.round((data.totalReceiptsThbMn * 1_000_000) / data.totalEstablishments).toLocaleString('en-US')}`
                          : '—'}
                    </div>
                  </div>
                </div>
              </>
            )}

            <div ref={chartElRef} className="mt-3 h-[340px] w-full sm:h-[390px]" />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                <HardDrive className="h-3 w-3 text-slate-400" />
                Local ETL · {(isSubView || isAnnualTrend) && sub ? sub.sourceName : data.sourceName}
              </span>
              <span className="font-medium text-slate-600">
                {t.latestPrefix} {isSubView || isAnnualTrend ? `${baseYr}–${latestYr}` : data.latestPeriod}
              </span>
            </div>
          </>
        )}
      </article>

      {data && (
        <ChartModalShell
          open={expanded}
          title={title}
          subtitle={subtitle}
          onClose={() => setExpanded(false)}
          onOpenMethodology={onOpenDetail}
          onDownloadPng={() =>
            downloadChartPng(modalChartRef.current, `Thailand Restaurants ${modalMetric} ${modalScaleMode}`)
          }
          onDownloadCsv={() => {
            if (modalMetric !== 'fb_trend' && sub) {
              const lines = buildSubCategoryLines(sub, modalMetric);
              const headers = [
                'Survey Year',
                ...lines.map((l) =>
                  modalMetric === 'receipts' ? `${l.def.nameEn} (THB Bn)` : `${l.def.nameEn} (Stores)`
                ),
              ];
              const rows = sub.years.map((yr, idx) => [
                yr,
                ...lines.map((l) => (modalScaleMode === 'indexed' ? l.indexedValues[idx] : l.actualValues[idx])),
              ]);
              downloadCsv(
                headers,
                rows,
                `Thailand F&B Sub-Categories ${modalMetric} (${baseYr}-${latestYr})`
              );
              return;
            }
            if (modalMetric === 'fb_trend' && modalTrendFreq === 'annual' && sub) {
              downloadCsv(
                ['Survey Year', 'Total F&B Receipts (THB Mn)', 'Total F&B Establishments'],
                sub.years.map((yr) => [
                  yr,
                  sub.byYear[yr]?.totalReceiptsThbMn ?? null,
                  sub.byYear[yr]?.totalEstablishments ?? null,
                ]),
                `Thailand F&B Annual Trend (${baseYr}-${latestYr})`
              );
              return;
            }
            downloadCsv(
              ['Period', 'F&B Receipts (THB Mn)', 'F&B Establishments'],
              data.trendPeriods.map((p) => [
                p,
                data.receiptsByTypePeriod.food_beverage?.[p] ?? null,
                data.establishmentsByTypePeriod.food_beverage?.[p] ?? null,
              ]),
              `Thailand F&B Quarterly Trend ${data.latestPeriod}`
            );
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            {renderToggle(modalMetric, setModalMetric)}
            {modalMetric !== 'fb_trend'
              ? renderScaleToggle(modalScaleMode, setModalScaleMode)
              : renderTrendFreqToggle(modalTrendFreq, setModalTrendFreq)}
          </div>
          <div ref={modalElRef} className="mt-3 h-[50vh] min-h-[380px] w-full sm:h-[58vh]" />
        </ChartModalShell>
      )}
    </>
  );
};
