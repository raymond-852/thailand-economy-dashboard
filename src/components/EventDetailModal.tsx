import React, { useEffect } from 'react';
import { Calendar, Flag, TrendingUp, X } from 'lucide-react';
import type { PolicyEvent } from '../types';
import { formatEventDateRange } from '../utils/events';
import { useI18n } from '../i18n/I18nContext';

interface EventDetailModalProps {
  event: PolicyEvent | null;
  onClose: () => void;
}

export const EventDetailModal: React.FC<EventDetailModalProps> = ({ event, onClose }) => {
  const { lang, t } = useI18n();
  useEffect(() => {
    if (!event) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = prev;
    };
  }, [event, onClose]);

  if (!event) return null;

  return (
    <div
      data-stacked-modal="true"
      className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-detail-title"
      onClick={onClose}
    >
      <div
        className="max-h-[86vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />

        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white"
                style={{ backgroundColor: event.color }}
              >
                <Flag className="h-3 w-3" />
                {event.category}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                <Calendar className="h-3 w-3 text-slate-500" />
                {formatEventDateRange(event, lang)}
              </span>
            </div>
            <h2
              id="event-detail-title"
              className="mt-2 text-base font-extrabold leading-snug text-slate-900 sm:text-lg"
            >
              {event.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
            aria-label="Close policy event details"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3.5">
          <section className="rounded-xl bg-slate-50 p-3.5 sm:p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {t.eventOverview}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
              {event.summary}
            </p>
          </section>

          <section className="rounded-xl bg-blue-50/70 p-3.5 ring-1 ring-inset ring-blue-200/70 sm:p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-900">
              <TrendingUp className="h-3.5 w-3.5 text-blue-600" />
              <span>{t.eventBusinessImpact}</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-blue-950/90 sm:text-sm">
              {event.businessImpact}
            </p>
          </section>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 sm:w-auto"
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
};
