'use client';

import { useCallback, useEffect, useState } from 'react';
import { listOfflineEntries, onOfflineQueueChange, type OfflineEntry } from './store';
import { syncOfflineEntries } from './sync';

export function useOfflineQueue(userId: string | null, businessId: string | null) {
  const [entries, setEntries] = useState<OfflineEntry[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);

  const refresh = useCallback(async () => {
    if (!userId || !businessId) { setEntries([]); return; }
    try { setEntries(await listOfflineEntries(userId, businessId)); }
    catch (error) { console.error('Could not read the offline queue:', error); }
  }, [businessId, userId]);

  const syncNow = useCallback(async () => {
    if (!userId || !businessId || typeof navigator === 'undefined' || !navigator.onLine) return;
    setSyncing(true);
    try { await syncOfflineEntries(userId, businessId); }
    finally { setSyncing(false); await refresh(); }
  }, [businessId, refresh, userId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const updateOnline = () => setIsOnline(navigator.onLine);
    const unsubscribe = onOfflineQueueChange(() => { void refresh(); });
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    updateOnline();
    void refresh();
    return () => {
      unsubscribe();
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, [refresh]);

  useEffect(() => {
    if (isOnline && entries.some((entry) => entry.status !== 'synced')) void syncNow();
  }, [entries.length, isOnline, syncNow]);

  return { entries, refresh, syncNow, syncing, isOnline };
}
