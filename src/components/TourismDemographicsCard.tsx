import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Cloud, HardDrive, Info, Maximize2 } from 'lucide-react';
import type { TourismAnalyticsData } from '../types';
import { downloadChartPng, downloadCsv } from '../utils/export';
import { useI18n, type Language } from '../i18n/I18nContext';
import { localizeOrigin } from '../i18n/ui';
import { ChartModalShell } from './ChartModalShell';

type DemoView = 'nationality' | 'region' | 'profile';

interface TourismDemographicsCardProps {
  data: TourismAnalyticsData;
  onOpenDetail: () => void;
}

const REGION_COLORS: Record<string, string> = {
  'East Asia': '#0891b2',
  'South-East Asia': '#10b981',
  Europe: '#6366f1',
  'South Asia': '#f59e0b',
  'The Americas': '#ec4899',
  Oceania: '#0284c7',
  'Middle East': '#8b5cf6',
  Africa: '#64748b',
};

const REGION_TH: Record<string, string> = {
  'East Asia': 'เอเชียตะวันออก',
  'South-East Asia': 'เอเชียตะวันออกเฉียงใต้ (อาเซียน)',
  Europe: 'ยุโรป',
  'South Asia': 'เอเชียใต้',
  'The Americas': 'อเมริกา',
  Oceania: 'โอเชียเนีย',
  'Middle East': 'ตะวันออกกลาง',
  Africa: 'แอฟริกา',
};

