import React from 'react';
import { CheckCircle2, Clock, ExternalLink, Terminal, X } from 'lucide-react';
import type { DashboardPayload } from '../types';
import { formatUtcTimestamp } from '../utils/format';

interface DataPipelineModalProps {
  open: boolean;
  onClose: () => void;
  data: DashboardPayload;
}

export const DataPipelineModal: React.FC<DataPipelineModalProps> = ({
  open,
  onClose,
  data,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pipeline-modal-title"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:max-w-2xl sm:rounded-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 id="pipeline-modal-title" className="text-lg font-bold text-slate-900">
              Data Pipeline &amp; Hybrid Local ETL Status
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Last refreshed: {formatUtcTimestamp(data.meta.generatedAt)} ({data.meta.runMode} mode)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Summary pills */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-[11px] font-medium text-slate-500">Active Live Series</div>
            <div className="mt-0.5 text-xl font-extrabold text-slate-900">
              {data.meta.totalSeries}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-[11px] font-medium text-slate-500">BOT Open API</div>
            <div className="mt-0.5 text-sm font-bold text-slate-900">
              {data.meta.botApiEnabled ? (
                <span className="text-emerald-600">Connected</span>
              ) : (
                <span className="text-amber-600">Ready for API Key</span>
              )}
            </div>
          </div>
          <div className="col-span-2 rounded-xl bg-slate-50 p-3 sm:col-span-1">
            <div className="text-[11px] font-medium text-slate-500">GitHub Auto-Refresh</div>
            <div className="mt-0.5 text-sm font-bold text-emerald-600">Weekly + Issue Alerts</div>
          </div>
        </div>

        {/* Local MacBook ETL Connectors */}
        <div className="mt-5">
          <h3 className="text-sm font-bold text-slate-900">
            Bot-Protected Thai Ministry &amp; BOT Connectors
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Sites like BOT WebStat, MOTS, NSO, and OIE often block automated GitHub Actions bots.
            Add a free <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">BOT_API_KEY</code> or
            drop downloaded CSV files into <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">data/local_drop/</code> on your MacBook.
          </p>

          <div className="mt-3 space-y-2">
            {data.localConnectors.map((conn) => (
              <div
                key={conn.id}
                className="flex flex-col gap-2 rounded-xl border border-slate-200/80 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {conn.active ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                    ) : (
                      <Clock className="h-4 w-4 shrink-0 text-amber-500" />
                    )}
                    <span className="truncate text-xs font-bold text-slate-900">{conn.title}</span>
                  </div>
                  <div className="mt-0.5 pl-6 font-mono text-[11px] text-slate-500">
                    {conn.filename}
                  </div>
                </div>

                <a
                  href={conn.portalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 self-start rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 sm:self-center"
                >
                  Official Portal
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            ))}
          </div>
        </div>

        {/* One-command MacBook instructions */}
        <div className="mt-5 rounded-xl bg-slate-900 p-4 text-slate-100">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
            <Terminal className="h-4 w-4 text-emerald-400" />
            Run Local MacBook ETL &amp; Push to Refresh Live Dashboard
          </div>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-xs text-emerald-300">
            ./scripts/run_local_etl.sh --push
          </pre>
        </div>
      </div>
    </div>
  );
};
