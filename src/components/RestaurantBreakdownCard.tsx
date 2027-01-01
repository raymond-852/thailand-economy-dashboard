import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { ExternalLink, HardDrive, Info, Maximize2 } from 'lucide-react';
import type { RestaurantAnalyticsData, RestaurantSubCategoryItem } from '../types';
import { downloadChartPng, downloadCsv } from '../utils/export';
import { useI18n, type Language } from '../i18n/I18nContext';
import { ChartModalShell } from './ChartModalShell';

type MetricView = 'fb_trend' | 'receipts' | 'establishments';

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

const SUBCAT_COLORS: Record<string, string> = {
  '56101': '#ea580c', // Restaurants & Eateries
  '56302': '#0d9488', // Cafes & Coffee Shops
  '56301': '#7c3aed', // Bars & Pubs
  '56210': '#2563eb', // Event Catering
  '56291': '#0284c7', // Transport & Airline Catering
  '56292': '#475569', // Canteens
  '56299': '#64748b', // Other Food Services
};

function formatThbMnShort(valMn: number): string {
  if (valMn >= 1000) return `฿${(valMn / 1000).toFixed(1)}B`;
  return `฿${Math.round(valMn).toLocaleString('en-US')}M`;
}

function formatGrowthBadge(pct: number | null): string {
  if (pct === null || Number.isNaN(pct)) return '';
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
}

function formatAvgPerStore(avgK: number | null): string {
  if (avgK === null || Number.isNaN(avgK)) return '—';
  if (avgK >= 1000) return `฿${(avgK / 1000).toFixed(2)}M`;
  return `฿${Math.round(avgK).toLocaleString('en-US')}K`;
}