function fmtArrivals(v: number, lang: Language): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}${lang === 'th' ? ' ล้าน' : 'M'}`;
  if (v >= 1_000) return `${Math.round(v / 1_000).toLocaleString('en-US')}K`;
  return v.toLocaleString('en-US');
}

function buildOption(
  data: TourismAnalyticsData,
  mode: DemoView,
  isCompact: boolean,
  lang: Language
): echarts.EChartsOption {
  if (mode === 'nationality') {
    const items = [...data.byNationality.slice(0, isCompact ? 12 : 15)].reverse();
    return {
      animationDuration: 350,
      grid: {
        top: 20,
        right: isCompact ? 62 : 90,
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
          const yoyStr =
            it.yoyPct === null
              ? 'N/A'
              : `${it.yoyPct >= 0 ? '+' : ''}${it.yoyPct.toFixed(1)}% YoY`;
          return [
            `<div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${it.name} (${data.arrivalsPeriod})</div>`,
            `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'นักท่องเที่ยว:' : 'Arrivals:'}</span><strong>${it.arrivals.toLocaleString('en-US')}</strong></div>`,
            `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'สัดส่วน:' : 'Share:'}</span><strong>${it.sharePct.toFixed(1)}%</strong></div>`,
            `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">YoY:</span><strong style="color:${(it.yoyPct ?? 0) >= 0 ? '#34d399' : '#fb7185'}">${yoyStr}</strong></div>`,
          ].join('');
        },
      },
      xAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
        axisLabel: {
          color: '#64748b',
          fontSize: isCompact ? 10 : 11,
          formatter: (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : `${(v / 1_000).toFixed(0)}K`),
        },
      },
      yAxis: {
        type: 'category',
        data: items.map((i) => i.name),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: '#334155', fontSize: isCompact ? 10 : 11, fontWeight: 500 },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 20,
          data: items.map((it) => ({
            value: it.arrivals,
            itemStyle: {
              color: REGION_COLORS[it.region] ?? '#0891b2',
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
              return it ? `${fmtArrivals(it.arrivals, lang)} (${it.sharePct.toFixed(1)}%)` : '';
            },
          },
        },
      ],
    };
  }

  if (mode === 'region') {
    const items = [...data.byRegion].reverse();
    return {
      animationDuration: 350,
      grid: {
        top: 20,
        right: isCompact ? 72 : 105,
        bottom: 24,
        left: isCompact ? 115 : 165,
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
          const regName = lang === 'th' ? REGION_TH[it.region] ?? it.region : it.region;
          const yoyStr =
            it.yoyPct === null ? 'N/A' : `${it.yoyPct >= 0 ? '+' : ''}${it.yoyPct.toFixed(1)}% YoY`;
          return [
            `<div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${regName}</div>`,
            `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'นักท่องเที่ยว:' : 'Arrivals:'}</span><strong>${it.arrivals.toLocaleString('en-US')}</strong></div>`,
            `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">${lang === 'th' ? 'สัดส่วน:' : 'Share:'}</span><strong>${it.sharePct.toFixed(1)}%</strong></div>`,
            `<div style="display:flex;justify-content:space-between;gap:14px"><span style="color:#cbd5e1">YoY:</span><strong style="color:${(it.yoyPct ?? 0) >= 0 ? '#34d399' : '#fb7185'}">${yoyStr}</strong></div>`,
          ].join('');
        },
      },
      xAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
        axisLabel: {
          color: '#64748b',
          fontSize: isCompact ? 10 : 11,
          formatter: (v: number) => `${(v / 1_000_000).toFixed(1)}M`,
        },
      },
      yAxis: {
        type: 'category',
        data: items.map((i) => (lang === 'th' ? REGION_TH[i.region] ?? i.region : i.region)),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: '#334155', fontSize: isCompact ? 10 : 11, fontWeight: 600 },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 24,
          data: items.map((it) => ({
            value: it.arrivals,
            itemStyle: { color: REGION_COLORS[it.region] ?? '#0891b2', borderRadius: [0, 6, 6, 0] },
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
              return it ? `${fmtArrivals(it.arrivals, lang)} (${it.sharePct.toFixed(1)}%)` : '';
            },
          },
        },
      ],
    };
  }

  // Age & Gender profile (when loaded from mots_demographics.csv)
  const ages = data.demographics?.ageGroups ?? [];
  return {
    animationDuration: 350,
    grid: { top: 28, right: 20, bottom: 28, left: 48 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      confine: true,
      backgroundColor: 'rgba(15, 23, 42, 0.94)',
      textStyle: { color: '#f8fafc', fontSize: 12 },
    },
    xAxis: {
      type: 'category',
      data: ages.map((a) => a.group),
      axisLabel: { color: '#475569', fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      name: '%',
      splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
      axisLabel: { color: '#64748b', formatter: '{value}%' },
    },
    series: [
      {
        name: lang === 'th' ? 'สัดส่วน (%)' : 'Share (%)',
        type: 'bar',
        barMaxWidth: 36,
        itemStyle: { color: '#0891b2', borderRadius: [6, 6, 0, 0] },
        data: ages.map((a) => a.sharePct),
      },
    ],
  };
}

