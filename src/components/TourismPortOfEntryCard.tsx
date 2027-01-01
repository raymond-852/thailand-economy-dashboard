import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { HardDrive, Info, Maximize2, Plane, Ship, TrainFront } from 'lucide-react';
import type { TourismPortsData } from '../types';
import { downloadChartPng, downloadCsv } from '../utils/export';
import { useI18n, type Language } from '../i18n/I18nContext';
import { ChartModalShell } from './ChartModalShell';

type PortView = 'overview' | 'airports' | 'land_sea';

interface TourismPortOfEntryCardProps {
  data?: TourismPortsData | null;
  onOpenDetail: () => void;
}

const BORDER_COLORS: Record<string, string> = {
  Malaysia: '#10b981',
  Laos: '#0284c7',
  Cambodia: '#f59e0b',
  Myanmar: '#8b5cf6',
};

function buildPortOption(
  data: TourismPortsData,
  mode: PortView,
  isCompact: boolean,
  lang: Language
): echarts.EChartsOption {
  const rows =
    mode === 'overview'
      ? data.modeSummary.map((m) => ({
          label:
            m.mode === 'air'
              ? lang === 'th'
                ? 'ทางอากาศ (สนามบิน)'
                : 'Air (Airports)'
              : m.mode === 'land'
                ? lang === 'th'
                  ? 'ทางบก (ด่านพรมแดน)'
                  : 'Land (Border Checkpoints)'
                : lang === 'th'
                  ? 'ทางน้ำ (ท่าเรือ)'
                  : 'Sea (Seaports)',
          arrivals: m.arrivals,
          sharePct: m.sharePct,
          color: m.mode === 'air' ? '#0891b2' : m.mode === 'land' ? '#10b981' : '#6366f1',
        }))
      : mode === 'airports'
        ? data.airports.map((a) => ({
            label: a.code ? `${a.name} (${a.code})` : a.name,
            arrivals: a.arrivals,
            sharePct: a.sharePct,
            color: '#0891b2',
          }))
        : [
            ...data.landBorders.map((l) => ({
              label: l.borderCountry ? `${l.name} (${l.borderCountry})` : l.name,
              arrivals: l.arrivals,
              sharePct: l.sharePct,
              color: BORDER_COLORS[l.borderCountry ?? ''] ?? '#10b981',
            })),
            ...data.seaports.map((s) => ({
              label: `${s.name} (Sea)`,
              arrivals: s.arrivals,
              sharePct: s.sharePct,
              color: '#6366f1',
            })),
          ];

  const ordered = [...rows].reverse();
  return {
    animationDuration: 350,
    grid: { top: 20, right: isCompact ? 68 : 96, bottom: 24, left: isCompact ? 120 : 195 },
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
        formatter: (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : `${(v / 1_000).toFixed(0)}K`),
      },
    },
    yAxis: {
      type: 'category',
      data: ordered.map((r) => r.label),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: '#334155', fontSize: isCompact ? 10 : 11, fontWeight: 500 },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 22,
        data: ordered.map((r) => ({
          value: r.arrivals,
          itemStyle: { color: r.color, borderRadius: [0, 6, 6, 0] },
        })),
        label: {
          show: true,
          position: 'right',
          color: '#0f172a',
          fontSize: 11,
          fontWeight: 600,
          formatter: (p: unknown) => {
            const idx = (p as { dataIndex?: number }).dataIndex ?? 0;
            const r = ordered[idx];
            if (!r) return '';
            const val = r.arrivals >= 1_000_000 ? `${(r.arrivals / 1_000_000).toFixed(2)}M` : `${Math.round(r.arrivals / 1_000).toLocaleString()}K`;
            return `${val} (${r.sharePct.toFixed(1)}%)`;
          },
        },
      },
    ],
  };
}

