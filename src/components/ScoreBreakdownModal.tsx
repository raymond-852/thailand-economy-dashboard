import React, { useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Calculator,
  Layers,
  Scale,
  X,
} from 'lucide-react';
import type { Scorecard, SeriesItem } from '../types';
import { getStatusBadgeClasses, getStatusDotColor, getStatusLabel } from '../utils/format';
import {
  computeOverallScoreBreakdown,
  computeSectorScoreBreakdown,
} from '../utils/scoring';
import { useI18n } from '../i18n/I18nContext';
import { IndustryIcon } from './IndustryIcon';

export type ScoreModalTarget =
  | { mode: 'overall' }
  | { mode: 'sector'; industryId: string; fromOverall?: boolean };

interface ScoreBreakdownModalProps {
  target: ScoreModalTarget | null;
  scorecards: Scorecard[];
  series: SeriesItem[];
  referenceYear?: number;
  onClose: () => void;
  onChangeTarget: (next: ScoreModalTarget) => void;
  onJumpToSeries: (industryId: string, seriesId: string) => void;
  onSelectIndustry: (industryId: string) => void;
}

function fmtSigned(val: number, decimals = 2): string {
  const fixed = Math.abs(val) < 0.005 ? (0).toFixed(decimals) : val.toFixed(decimals);
  return val > 0 ? `+${fixed}` : fixed;
}