function buildRestOption(
  data: RestaurantAnalyticsData,
  metric: MetricView,
  selectedYear: string,
  isCompact: boolean,
  lang: Language
): echarts.EChartsOption {
  if (metric === 'fb_trend') {
    const periods = data.trendPeriods;
    const fbRec = data.receiptsByTypePeriod.food_beverage ?? {};
    const fbEst = data.establishmentsByTypePeriod.food_beverage ?? {};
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
          barMaxWidth: 26,
          itemStyle: { color: '#ea580c', borderRadius: [4, 4, 0, 0] },
          data: periods.map((p) => (fbRec[p] !== undefined ? Number((fbRec[p] / 1000).toFixed(1)) : null)),
        },
        {
          name: lang === 'th' ? 'จำนวนสถานประกอบการ (พันแห่ง)' : 'F&B Establishments (Thousands)',
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.2,
          symbolSize: 6,
          lineStyle: { width: 2.5, color: '#0f766e' },
          itemStyle: { color: '#0f766e' },
          data: periods.map((p) => (fbEst[p] !== undefined ? Number((fbEst[p] / 1000).toFixed(1)) : null)),
        },
      ],
    };
  }

  // Prefer official 5-digit TSIC Division 56 F&B Sub-Categories when loaded
  const sub = data.fbSubCategories;
  const yrData = sub ? sub.byYear[selectedYear] ?? sub.byYear[sub.latestYear] : null;
  if (sub && yrData && yrData.items.length > 0) {
    const prevYr = yrData.prevYear;
    const items: RestaurantSubCategoryItem[] = [...yrData.items]
      .filter((i) => (metric === 'receipts' ? i.receiptsThbMn !== null : i.establishments !== null))
      .sort((a, b) =>
        metric === 'receipts'
          ? (b.receiptsThbMn ?? 0) - (a.receiptsThbMn ?? 0)
          : (b.establishments ?? 0) - (a.establishments ?? 0)
      )
      .reverse();

    return {
      animationDuration: 350,
      grid: { top: 18, right: isCompact ? 112 : 168, bottom: 26, left: isCompact ? 132 : 220 },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        confine: true,
        backgroundColor: 'rgba(15, 23, 42, 0.96)',
        borderColor: 'rgba(148, 163, 184, 0.25)',
        textStyle: { color: '#f8fafc', fontSize: 12 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const idx = (arr[0] as { dataIndex?: number })?.dataIndex ?? 0;
          const it = items[idx];
          if (!it) return '';
          const label = lang === 'th' ? it.nameTh : it.name;
          const vsLbl = prevYr ? (lang === 'th' ? ` (เทียบปี ${prevYr})` : ` (vs ${prevYr})`) : '';
          const recStr = it.receiptsThbMn !== null ? formatThbMnShort(it.receiptsThbMn) : '—';
          const recShare = it.receiptsSharePct !== null ? `${it.receiptsSharePct.toFixed(1)}%` : '—';
          const recG = it.receiptsGrowthPct !== null ? ` · ${formatGrowthBadge(it.receiptsGrowthPct)}${vsLbl}` : '';
          const estStr = it.establishments !== null ? it.establishments.toLocaleString('en-US') : '—';
          const estShare = it.establishmentsSharePct !== null ? `${it.establishmentsSharePct.toFixed(1)}%` : '—';
          const estG = it.establishmentsGrowthPct !== null ? ` · ${formatGrowthBadge(it.establishmentsGrowthPct)}${vsLbl}` : '';
          const avgStr = formatAvgPerStore(it.avgReceiptsPerEstThbK);
          return [
            `<div style="font-weight:700;margin-bottom:4px;">${label} <span style="color:#94a3b8;font-weight:500;">(TSIC ${it.code})</span></div>`,
            `<div>${lang === 'th' ? 'รายรับรวม' : 'Annual Receipts'}: <b>${recStr}</b> (${recShare}${recG})</div>`,
            `<div>${lang === 'th' ? 'จำนวนสถานประกอบการ' : 'Establishments'}: <b>${estStr}</b> (${estShare}${estG})</div>`,
            `<div style="margin-top:3px;color:#fbbf24;">${lang === 'th' ? 'รายรับเฉลี่ย/แห่ง/ปี' : 'Avg Annual Receipts / Store'}: <b>${avgStr}</b></div>`,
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
            metric === 'receipts'
              ? v >= 1000
                ? `฿${(v / 1000).toFixed(0)}B`
                : `฿${v}M`
              : v >= 1000
                ? `${(v / 1000).toFixed(0)}K`
                : `${v}`,
        },
      },
      yAxis: {
        type: 'category',
        data: items.map((i) => (lang === 'th' ? i.nameTh : i.name)),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: '#334155',
          fontSize: isCompact ? 10 : 11,
          fontWeight: 600,
          width: isCompact ? 124 : 210,
          overflow: 'truncate',
        },
      },
      series: [
        {
          name:
            metric === 'receipts'
              ? lang === 'th'
                ? 'รายรับ (ล้านบาท)'
                : 'Receipts (THB Mn)'
              : lang === 'th'
                ? 'จำนวนสถานประกอบการ (แห่ง)'
                : 'Establishments',
          type: 'bar',
          barMaxWidth: 24,
          data: items.map((i) => ({
            value: metric === 'receipts' ? i.receiptsThbMn : i.establishments,
            itemStyle: {
              color: SUBCAT_COLORS[i.code] ?? '#64748b',
              borderRadius: [0, 6, 6, 0],
            },
          })),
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
              if (metric === 'receipts' && it.receiptsThbMn !== null) {
                const vStr = formatThbMnShort(it.receiptsThbMn);
                const sh = it.receiptsSharePct !== null ? ` (${it.receiptsSharePct.toFixed(1)}%)` : '';
                const g = !isCompact && it.receiptsGrowthPct !== null ? `  ${formatGrowthBadge(it.receiptsGrowthPct)}` : '';
                return `${vStr}${sh}${g}`;
              }
              if (it.establishments !== null) {
                const vStr = it.establishments.toLocaleString('en-US');
                const sh = it.establishmentsSharePct !== null ? ` (${it.establishmentsSharePct.toFixed(1)}%)` : '';
                const g = !isCompact && it.establishmentsGrowthPct !== null ? `  ${formatGrowthBadge(it.establishmentsGrowthPct)}` : '';
                return `${vStr}${sh}${g}`;
              }
              return '';
            },
          },
        },
      ],
    };
  }

  // Fallback to 7-sector QRS comparison if TSIC 56 sub-categories are not loaded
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
            if (metric === 'receipts' && it.receiptsThbMn !== null) {
              return `฿${(it.receiptsThbMn / 1000).toFixed(1)}B`;
            }
            if (it.establishments !== null) {
              return `${Math.round(it.establishments / 1000).toLocaleString()}K`;
            }
            return '';
          },
        },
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
  const [selectedYear, setSelectedYear] = useState<string>(data?.fbSubCategories?.latestYear ?? '2024');
  const [expanded, setExpanded] = useState(false);
  const [modalMetric, setModalMetric] = useState<MetricView>('fb_trend');
  const [modalYear, setModalYear] = useState<string>(data?.fbSubCategories?.latestYear ?? '2024');
  const [isCompact, setIsCompact] = useState(false);
  const [modalCompact, setModalCompact] = useState(false);

  const chartElRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const modalElRef = useRef<HTMLDivElement | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);

  const sub = data?.fbSubCategories ?? null;
  const activeYear = sub && sub.byYear[selectedYear] ? selectedYear : sub?.latestYear ?? '2024';
  const activeModalYear = sub && sub.byYear[modalYear] ? modalYear : sub?.latestYear ?? '2024';
  const isSubView = metric !== 'fb_trend' && Boolean(sub);
  const activeYrData = sub ? sub.byYear[activeYear] : null;
  const topSubItem = activeYrData?.items[0] ?? null;

  useEffect(() => {
    if (sub?.latestYear && !sub.byYear[selectedYear]) {
      setSelectedYear(sub.latestYear);
    }
  }, [sub, selectedYear]);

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
    chartRef.current?.setOption(buildRestOption(data, metric, activeYear, isCompact, lang), true);
  }, [data, metric, activeYear, isCompact, lang]);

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
    modalChartRef.current?.setOption(buildRestOption(data, modalMetric, activeModalYear, modalCompact, lang), true);
  }, [expanded, data, modalMetric, activeModalYear, modalCompact, lang]);

  const title =
    lang === 'th'
      ? `รายรับและจำนวนสถานประกอบการร้านอาหารแยกตามประเภท (สสช.)`
      : `Restaurant Receipts & Establishments by Restaurant Type (NSO)`;
  const subtitle = isSubView
    ? lang === 'th'
      ? `จำแนกตามประเภทย่อยธุรกิจอาหารและเครื่องดื่ม TSIC หมวดย่อย 56 (ภัตตาคาร คาเฟ่ บาร์ จัดเลี้ยง โรงอาหาร) จาก สสช.`
      : `Official NSO Thailand 5-digit TSIC Division 56 breakdown across restaurants, cafés, bars, catering, and canteens`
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

  const renderYearSelector = (curYr: string, onChange: (yr: string) => void) => {
    if (!sub || sub.years.length <= 1) return null;
    return (
      <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-slate-100/90 p-1 text-[11px] font-semibold">
        <span className="px-1.5 text-slate-500">{lang === 'th' ? 'ปีสำรวจ:' : 'Survey:'}</span>
        {sub.years.map((yr) => (
          <button
            key={yr}
            type="button"
            onClick={() => onChange(yr)}
            className={`rounded-lg px-2 py-0.5 transition-all ${
              curYr === yr ? 'bg-white text-orange-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {yr}
          </button>
        ))}
      </div>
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
          {data && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {renderToggle(metric, setMetric)}
              <button
                type="button"
                onClick={() => {
                  setModalMetric(metric);
                  setModalYear(activeYear);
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
            {isSubView && activeYrData ? (
              <>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  {renderYearSelector(activeYear, setSelectedYear)}
                  {activeYrData.prevYear && (
                    <span className="text-[11px] font-medium text-slate-500">
                      {lang === 'th'
                        ? `การเปลี่ยนแปลงเทียบปีสำรวจ ${activeYrData.prevYear}`
                        : `Growth % shown vs. ${activeYrData.prevYear} survey`}
                    </span>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-xl bg-orange-50/70 px-3 py-2">
                    <div className="text-[11px] font-medium text-orange-800">
                      {lang === 'th' ? `รายรับ F&B รวม (${activeYear})` : `Total F&B Receipts (${activeYear})`}
                    </div>
                    <div className="text-sm font-extrabold text-orange-950">
                      {activeYrData.totalReceiptsThbMn !== null
                        ? `฿${(activeYrData.totalReceiptsThbMn / 1000).toFixed(1)} Bn`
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
                      {lang === 'th' ? `สถานประกอบการ (${activeYear})` : `Establishments (${activeYear})`}
                    </div>
                    <div className="text-sm font-extrabold text-amber-950">
                      {activeYrData.totalEstablishments !== null
                        ? activeYrData.totalEstablishments.toLocaleString('en-US')
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 px-3 py-2">
                    <div className="text-[11px] font-medium text-slate-500">
                      {lang === 'th' ? 'รายรับเฉลี่ย/แห่ง/ปี' : 'Avg Annual Receipts / Store'}
                    </div>
                    <div className="text-sm font-extrabold text-slate-900">
                      {activeYrData.totalReceiptsThbMn && activeYrData.totalEstablishments
                        ? formatAvgPerStore((activeYrData.totalReceiptsThbMn * 1000) / activeYrData.totalEstablishments)
                        : '—'}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                <div className="rounded-xl bg-orange-50/70 px-3 py-2">
                  <div className="text-[11px] font-medium text-orange-800">
                    {lang === 'th' ? `รายรับ F&B (${data.latestPeriod})` : `F&B Receipts (${data.latestPeriod})`}
                  </div>
                  <div className="text-sm font-extrabold text-orange-950">
                    {data.totalReceiptsThbMn !== null
                      ? `฿${(data.totalReceiptsThbMn / 1000).toFixed(1)} Bn`
                      : '—'}
                  </div>
                </div>
                <div className="rounded-xl bg-amber-50/70 px-3 py-2">
                  <div className="text-[11px] font-medium text-amber-800">
                    {lang === 'th' ? 'สถานประกอบการ F&B' : 'F&B Establishments'}
                  </div>
                  <div className="text-sm font-extrabold text-amber-950">
                    {data.totalEstablishments !== null ? data.totalEstablishments.toLocaleString('en-US') : '—'}
                  </div>
                </div>
                <div className="col-span-2 rounded-xl bg-slate-50 px-3 py-2 sm:col-span-1">
                  <div className="text-[11px] font-medium text-slate-500">
                    {lang === 'th' ? 'เฉลี่ยรายรับ/แห่ง (ไตรมาส)' : 'Avg Quarterly Receipts / Store'}
                  </div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {data.totalReceiptsThbMn && data.totalEstablishments
                      ? `฿${Math.round((data.totalReceiptsThbMn * 1_000_000) / data.totalEstablishments).toLocaleString('en-US')}`
                      : '—'}
                  </div>
                </div>
              </div>
            )}

            <div ref={chartElRef} className="mt-3 h-[340px] w-full sm:h-[390px]" />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                <HardDrive className="h-3 w-3 text-slate-400" />
                Local ETL · {isSubView && sub ? sub.sourceName : data.sourceName}
              </span>
              <span className="font-medium text-slate-600">
                {t.latestPrefix} {isSubView ? activeYear : data.latestPeriod}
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
          onDownloadPng={() => downloadChartPng(modalChartRef.current, `Thailand Restaurants ${modalMetric} ${activeModalYear}`)}
          onDownloadCsv={() => {
            if (modalMetric !== 'fb_trend' && sub && sub.byYear[activeModalYear]) {
              const yrRows = sub.byYear[activeModalYear].items;
              downloadCsv(
                [
                  'TSIC Code',
                  'F&B Sub-Category',
                  'Receipts (THB Mn)',
                  'Receipts Share (%)',
                  'Receipts Growth (%)',
                  'Establishments',
                  'Establishments Share (%)',
                  'Establishments Growth (%)',
                  'Avg Annual Receipts / Store (THB K)',
                ],
                yrRows.map((x) => [
                  x.code,
                  x.name,
                  x.receiptsThbMn,
                  x.receiptsSharePct,
                  x.receiptsGrowthPct,
                  x.establishments,
                  x.establishmentsSharePct,
                  x.establishmentsGrowthPct,
                  x.avgReceiptsPerEstThbK,
                ]),
                `Thailand F&B Sub-Categories TSIC 56 (${activeModalYear})`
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
            {modalMetric !== 'fb_trend' && renderYearSelector(activeModalYear, setModalYear)}
          </div>
          <div ref={modalElRef} className="mt-3 h-[50vh] min-h-[380px] w-full sm:h-[58vh]" />
        </ChartModalShell>
      )}
    </>
  );
};
