import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { ExternalLink, HardDrive, Info, Maximize2 } from 'lucide-react';
import type { RestaurantAnalyticsData } from '../types';
import { downloadChartPng, downloadCsv } from '../utils/export';
import { useI18n, type Language } from '../i18n/I18nContext';
import { ChartModalShell } from './ChartModalShell';

type MetricView = 'receipts' | 'establishments';

interface RestaurantBreakdownCardProps {
  data?: RestaurantAnalyticsData | null;
  onOpenDetail: () => void;
}

function buildRestOption(
  data: RestaurantAnalyticsData,
  metric: MetricView,
  isCompact: boolean,
  lang: Language
): echarts.EChartsOption {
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
    grid: { top: 20, right: isCompact ? 68 : 96, bottom: 24, left: isCompact ? 130 : 210 },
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
      data: items.map((i) => i.name),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: '#334155', fontSize: isCompact ? 10 : 11, fontWeight: 500, width: isCompact ? 120 : 200, overflow: 'truncate' },
    },
    series: [
      {
        name:
          metric === 'receipts'
            ? lang === 'th' ? 'รายรับ (ล้านบาท)' : 'Receipts (THB Mn)'
            : lang === 'th' ? 'จำนวนสถานประกอบการ' : 'Establishments',
        type: 'bar',
        barMaxWidth: 22,
        itemStyle: {
          color: metric === 'receipts' ? '#ea580c' : '#d97706',
          borderRadius: [0, 6, 6, 0],
        },
        data: items.map((i) => (metric === 'receipts' ? i.receiptsThbMn : i.establishments)),
      },
    ],
  };
}

export const RestaurantBreakdownCard: React.FC<RestaurantBreakdownCardProps> = ({
  data,
  onOpenDetail,
}) => {
  const { lang, t } = useI18n();
  const [metric, setMetric] = useState<MetricView>('receipts');
  const [expanded, setExpanded] = useState(false);
  const [modalMetric, setModalMetric] = useState<MetricView>('receipts');
  const [isCompact, setIsCompact] = useState(false);
  const [modalCompact, setModalCompact] = useState(false);

  const chartElRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const modalElRef = useRef<HTMLDivElement | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);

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
    chartRef.current?.setOption(buildRestOption(data, metric, isCompact, lang), true);
  }, [data, metric, isCompact, lang]);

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
    modalChartRef.current?.setOption(buildRestOption(data, modalMetric, modalCompact, lang), true);
  }, [expanded, data, modalMetric, modalCompact, lang]);

  const title =
    lang === 'th'
      ? `รายรับและจำนวนสถานประกอบการร้านอาหารแยกตามประเภท (สสช.)`
      : `Restaurant Receipts & Establishments by Restaurant Type (NSO)`;
  const subtitle =
    lang === 'th'
      ? 'ข้อมูลการสำรวจยอดขายรายไตรมาสจากสำนักงานสถิติแห่งชาติ (สสช.) แยกรายรับและจำนวนสถานประกอบการธุรกิจอาหารและเครื่องดื่ม'
      : 'Official NSO Thailand Quarterly Sales Survey tracking food & beverage receipts and active establishments by restaurant sub-sector';

  const renderToggle = (active: MetricView, onChange: (v: MetricView) => void) => (
    <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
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
            <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div className="rounded-xl bg-orange-50/70 px-3 py-2">
                <div className="text-[11px] font-medium text-orange-800">
                  {lang === 'th' ? `รายรับรวม (${data.latestPeriod})` : `Total Receipts (${data.latestPeriod})`}
                </div>
                <div className="text-sm font-extrabold text-orange-950">
                  {data.totalReceiptsThbMn !== null
                    ? `฿${data.totalReceiptsThbMn.toLocaleString('en-US', { maximumFractionDigits: 1 })} Mn`
                    : '—'}
                </div>
              </div>
              <div className="rounded-xl bg-amber-50/70 px-3 py-2">
                <div className="text-[11px] font-medium text-amber-800">
                  {lang === 'th' ? 'จำนวนสถานประกอบการ' : 'Active Establishments'}
                </div>
                <div className="text-sm font-extrabold text-amber-950">
                  {data.totalEstablishments !== null ? data.totalEstablishments.toLocaleString('en-US') : '—'}
                </div>
              </div>
              <div className="col-span-2 rounded-xl bg-slate-50 px-3 py-2 sm:col-span-1">
                <div className="text-[11px] font-medium text-slate-500">
                  {lang === 'th' ? 'ประเภทธุรกิจที่ติดตาม' : 'Tracked Sub-Sectors'}
                </div>
                <div className="text-sm font-extrabold text-slate-900">{data.byType.length}</div>
              </div>
            </div>
            <div ref={chartElRef} className="mt-3 h-[340px] w-full sm:h-[390px]" />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                <HardDrive className="h-3 w-3 text-slate-400" />
                Local ETL · {data.sourceName}
              </span>
              <span className="font-medium text-slate-600">
                {t.latestPrefix} {data.latestPeriod}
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
          onDownloadPng={() => downloadChartPng(modalChartRef.current, `Thailand Restaurants ${modalMetric}`)}
          onDownloadCsv={() =>
            downloadCsv(
              ['Restaurant Type', 'Receipts (THB Mn)', 'Receipts YoY (%)', 'Establishments', 'Establishments YoY (%)'],
              data.byType.map((x) => [x.name, x.receiptsThbMn, x.receiptsYoyPct, x.establishments, x.establishmentsYoyPct]),
              `Thailand Restaurant Breakdown ${data.latestPeriod}`
            )
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            {renderToggle(modalMetric, setModalMetric)}
          </div>
          <div ref={modalElRef} className="mt-3 h-[50vh] min-h-[380px] w-full sm:h-[58vh]" />
        </ChartModalShell>
      )}
    </>
  );
};