export const ScoreBreakdownModal: React.FC<ScoreBreakdownModalProps> = ({
  target,
  scorecards,
  series,
  referenceYear,
  onClose,
  onChangeTarget,
  onJumpToSeries,
  onSelectIndustry,
}) => {
  const { lang, t } = useI18n();
  const localizeTier = (weight: number) => {
    if (weight >= 1.4) return t.tierShort.primary;
    if (weight >= 1.1) return t.tierShort.core;
    if (weight >= 0.9) return t.tierShort.secondary;
    if (weight > 0) return t.tierShort.structural;
    return t.tierShort.neutral;
  };
  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = prevOverflow;
    };
  }, [target, onClose]);

  const activeScorecard = useMemo(() => {
    if (!target || target.mode !== 'sector') return null;
    return scorecards.find((s) => s.industryId === target.industryId) ?? null;
  }, [target, scorecards]);

  const sectorBreakdown = useMemo(() => {
    if (!target || target.mode !== 'sector') return null;
    return computeSectorScoreBreakdown(target.industryId, series, referenceYear);
  }, [target, series, referenceYear]);

  const overallBreakdown = useMemo(() => {
    if (!target || target.mode !== 'overall') return null;
    return computeOverallScoreBreakdown(scorecards, series, referenceYear);
  }, [target, scorecards, series, referenceYear]);

  if (!target) return null;

  const isSector = target.mode === 'sector' && activeScorecard && sectorBreakdown;

  const handleRowJump = (industryId: string, seriesId: string) => {
    onClose();
    onJumpToSeries(industryId, seriesId);
  };

  const handleExploreSector = (industryId: string) => {
    onClose();
    onSelectIndustry(industryId);
  };

  return (
    <div
      data-stacked-modal="true"
      className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="score-breakdown-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-w-4xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile drag-handle hint */}
        <div className="mx-auto mt-3 mb-1 h-1 w-10 shrink-0 rounded-full bg-slate-200 sm:hidden" />

        {/* Sticky Modal Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-5 pt-3 pb-4 sm:px-6 sm:pt-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {isSector && target.fromOverall && (
                <button
                  type="button"
                  onClick={() => onChangeTarget({ mode: 'overall' })}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-200"
                >
                  <ArrowLeft className="h-3 w-3" />
                  <span>{t.allSectorsBack}</span>
                </button>
              )}
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                <Calculator className="h-3 w-3" />
                <span>{isSector ? t.sectorBreakdownBadge : t.overallFormulaBadge}</span>
              </span>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
              {isSector && (
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white shadow-2xs"
                  style={{ backgroundColor: activeScorecard.accent }}
                >
                  <IndustryIcon name={activeScorecard.icon} className="h-4 w-4" />
                </span>
              )}
              <h2
                id="score-breakdown-title"
                className="text-base font-extrabold leading-snug text-slate-900 sm:text-lg"
              >
                {isSector ? activeScorecard.name : t.overallScoreTitle}
              </h2>
              {isSector ? (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${getStatusBadgeClasses(activeScorecard.status)}`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${getStatusDotColor(activeScorecard.status)}`}
                  />
                  {getStatusLabel(activeScorecard.status, lang)} ({fmtSigned(activeScorecard.prospectScore, 2)})
                </span>
              ) : overallBreakdown ? (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${getStatusBadgeClasses(overallBreakdown.status)}`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${getStatusDotColor(overallBreakdown.status)}`}
                  />
                  {getStatusLabel(overallBreakdown.status, lang)} ({fmtSigned(overallBreakdown.overallScore, 2)})
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {isSector
                ? t.sectorBreakdownSub
                : t.overallBreakdownSub(overallBreakdown?.sectorCount ?? scorecards.length)}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200"
            aria-label={t.close}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
          {isSector ? (
            <>
              {/* 1. Exact Live Substituted Formula */}
              <section className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5 sm:p-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-900">
                  <Calculator className="h-4 w-4 text-indigo-600" />
                  <span>{t.exactLiveFormula}</span>
                </div>
                <div className="mt-2 overflow-x-auto rounded-lg border border-indigo-100 bg-white px-3 py-2 font-mono text-[11px] font-semibold text-indigo-950 sm:text-xs">
                  Score = Σ (clamp(dᵢ × mᵢ, −25, +25) × wᵢ) ÷ Σ wᵢ
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-700">
                  <span className="font-semibold text-slate-500">{t.liveSubstitution}</span>
                  <span className="rounded-lg bg-white px-2.5 py-1 font-mono font-bold text-slate-900 ring-1 ring-indigo-200/80">
                    {fmtSigned(sectorBreakdown.weightedSum, 2)} ÷ {sectorBreakdown.totalWeight.toFixed(1)} ={' '}
                    <span
                      className={
                        sectorBreakdown.computedScore >= 2
                          ? 'text-emerald-700'
                          : sectorBreakdown.computedScore <= -2
                            ? 'text-rose-700'
                            : 'text-amber-700'
                      }
                    >
                      {fmtSigned(sectorBreakdown.computedScore, 2)}
                    </span>
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {t.scoredNeutralSummary(
                      sectorBreakdown.scoredItems.length,
                      sectorBreakdown.neutralItems.length
                    )}
                  </span>
                </div>
              </section>

              {/* 2. Interactive Component Table */}
              <section>
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                    <Layers className="h-3.5 w-3.5 text-blue-600" />
                    <span>{t.scoredComponentsHeading}</span>
                  </div>
                  <span className="hidden text-[11px] text-slate-400 sm:inline">
                    {t.clickRowToJump}
                  </span>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200/90">
                  <table className="min-w-[640px] w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5">{t.colIndicatorComponent}</th>
                        <th className="px-2.5 py-2.5">{t.colPeriod}</th>
                        <th className="px-2.5 py-2.5 text-right">{t.colRawYoy}</th>
                        <th className="px-2.5 py-2.5 text-center">{t.colPolarity}</th>
                        <th className="px-2.5 py-2.5 text-right">{t.colClamped}</th>
                        <th className="px-2.5 py-2.5 text-right">{t.colWeight}</th>
                        <th className="px-3 py-2.5 text-right">{t.colContrib}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {sectorBreakdown.scoredItems.map((item) => {
                        const unitSuffix = item.series.isRate ? ' pp' : '%';
                        const positive = item.weightedContribution >= 0;
                        return (
                          <tr
                            key={item.series.id}
                            onClick={() => handleRowJump(item.series.industry, item.series.id)}
                            className="cursor-pointer transition-colors hover:bg-blue-50/50"
                            title={item.series.title}
                          >
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                                <span>{item.series.title}</span>
                                <ArrowUpRight className="h-3 w-3 shrink-0 text-slate-400" />
                              </div>
                              <div className="text-[10px] font-medium text-slate-400">
                                {localizeTier(item.weight)}
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2.5 font-mono text-[11px] text-slate-600">
                              {item.latestDate}
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2.5 text-right font-mono font-semibold text-slate-800">
                              {fmtSigned(item.rawMetric, 2)}
                              {unitSuffix}
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2.5 text-center">
                              <span
                                className={`inline-flex rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                                  item.polaritySign === 1
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-amber-50 text-amber-800'
                                }`}
                                title={
                                  item.polaritySign === 1
                                    ? t.polarityHigherTitle
                                    : t.polarityLowerTitle
                                }
                              >
                                {item.polaritySign === 1 ? '+1' : '−1'}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2.5 text-right font-mono font-semibold text-slate-800">
                              <span>{fmtSigned(item.clampedValue, 2)}</span>
                              {item.wasClamped && (
                                <span
                                  className="ml-1 inline-flex rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-800"
                                  title={`${fmtSigned(item.signedValue, 2)} → ±25`}
                                >
                                  {t.capBadge}
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2.5 text-right font-mono font-semibold text-slate-700">
                              {item.weight.toFixed(1)}×
                            </td>
                            <td
                              className={`whitespace-nowrap px-3 py-2.5 text-right font-mono font-bold ${
                                positive ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {fmtSigned(item.weightedContribution, 2)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                      <tr>
                        <td className="px-3 py-2.5" colSpan={5}>
                          {t.totalScoredFooter(sectorBreakdown.scoredItems.length)}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-right font-mono">
                          Σw = {sectorBreakdown.totalWeight.toFixed(1)}
                        </td>
                        <td
                          className={`whitespace-nowrap px-3 py-2.5 text-right font-mono font-extrabold ${
                            sectorBreakdown.weightedSum >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {fmtSigned(sectorBreakdown.weightedSum, 2)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>

              {/* 3. Excluded Neutral Indicators */}
              {sectorBreakdown.neutralItems.length > 0 && (
                <section className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    {t.excludedNeutralHeading(sectorBreakdown.neutralItems.length)}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">{t.excludedNeutralSub}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {sectorBreakdown.neutralItems.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => handleRowJump(s.industry, s.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700"
                      >
                        <span>{s.title}</span>
                        <ArrowUpRight className="h-3 w-3 text-slate-400" />
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          ) : overallBreakdown ? (
            <>
              {/* Overall Equal-Average Formula Box */}
              <section className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5 sm:p-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-900">
                  <Calculator className="h-4 w-4 text-indigo-600" />
                  <span>{t.overallCompositeFormula}</span>
                </div>
                <div className="mt-2 overflow-x-auto rounded-lg border border-indigo-100 bg-white px-3 py-2 font-mono text-[11px] font-semibold text-indigo-950 sm:text-xs">
                  Overall Score = (Σ Sector Scores) ÷ N
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-700">
                  <span className="font-semibold text-slate-500">{t.liveSubstitution}</span>
                  <span className="rounded-lg bg-white px-2.5 py-1 font-mono font-bold text-slate-900 ring-1 ring-indigo-200/80">
                    {fmtSigned(overallBreakdown.scoreSum, 2)} ÷ {overallBreakdown.sectorCount} ={' '}
                    <span
                      className={
                        overallBreakdown.overallScore >= 2
                          ? 'text-emerald-700'
                          : overallBreakdown.overallScore <= -2
                            ? 'text-rose-700'
                            : 'text-amber-700'
                      }
                    >
                      {fmtSigned(overallBreakdown.overallScore, 2)}
                    </span>
                  </span>
                </div>
              </section>

              {/* All-Sector Breakdown Table (Drilldown into Sector Mode) */}
              <section>
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                    <Layers className="h-3.5 w-3.5 text-blue-600" />
                    <span>{t.allTrackedSectorsHeading(overallBreakdown.sectorCount)}</span>
                  </div>
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200/90">
                  <table className="min-w-[540px] w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5">{t.colSector}</th>
                        <th className="px-2.5 py-2.5">{t.colStatus}</th>
                        <th className="px-2.5 py-2.5 text-right">{t.colScored}</th>
                        <th className="px-2.5 py-2.5 text-right">{t.colTotalWeight}</th>
                        <th className="px-2.5 py-2.5 text-right">{t.colSectorScore}</th>
                        <th className="px-3 py-2.5 text-right">{t.colAction}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {overallBreakdown.sectorRows.map(({ scorecard: sc, scoredCount, totalWeight }) => (
                        <tr
                          key={sc.industryId}
                          onClick={() =>
                            onChangeTarget({
                              mode: 'sector',
                              industryId: sc.industryId,
                              fromOverall: true,
                            })
                          }
                          className="cursor-pointer transition-colors hover:bg-blue-50/50"
                        >
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <span
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white"
                                style={{ backgroundColor: sc.accent }}
                              >
                                <IndustryIcon name={sc.icon} className="h-3.5 w-3.5" />
                              </span>
                              <span className="font-semibold text-slate-900">{sc.name}</span>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClasses(sc.status)}`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${getStatusDotColor(sc.status)}`}
                              />
                              {getStatusLabel(sc.status, lang)}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2.5 text-right font-mono text-slate-600">
                            {scoredCount} / {sc.seriesCount}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2.5 text-right font-mono text-slate-600">
                            {totalWeight.toFixed(1)}
                          </td>
                          <td
                            className={`whitespace-nowrap px-2.5 py-2.5 text-right font-mono font-bold ${
                              sc.prospectScore >= 2
                                ? 'text-emerald-700'
                                : sc.prospectScore <= -2
                                  ? 'text-rose-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {fmtSigned(sc.prospectScore, 2)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-blue-600">
                            {t.inspectAction}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                      <tr>
                        <td className="px-3 py-2.5" colSpan={4}>
                          {t.avgAcrossSectors(
                            overallBreakdown.sectorCount,
                            fmtSigned(overallBreakdown.scoreSum, 2)
                          )}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-right font-mono font-extrabold text-slate-900">
                          {fmtSigned(overallBreakdown.overallScore, 2)}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>
            </>
          ) : null}

          {/* 4. 5-Tier Weighting Rubric & Status Thresholds */}
          <section className="rounded-xl border border-slate-200/80 bg-white p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                <Scale className="h-3.5 w-3.5 text-slate-500" />
                <span>{t.rubricHeading}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-700 ring-1 ring-emerald-200/70">
                  {t.thresholdExpanding}
                </span>
                <span className="rounded-md bg-amber-50 px-2 py-0.5 text-amber-700 ring-1 ring-amber-200/70">
                  {t.thresholdStable}
                </span>
                <span className="rounded-md bg-rose-50 px-2 py-0.5 text-rose-700 ring-1 ring-rose-200/70">
                  {t.thresholdContracting}
                </span>
              </div>
            </div>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {t.weightTiers.map((tier) => (
                <div
                  key={tier.range}
                  className="rounded-lg bg-slate-50/90 px-3 py-2 ring-1 ring-slate-200/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-800">{tier.label}</span>
                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-700 ring-1 ring-slate-200">
                      {tier.range}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{tier.desc}</p>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Sticky Modal Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 sm:px-6">
          {isSector ? (
            <button
              type="button"
              onClick={() => handleExploreSector(activeScorecard.industryId)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <span>{t.openSectorTab(activeScorecard.shortName)}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <span className="text-[11px] text-slate-500">{t.weightsFooterNote}</span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
          >
            {t.done}
          </button>
        </div>
      </div>
    </div>
  );
};