export const TourismPortOfEntryCard: React.FC<TourismPortOfEntryCardProps> = ({
  data,
  onOpenDetail,
}) => {
  const { lang, t } = useI18n();
  const [mode, setMode] = useState<PortView>('airports');
  const [expanded, setExpanded] = useState(false);
  const [modalMode, setModalMode] = useState<PortView>('airports');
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
    chartRef.current?.setOption(buildPortOption(data, mode, isCompact, lang), true);
  }, [data, mode, isCompact, lang]);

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
    modalChartRef.current?.setOption(buildPortOption(data, modalMode, modalCompact, lang), true);
  }, [expanded, data, modalMode, modalCompact, lang]);

  const title =
    lang === 'th'
      ? `นักท่องเที่ยวต่างชาติแยกตามด่านเข้าเมือง (สนามบิน · ด่านพรมแดน · ท่าเรือ)`
      : `Foreign Tourist Arrivals by Port of Entry (Airports, Land Borders & Seaports)`;
  const subtitle =
    lang === 'th'
      ? 'แยกสนามบินหลัก (BKK, DMK, HKT, CNX, KBV, HDY, UTP, USM) ด่านชายแดนมาเลเซีย/ลาว/กัมพูชา/เมียนมา และท่าเรือ'
      : 'Breakdown across international airports (BKK, DMK, HKT, CNX, KBV, HDY, UTP, USM), land borders (Malaysia, Laos, Cambodia, Myanmar), and seaports';

  const renderToggle = (active: PortView, onChange: (v: PortView) => void) => (
    <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
      <button
        type="button"
        onClick={() => onChange('overview')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'overview' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'อากาศ/บก/น้ำ' : 'Air / Land / Sea'}
      </button>
      <button
        type="button"
        onClick={() => onChange('airports')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'airports' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'สนามบิน' : 'Airports'}
      </button>
      <button
        type="button"
        onClick={() => onChange('land_sea')}
        className={`rounded-lg px-2.5 py-1 transition-all ${active === 'land_sea' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
      >
        {lang === 'th' ? 'ด่านบกและท่าเรือ' : 'Land & Sea'}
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
          )}
        </div>

        {!data ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/90 p-5">
            <div className="flex items-start gap-3">
              <HardDrive className="mt-0.5 h-5 w-5 shrink-0 text-cyan-600" />
              <div className="min-w-0 flex-1">
                <h4 className="text-sm font-bold text-slate-900">
                  {lang === 'th'
                    ? 'พร้อมรับไฟล์ด่านตรวจคนเข้าเมืองทางการ (MOTS / สตม.)'
                    : 'Ready for Official MOTS / Immigration Port-of-Entry CSV Drop'}
                </h4>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {lang === 'th'
                    ? 'ระบบตั้งค่าเทมเพลตพร้อมรองรับข้อมูลจริง 100% ไว้ที่ data/local_drop/mots_port_of_entry.csv แล้ว (ไม่มีการประมาณการ) เมื่อเพิ่มตัวเลขทางการจาก กกท./สตม. และรัน Local ETL กราฟแยกสนามบิน ด่านพรมแดน และท่าเรือจะแสดงทันที'
                    : 'Template ready at data/local_drop/mots_port_of_entry.csv (strictly real official data — zero estimates). Add official MOTS / Immigration checkpoint figures and run Local ETL to populate all 3 gateway views.'}
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-3">
                  <div className="rounded-lg bg-white p-2.5 ring-1 ring-slate-200/80">
                    <div className="flex items-center gap-1.5 font-bold text-cyan-800">
                      <Plane className="h-3.5 w-3.5" />
                      <span>{lang === 'th' ? 'สนามบินนานาชาติ' : 'Airports (mode=air)'}</span>
                    </div>
                    <p className="mt-1 text-slate-600">BKK, DMK, HKT, CNX, KBV, HDY, UTP, USM</p>
                  </div>
                  <div className="rounded-lg bg-white p-2.5 ring-1 ring-slate-200/80">
                    <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                      <TrainFront className="h-3.5 w-3.5" />
                      <span>{lang === 'th' ? 'ด่านพรมแดนทางบก' : 'Land Borders (mode=land)'}</span>
                    </div>
                    <p className="mt-1 text-slate-600">
                      MY: Sadao, Padang Besar, Betong, Sungai Kolok · LA: Nong Khai, Mukdahan, Chiang Khong · KH: Aranyaprathet · MM: Mae Sai, Mae Sot
                    </p>
                  </div>
                  <div className="rounded-lg bg-white p-2.5 ring-1 ring-slate-200/80">
                    <div className="flex items-center gap-1.5 font-bold text-indigo-800">
                      <Ship className="h-3.5 w-3.5" />
                      <span>{lang === 'th' ? 'ท่าเรือนานาชาติ' : 'Seaports (mode=sea)'}</span>
                    </div>
                    <p className="mt-1 text-slate-600">Phuket Deep Sea, Laem Chabang, Samui, Krabi, Satun</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-3.5 grid grid-cols-3 gap-2">
              {data.modeSummary.map((m) => (
                <div key={m.mode} className="rounded-xl bg-slate-50 px-3 py-2">
                  <div className="text-[11px] font-medium text-slate-500">
                    {m.mode === 'air'
                      ? lang === 'th' ? 'ทางอากาศ' : 'Air Share'
                      : m.mode === 'land'
                        ? lang === 'th' ? 'ทางบก' : 'Land Share'
                        : lang === 'th' ? 'ทางน้ำ' : 'Sea Share'}
                  </div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {m.sharePct.toFixed(1)}%
                  </div>
                </div>
              ))}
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
          onDownloadPng={() => downloadChartPng(modalChartRef.current, `Thailand Tourism Ports ${modalMode}`)}
          onDownloadCsv={() => {
            const all = [...data.airports, ...data.landBorders, ...data.seaports];
            downloadCsv(
              ['Mode', 'Code', 'Checkpoint', 'Border Country', 'Arrivals', 'Share (%)', 'YoY (%)'],
              all.map((p) => [p.mode, p.code, p.name, p.borderCountry ?? '', p.arrivals, p.sharePct, p.yoyPct]),
              `Thailand Tourism Port of Entry ${data.latestPeriod}`
            );
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            {renderToggle(modalMode, setModalMode)}
          </div>
          <div ref={modalElRef} className="mt-3 h-[50vh] min-h-[380px] w-full sm:h-[58vh]" />
        </ChartModalShell>
      )}
    </>
  );
};
