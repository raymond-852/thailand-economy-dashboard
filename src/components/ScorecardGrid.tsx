import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { Scorecard } from '../types';
import {
  formatDelta,
  formatValue,
  getStatusBadgeClasses,
  getStatusDotColor,
} from '../utils/format';
import { IndustryIcon } from './IndustryIcon';
import { Sparkline } from './Sparkline';

interface ScorecardGridProps {
  scorecards: Scorecard[];
  onSelectIndustry: (industryId: string) => void;
}

export const ScorecardGrid: React.FC<ScorecardGridProps> = ({
  scorecards,
  onSelectIndustry,
}) => {
  return (
    <section aria-label="Industry Business Prospect Scorecard">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900 sm:text-lg">
            Industry Business Prospect Scorecard
          </h2>
          <p className="text-xs text-slate-500 sm:text-sm">
            Tap any industry card to inspect its grouped charts and leading corporate indicators.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {scorecards.map((sc) => {
          const kpi = sc.primaryKpi;
          const yoyPos = (kpi?.yoy ?? 0) >= 0;

          return (
            <button
              key={sc.industryId}
              type="button"
              onClick={() => onSelectIndustry(sc.industryId)}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 active:scale-[0.99]"
            >
              <div>
                {/* Top row: Icon + Name + Status badge */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                      style={{ backgroundColor: sc.accent }}
                    >
                      <IndustryIcon name={sc.icon} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-bold text-slate-900">
                        {sc.name}
                      </h3>
                      <span className="text-[11px] font-medium text-slate-400">
                        {sc.seriesCount} grouped charts
                      </span>
                    </div>
                  </div>

                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${getStatusBadgeClasses(sc.status)}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${getStatusDotColor(sc.status)}`} />
                    {sc.status}
                  </span>
                </div>

                {/* Primary KPI + Sparkline */}
                <div className="mt-4 flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-medium text-slate-500" title={kpi?.label}>
                      {kpi?.label ?? 'Primary Indicator'}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1.5">
                      <span className="text-xl font-extrabold tracking-tight text-slate-900">
                        {kpi ? formatValue(kpi.value, kpi.unit) : '—'}
                      </span>
                      {kpi && kpi.unit !== '%' && (
                        <span className="text-[11px] font-medium text-slate-400">{kpi.unit}</span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold">
                      <span className={kpi?.yoy === null || kpi?.yoy === undefined ? 'text-slate-400' : yoyPos ? 'text-emerald-600' : 'text-rose-600'}>
                        {kpi ? `${formatDelta(kpi.yoy, kpi.isRate)} YoY` : '—'}
                      </span>
                      {kpi?.date && (
                        <span className="text-[11px] font-normal text-slate-400">
                          ({kpi.date})
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="w-24 shrink-0 sm:w-28">
                    <Sparkline data={sc.sparkline} color={sc.accent} />
                  </div>
                </div>

                {/* Takeaway */}
                <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-slate-600">
                  {sc.takeaway}
                </p>
              </div>

              {/* Footer link */}
              <div className="mt-3.5 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs font-semibold text-blue-600 group-hover:text-blue-700">
                <span>
                  Score: {sc.prospectScore > 0 ? `+${sc.prospectScore.toFixed(1)}` : sc.prospectScore.toFixed(1)}
                </span>
                <span className="inline-flex items-center gap-1">
                  Explore {sc.shortName}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
