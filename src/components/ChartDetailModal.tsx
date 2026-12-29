import React, { useEffect } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  Database,
  ExternalLink,
  Lightbulb,
  X,
} from 'lucide-react';
import type { IndicatorDetail } from '../data/indicatorDetails';
import { useI18n } from '../i18n/I18nContext';

interface ChartDetailModalProps {
  detail: IndicatorDetail | null;
  onClose: () => void;
}

export const ChartDetailModal: React.FC<ChartDetailModalProps> = ({ detail, onClose }) => {
  const { t } = useI18n();
  useEffect(() => {
    if (!detail) return;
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
  }, [detail, onClose]);

  if (!detail) return null;

  const resolvedLinks =
    detail.sourceLinks && detail.sourceLinks.length > 0
      ? detail.sourceLinks
      : detail.sourceUrl
        ? [{ label: detail.sourceLinkLabel ?? 'Open Official Source', url: detail.sourceUrl }]
        : [];
  const primaryLink = resolvedLinks[0] ?? null;

  return (
    <div
      data-stacked-modal="true"
      className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="chart-detail-title"
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:max-w-2xl sm:rounded-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile drag-handle hint */}
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />

        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
              <span>{t.indicatorGuideBadge}</span>
            </div>
            <h2
              id="chart-detail-title"
              className="mt-1.5 text-base font-extrabold leading-snug text-slate-900 sm:text-lg"
            >
              {detail.title}
            </h2>
            {detail.subtitle && (
              <p className="mt-0.5 text-xs text-slate-500">{detail.subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200"
            aria-label="Close indicator details"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 4 Structured Sections + Optional Special Data Note */}
        <div className="mt-4 space-y-4">
          {/* 1. What It Measures */}
          <section className="rounded-xl bg-slate-50/90 p-3.5 sm:p-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
              <BookOpen className="h-4 w-4 text-blue-600" />
              <span>{t.whatItMeasures}</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
              {detail.whatItMeasures}
            </p>
          </section>

          {/* 2. Calculation Method & Formula */}
          <section className="rounded-xl bg-slate-50/90 p-3.5 sm:p-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
              <Calculator className="h-4 w-4 text-indigo-600" />
              <span>{t.calculationMethod}</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
              {detail.calculationMethod}
            </p>
            {detail.formula && (
              <div className="mt-2.5 overflow-x-auto rounded-lg border border-indigo-100 bg-white px-3 py-2 font-mono text-[11px] font-semibold text-indigo-900 sm:text-xs">
                {detail.formula}
              </div>
            )}
          </section>

          {/* 3. Business Prospect Implication */}
          <section className="rounded-xl bg-emerald-50/60 p-3.5 ring-1 ring-inset ring-emerald-200/70 sm:p-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-900">
              <Lightbulb className="h-4 w-4 text-emerald-600" />
              <span>{t.businessImplication}</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-emerald-950/90 sm:text-sm">
              {detail.businessImplication}
            </p>
            {detail.keyThreshold && (
              <div className="mt-2.5 inline-flex flex-wrap items-center gap-1.5 rounded-lg bg-white/90 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200">
                <span className="text-emerald-600">{t.keyBenchmark}</span>
                <span>{detail.keyThreshold}</span>
              </div>
            )}
          </section>

          {/* Optional Special Data Note */}
          {detail.specialNote && (
            <section className="rounded-xl bg-amber-50/80 p-3.5 ring-1 ring-inset ring-amber-200/80 sm:p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-900">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                <span>{t.specialDataNote}</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-amber-950/90 sm:text-sm">
                {detail.specialNote}
              </p>
            </section>
          )}

          {/* 4. Official Source & Metadata */}
          <section className="rounded-xl border border-slate-200/80 bg-white p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                <Database className="h-4 w-4 text-slate-500" />
                <span>{t.officialSourceRef}</span>
              </div>
              {primaryLink && resolvedLinks.length === 1 && (
                <a
                  href={primaryLink.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 ring-1 ring-inset ring-blue-200/80 transition-colors hover:bg-blue-100 hover:text-blue-800"
                  title={primaryLink.label}
                >
                  <span>{t.openOfficialSource}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            <dl className="mt-2.5 grid grid-cols-1 gap-x-4 gap-y-2 text-xs sm:grid-cols-2">
              <div>
                <dt className="font-medium text-slate-400">{t.publisherLabel}</dt>
                <dd className="font-semibold text-slate-800">
                  {primaryLink ? (
                    <a
                      href={primaryLink.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-700 underline-offset-2 hover:text-blue-800 hover:underline"
                      title={primaryLink.label}
                    >
                      {detail.sourceName}
                      <ExternalLink className="ml-1 inline-block h-3 w-3 align-text-bottom" />
                    </a>
                  ) : (
                    detail.sourceName
                  )}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="font-medium text-slate-400">{t.seriesCodeLabel}</dt>
                <dd className="break-words font-mono font-semibold text-slate-800">
                  {detail.seriesCode}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-400">{t.frequencyFeedLabel}</dt>
                <dd className="font-semibold text-slate-800">
                  {detail.frequency} · {detail.origin}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-400">{t.scorecardRoleLabel}</dt>
                <dd className="font-semibold text-slate-800">{detail.scoringRole}</dd>
              </div>
            </dl>
            {resolvedLinks.length > 0 && (
              <div className="mt-3 border-t border-slate-100 pt-2.5">
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {t.directSourceLinks}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {resolvedLinks.map((lnk) => (
                    <a
                      key={`${lnk.label}-${lnk.url}`}
                      href={lnk.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 ring-1 ring-inset ring-blue-200/80 transition-colors hover:bg-blue-100 hover:text-blue-800"
                    >
                      <span>{lnk.label}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Footer Close Button (handy on mobile bottom sheet) */}
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 sm:w-auto"
          >
            {t.gotIt}
          </button>
        </div>
      </div>
    </div>
  );
};
