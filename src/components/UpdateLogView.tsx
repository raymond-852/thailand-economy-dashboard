import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  CalendarClock,
  ExternalLink,
  History,
  Search,
  Sparkles,
} from 'lucide-react';
import type { DashboardPayload, UpdateLogEntry, UpdateLogItem } from '../types';
import {
  formatDelta,
  formatUtcTimestamp,
  formatValue,
  getStatusBadgeClasses,
  getStatusDotColor,
  getStatusLabel,
} from '../utils/format';
import { useI18n } from '../i18n/I18nContext';
import { localizeOrigin, localizeUnit } from '../i18n/ui';

interface UpdateLogViewProps {
  data: DashboardPayload;
  onJumpToSeries: (industryId: string, seriesId: string) => void;
}

const GITHUB_ISSUES_URL = 'https://github.com/raymond-852/thailand-economy-dashboard/issues';

export const UpdateLogView: React.FC<UpdateLogViewProps> = ({ data, onJumpToSeries }) => {
  const { lang, t } = useI18n();
  const [query, setQuery] = useState('');
  const [selectedSector, setSelectedSector] = useState<string>('all');

  const industryById = useMemo(
    () => new Map(data.industries.map((ind) => [ind.id, ind])),
    [data.industries]
  );

  // Use persistent dashboard.updateLog; fall back gracefully to meta.newDataUpdates or loaded series snapshot
  const entries: UpdateLogEntry[] = useMemo(() => {
    if (data.updateLog && data.updateLog.length > 0) {
      return data.updateLog;
    }
    if (data.meta.newDataUpdates && data.meta.newDataUpdates.length > 0) {
      return [
        {
          generatedAt: data.meta.generatedAt,
          etlMode: data.meta.runMode,
          overallStatus: data.meta.overallStatus,
          overallScore: data.meta.overallScore,
          updatesCount: data.meta.newDataUpdates.length,
          updates: data.meta.newDataUpdates,
        },
      ];
    }
    const snapshotUpdates: UpdateLogItem[] = data.series
      .filter((s) => Boolean(s.latestDate))
      .map((s) => ({
        id: s.id,
        title: s.title,
        industry: s.industry,
        previousDate: null,
        latestDate: s.latestDate ?? '—',
        latestValue: s.latestValue,
        unit: s.unit,
        latestYoy: s.latestYoy,
        isRate: s.isRate,
        origin: s.origin,
      }));
    return snapshotUpdates.length > 0
      ? [
          {
            generatedAt: data.meta.generatedAt,
            etlMode: data.meta.runMode,
            overallStatus: data.meta.overallStatus,
            overallScore: data.meta.overallScore,
            updatesCount: snapshotUpdates.length,
            updates: snapshotUpdates,
          },
        ]
      : [];
  }, [data]);

  const totalLoggedUpdates = useMemo(
    () => entries.reduce((acc, e) => acc + e.updates.length, 0),
    [entries]
  );

  const sectorCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      for (const u of entry.updates) {
        counts.set(u.industry, (counts.get(u.industry) ?? 0) + 1);
      }
    }
    return data.industries
      .filter((ind) => (counts.get(ind.id) ?? 0) > 0)
      .map((ind) => ({
        id: ind.id,
        shortName: ind.shortName,
        accent: ind.accent,
        count: counts.get(ind.id) ?? 0,
      }));
  }, [entries, data.industries]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredEntries = useMemo(() => {
    return entries
      .map((entry) => {
        const matched = entry.updates.filter((u) => {
          if (selectedSector !== 'all' && u.industry !== selectedSector) return false;
          if (!normalizedQuery) return true;
          const ind = industryById.get(u.industry);
          const haystack = [
            u.title,
            u.latestDate,
            u.previousDate ?? '',
            u.origin,
            ind?.name ?? '',
            ind?.shortName ?? '',
          ]
            .join(' ')
            .toLowerCase();
          return haystack.includes(normalizedQuery);
        });
        return { ...entry, updates: matched };
      })
      .filter((entry) => entry.updates.length > 0);
  }, [entries, selectedSector, normalizedQuery, industryById]);

  const latestEntry = entries[0];

  return (
    <div className="space-y-5">
      {/* Header Banner + Summary Tiles */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm sm:h-12 sm:w-12">
              <History className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-extrabold text-slate-900 sm:text-2xl">
                  {t.updateLogTitle}
                </h2>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                  <Sparkles className="h-3 w-3" />
                  {t.updateLogRefreshes(entries.length)}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
                {t.updateLogSubtitle}
              </p>
            </div>
          </div>

          <a
            href={GITHUB_ISSUES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-white hover:text-blue-700"
          >
            <Bell className="h-3.5 w-3.5 text-emerald-600" />
            <span>{t.githubEmailLog}</span>
            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
          </a>
        </div>

        {/* 4 Summary Tiles */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-[11px] font-medium text-slate-500">{t.latestDataRefresh}</div>
            <div className="mt-1 text-xs font-bold text-slate-900 sm:text-sm">
              {formatUtcTimestamp(latestEntry?.generatedAt ?? data.meta.generatedAt, lang)}
            </div>
          </div>
          <div className="rounded-xl bg-emerald-50/70 p-3">
            <div className="text-[11px] font-medium text-emerald-700">{t.latestNewReleases}</div>
            <div className="mt-1 text-lg font-extrabold text-emerald-950">
              {latestEntry?.updatesCount ?? 0}
            </div>
          </div>
          <div className="rounded-xl bg-blue-50/70 p-3">
            <div className="text-[11px] font-medium text-blue-700">{t.totalLoggedUpdates}</div>
            <div className="mt-1 text-lg font-extrabold text-blue-950">{totalLoggedUpdates}</div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
              <span>{t.autoCheckSchedule}</span>
            </div>
            <div className="mt-1 text-xs font-bold text-slate-900 sm:text-sm">
              {t.scheduleDesc}
            </div>
          </div>
        </div>

        {/* Search + Sector Filter Pills */}
        <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.updateLogTitle}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/80 py-2.5 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedSector('all')}
              className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                selectedSector === 'all'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              <span>{t.allSectorsFilter}</span>
              <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px]">
                {totalLoggedUpdates}
              </span>
            </button>

            {sectorCounts.map((sec) => {
              const active = selectedSector === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setSelectedSector(sec.id)}
                  className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                    active
                      ? 'text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                  style={active ? { backgroundColor: sec.accent } : undefined}
                >
                  <span>{sec.shortName}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                    }`}
                  >
                    {sec.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Chronological Release Cards */}
      {filteredEntries.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center shadow-xs">
          <p className="text-sm font-semibold text-slate-700">{t.noMatchingUpdates}</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSelectedSector('all');
            }}
            className="mt-3 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            {t.allSectorsFilter}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredEntries.map((entry, idx) => (
            <section
              key={`${entry.generatedAt}-${idx}`}
              className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs"
            >
              {/* Entry Card Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-5">
                <div className="flex flex-wrap items-center gap-2">
                  {idx === 0 && (
                    <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                      {t.latestBadge}
                    </span>
                  )}
                  <span className="text-xs font-bold text-slate-900 sm:text-sm">
                    {formatUtcTimestamp(entry.generatedAt, lang)}
                  </span>
                  <span className="rounded-md bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                    {entry.etlMode}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500">
                    {lang === 'th'
                      ? `${entry.updates.length} รายการ`
                      : `${entry.updates.length} ${entry.updates.length === 1 ? 'update' : 'updates'}`}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${getStatusBadgeClasses(entry.overallStatus)}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${getStatusDotColor(entry.overallStatus)}`}
                    />
                    {getStatusLabel(entry.overallStatus, lang)} ({entry.overallScore > 0 ? '+' : ''}
                    {entry.overallScore.toFixed(1)})
                  </span>
                </div>
              </div>

              {/* Responsive Table */}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <th className="px-4 py-2.5 sm:px-5">{t.colSector}</th>
                      <th className="px-3 py-2.5">{t.colIndicator}</th>
                      <th className="px-3 py-2.5">{t.colPeriodUpdate}</th>
                      <th className="px-3 py-2.5 text-right">{t.colLatestValue}</th>
                      <th className="px-3 py-2.5 text-right">{t.colYoy}</th>
                      <th className="px-4 py-2.5 text-right sm:px-5">{t.colAction}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {entry.updates.map((item) => {
                      const ind = industryById.get(item.industry);
                      const yoyPos = (item.latestYoy ?? 0) >= 0;
                      const unitDisp = localizeUnit(item.unit, lang);
                      return (
                        <tr
                          key={`${entry.generatedAt}-${item.id}`}
                          onClick={() => onJumpToSeries(item.industry, item.id)}
                          className="cursor-pointer transition-colors hover:bg-blue-50/50"
                        >
                          <td className="whitespace-nowrap px-4 py-2.5 sm:px-5">
                            <span
                              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px] font-semibold text-white"
                              style={{ backgroundColor: ind?.accent ?? '#475569' }}
                            >
                              {ind?.shortName ?? item.industry}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-900">{item.title}</div>
                            <div className="text-[11px] text-slate-400">
                              {localizeOrigin(item.origin, lang)}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-slate-600">
                            {item.previousDate ? (
                              <>
                                <span className="text-slate-400">{item.previousDate}</span>
                                <span className="mx-1 text-slate-300">→</span>
                                <strong className="text-slate-900">{item.latestDate}</strong>
                              </>
                            ) : (
                              <strong className="text-emerald-700">{item.latestDate}</strong>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-slate-900">
                            {item.latestValue !== null
                              ? `${formatValue(item.latestValue, item.unit)}${item.unit === '%' ? '' : ` ${unitDisp}`}`
                              : '—'}
                          </td>
                          <td
                            className={`whitespace-nowrap px-3 py-2.5 text-right font-semibold ${
                              item.latestYoy === null
                                ? 'text-slate-400'
                                : yoyPos
                                  ? 'text-emerald-600'
                                  : 'text-rose-600'
                            }`}
                          >
                            {formatDelta(item.latestYoy, item.isRate)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-right sm:px-5">
                            <span className="inline-flex items-center gap-1 font-semibold text-blue-600">
                              <span>{t.viewArrow.replace(' →', '')}</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
