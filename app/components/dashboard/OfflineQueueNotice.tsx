
'use client';

import { useMemo } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CloudOff,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { OfflineEntry } from '@/lib/offline/store';

function label(entry: OfflineEntry) {
  if (
    entry.kind === 'inventory_sale' ||
    entry.kind === 'credit_sale'
  ) {
    return 'Sale';
  }

  if (entry.kind === 'credit_payment') {
    return 'Credit payment';
  }

  return entry.payload.type === 'expense'
    ? 'Money paid out'
    : 'Money received';
}

export default function OfflineQueueNotice({
  entries,
  isOnline,
  syncing,
  onRetry,
}: {
  entries: OfflineEntry[];
  isOnline: boolean;
  syncing: boolean;
  onRetry: () => void;
}) {
  const unsynced = useMemo(
    () => entries.filter((entry) => entry.status !== 'synced'),
    [entries]
  );

  const failedCount = useMemo(
    () => unsynced.filter((entry) => entry.status === 'failed').length,
    [unsynced]
  );

  const latestSynced = useMemo(
    () =>
      entries
        .filter((entry) => entry.status === 'synced')
        .slice(-2)
        .reverse(),
    [entries]
  );

  if (unsynced.length === 0 && latestSynced.length === 0) {
    return null;
  }

  return (
    <section
      className="mb-5 border border-amber-200 bg-amber-50 p-4"
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center gap-3">
        {isOnline ? (
          <RefreshCw size={17} className="text-amber-800" />
        ) : (
          <CloudOff size={17} className="text-amber-800" />
        )}

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-amber-950">
            {failedCount > 0
              ? `${failedCount} ${failedCount === 1 ? 'entry needs' : 'entries need'} attention`
              : unsynced.length > 0
                ? `${unsynced.length} ${unsynced.length === 1 ? 'entry is' : 'entries are'} waiting to sync`
                : 'Your recent entries are synced'}
          </p>

          <p className="mt-1 text-xs leading-5 text-amber-900/80">
            {failedCount > 0
              ? 'Some entries could not be sent. Check the message below and try again after resolving the issue.'
              : isOnline
                ? 'Monietar will send saved entries in the order you recorded them.'
                : 'Your entries are saved on this phone. They will sync when the internet returns.'}
          </p>
        </div>

        {isOnline && unsynced.length > 0 && (
          <button
            type="button"
            onClick={onRetry}
            disabled={syncing}
            className="inline-flex min-h-10 items-center gap-2 border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-950 disabled:opacity-60"
          >
            {syncing ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <RefreshCw size={14} />
            )}
            {syncing ? 'Sending...' : 'Try again'}
          </button>
        )}
      </div>

      <ul className="mt-3 space-y-2">
        {[...unsynced, ...latestSynced].slice(0, 5).map((entry) => (
          <li
            key={entry.id}
            className="flex min-w-0 items-start gap-2 border-t border-amber-200/80 pt-2 text-xs text-amber-950"
          >
            {entry.status === 'synced' ? (
              <CheckCircle2
                size={14}
                className="mt-0.5 shrink-0 text-emerald-700"
              />
            ) : entry.status === 'failed' ? (
              <AlertCircle
                size={14}
                className="mt-0.5 shrink-0 text-red-700"
              />
            ) : (
              <Loader2
                size={14}
                className="mt-0.5 shrink-0 text-amber-800"
              />
            )}

            <span className="min-w-0 flex-1">
              <span className="font-medium">{label(entry)}</span>

              <span className="ml-2">
                {entry.status === 'synced'
                  ? 'Synced'
                  : entry.status === 'failed'
                    ? 'Failed — needs attention'
                    : entry.status === 'syncing'
                      ? 'Sending'
                      : 'Waiting to sync'}
              </span>

              {entry.error && (
                <span className="mt-1 block break-words text-red-800">
                  {entry.error}
                </span>
              )}

              {Array.isArray(entry.result?.stock_shortages) &&
                entry.result.stock_shortages.length > 0 && (
                  <span className="mt-1 block break-words text-red-800">
                    Sale saved. Check stock: another device changed the
                    amount available while this phone was offline.
                  </span>
                )}

              <span className="mt-0.5 block text-[11px] text-amber-900/70">
                Recorded{' '}
                {new Date(entry.recordedAt).toLocaleString('en-NG')}
              </span>

              {entry.syncedAt && (
                <span className="mt-0.5 block text-[11px] text-emerald-800">
                  Synced{' '}
                  {new Date(entry.syncedAt).toLocaleString('en-NG')}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