export const TourismDemographicsCard: React.FC<TourismDemographicsCardProps> = ({
  data,
  onOpenDetail,
}) => {
  const { lang, t } = useI18n();
  const [mode, setMode] = useState<DemoView>('nationality');
  const [expanded, setExpanded] = useState(false);
  const [modalMode, setModalMode] = useState<DemoView>('nationality');
  const [isCompact, setIsCompact] = useState(false);
  const [modalCompact, setModalCompact] = useState(false);

  const chartElRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const modalElRef = useRef<HTMLDivElement | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);

  const topNat = data.byNationality[0];
  const secondNat = data.byNationality[1];
  const topReg = data.byRegion[0];
  const hasProfile = Boolean(data.demographics && data.demographics.ageGroups.length > 0);

  useEffect(() => {
    const el = chartElRef.current;
    if (!el || (mode === 'profile' && !hasProfile)) return;
    const chart = echarts.init(el);
    chartRef.current = chart;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 600;
      setIsCompact(w < 500);
      chart.resize();
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, [mode, hasProfile]);

  useEffect(() => {
    if (!chartRef.current || (mode === 'profile' && !hasProfile)) return;
    chartRef.current.setOption(buildOption(data, mode, isCompact, lang), true);
  }, [data, mode, isCompact, lang, hasProfile]);

  useEffect(() => {
    if (!expanded || (modalMode === 'profile' && !hasProfile)) return;
    const el = modalElRef.current;
    if (!el) return;
    const chart = echarts.init(el);
    modalChartRef.current = chart;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 800;
      setModalCompact(w < 500);
      chart.resize();
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.dispose();
      modalChartRef.current = null;
    };
  }, [expanded, modalMode, hasProfile]);

  useEffect(() => {
    if (!expanded || !modalChartRef.current || (modalMode === 'profile' && !hasProfile)) return;
    modalChartRef.current.setOption(buildOption(data, modalMode, modalCompact, lang), true);
  }, [expanded, data, modalMode, modalCompact, lang, hasProfile]);

  const handleDownloadCsv = () => {
    if (modalMode === 'region') {
      downloadCsv(
        ['Region', `Arrivals (${data.arrivalsPeriod})`, 'Share (%)', 'YoY (%)'],
        data.byRegion.map((r) => [r.region, r.arrivals, r.sharePct, r.yoyPct]),
        `Thailand Tourist Arrivals by Region ${data.arrivalsPeriod}`
      );
      return;
    }
    downloadCsv(
      ['Nationality', 'Region', `Arrivals (${data.arrivalsPeriod})`, 'Share (%)', 'YoY (%)'],
      data.byNationality.map((n) => [n.name, n.region, n.arrivals, n.sharePct, n.yoyPct]),
      `Thailand Tourist Arrivals by Nationality ${data.arrivalsPeriod}`
    );
  };

  const title =
    lang === 'th'
      ? `นักท่องเที่ยวต่างชาติแยกตามสัญชาติและภูมิภาค (${data.arrivalsPeriod})`
      : `Foreign Tourist Arrivals by Nationality, Region & Profile (${data.arrivalsPeriod})`;
  const subtitle =
    lang === 'th'
      ? 'ข้อมูลทางการจากกระทรวงการท่องเที่ยวและกีฬา (กกท.) แยกสัญชาติหลัก 18 ประเทศ 8 ภูมิภาคโลก และโครงสร้างอายุ/เพศ'
      : 'Official MOTS Thailand international visitor breakdown across top 18 nationalities, 8 world regions, and age/gender profile';

  const renderToggle = (active: DemoView, onChange: (v: DemoView) => void) => (
    <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
      <button
        type="button"
        onClick={() => onChange('nationality')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'nationality' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'สัญชาติ' : 'Nationality'}
      </button>
      <button
        type="button"
        onClick={() => onChange('region')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'region' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'ภูมิภาค' : 'Region'}
      </button>
      <button
        type="button"
        onClick={() => onChange('profile')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'profile' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'อายุ/เพศ' : 'Age & Gender'}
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

        {/* 4 Summary KPI Tiles */}
        <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl bg-cyan-50/70 px-3 py-2">
            <div className="text-[11px] font-medium text-cyan-800">
              {lang === 'th' ? `นักท่องเที่ยวสะสม (${data.arrivalsPeriod})` : `Total Arrivals (${data.arrivalsPeriod})`}
            </div>
            <div className="text-sm font-extrabold text-cyan-950">
              {fmtArrivals(data.totalArrivals, lang)}
              {data.totalArrivalsYoyPct !== null && (
                <span className={`ml-1.5 text-xs font-bold ${data.totalArrivalsYoyPct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {data.totalArrivalsYoyPct >= 0 ? '+' : ''}
                  {data.totalArrivalsYoyPct.toFixed(1)}%
                </span>
              )}
            </div>
          </div>
          {topNat && (
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-500">
                {lang === 'th' ? 'ตลาดอันดับ 1' : '#1 Source Market'}
              </div>
              <div className="text-sm font-extrabold text-slate-900">
                {topNat.name}{' '}
                <span className="text-xs font-semibold text-cyan-700">({topNat.sharePct.toFixed(1)}%)</span>
              </div>
            </div>
          )}
          {secondNat && (
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-500">
                {lang === 'th' ? 'ตลาดอันดับ 2' : '#2 Source Market'}
              </div>
              <div className="text-sm font-extrabold text-slate-900">
                {secondNat.name}{' '}
                <span className="text-xs font-semibold text-emerald-700">({secondNat.sharePct.toFixed(1)}%)</span>
              </div>
            </div>
          )}
          {topReg && (
            <div className="rounded-xl bg-indigo-50/70 px-3 py-2">
              <div className="text-[11px] font-medium text-indigo-700">
                {lang === 'th' ? 'ภูมิภาคหลักอันดับ 1' : 'Top Region'}
              </div>
              <div className="truncate text-sm font-extrabold text-indigo-950">
                {lang === 'th' ? REGION_TH[topReg.region] ?? topReg.region : topReg.region}{' '}
                <span className="text-xs font-semibold text-indigo-600">({topReg.sharePct.toFixed(1)}%)</span>
              </div>
            </div>
          )}
        </div>

        {/* Chart or Local Drop Prompt for Age/Gender */}
        {mode === 'profile' && !hasProfile ? (
          <div
            key="profile-empty"
            className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center"
          >
            <HardDrive className="h-7 w-7 text-slate-400" />
            <h4 className="mt-2.5 text-sm font-bold text-slate-800">
              {lang === 'th'
                ? 'พร้อมรับไฟล์ข้อมูลอายุและเพศนักท่องเที่ยวจาก กกท. (MOTS)'
                : 'Ready for Official MOTS Inbound Age & Gender Profile CSV'}
            </h4>
            <p className="mt-1 max-w-lg text-xs leading-relaxed text-slate-500">
              {lang === 'th'
                ? 'เพื่อยึดหลักใช้เฉพาะข้อมูลทางการจริง 100% สามารถเติมตัวเลขอายุและเพศจากรายงาน MOTS Inbound Profile ลงในไฟล์ data/local_drop/mots_demographics.csv แล้วรัน Local ETL เพื่อแสดงกราฟทันที'
                : 'To strictly enforce real official data only (zero estimates), add official MOTS Inbound Profile rows into data/local_drop/mots_demographics.csv and run Local ETL to activate this breakdown.'}
            </p>
          </div>
        ) : (
          <div key="demo-canvas" ref={chartElRef} className="mt-3 h-[360px] w-full sm:h-[420px]" />
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
            <Cloud className="h-3 w-3 text-slate-400" />
            {localizeOrigin(data.origin, lang)} · {data.arrivalsSourceName}
          </span>
          <span className="font-medium text-slate-600">
            {t.latestPrefix} {data.arrivalsPeriod}
          </span>
        </div>
      </article>

      <ChartModalShell
        open={expanded}
        title={title}
        subtitle={subtitle}
        onClose={() => setExpanded(false)}
        onOpenMethodology={onOpenDetail}
        onDownloadPng={() => downloadChartPng(modalChartRef.current, `Thailand Tourism ${modalMode}`)}
        onDownloadCsv={handleDownloadCsv}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {renderToggle(modalMode, setModalMode)}
        </div>
        {modalMode === 'profile' && !hasProfile ? (
          <div
            key="modal-profile-empty"
            className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-xs text-slate-600"
          >
            {lang === 'th'
              ? 'กรุณาเพิ่มข้อมูลจริงใน data/local_drop/mots_demographics.csv'
              : 'Add official MOTS rows to data/local_drop/mots_demographics.csv to render Age & Gender.'}
          </div>
        ) : (
          <div key="modal-demo-canvas" ref={modalElRef} className="mt-3 h-[50vh] min-h-[380px] w-full sm:h-[58vh]" />
        )}
      </ChartModalShell>
    </>
  );
};
