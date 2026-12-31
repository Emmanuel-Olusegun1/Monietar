
'use client';

import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { listOfflineScopes } from '@/lib/offline/store';
import { syncOfflineEntries } from '@/lib/offline/sync';

export default function OfflineSyncOnConnection() {
  useEffect(() => {
    let active = true;
    let syncing = false;

    const supabase = createClient();

    const sync = async () => {
      if (!navigator.onLine || !active || syncing) return;

      syncing = true;

      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError) throw sessionError;
        if (!active || !session?.user) return;

        const scopes = await listOfflineScopes(session.user.id);

        if (!active || !navigator.onLine || scopes.length === 0) return;

        // Sync each saved business independently.
        // Each business keeps its own queue and ordering.
        for (const scope of scopes) {
          if (!active || !navigator.onLine) break;
          if (!scope.businessId) continue;

          try {
            await syncOfflineEntries(
              session.user.id,
              scope.businessId
            );
          } catch (error) {
            console.error(
              `Could not sync entries for business ${scope.businessId}:`,
              error
            );
          }
        }
      } catch (error) {
        console.error('Could not sync saved entries:', error);
      } finally {
        syncing = false;
      }
    };

    void sync();

    window.addEventListener('online', sync);

    return () => {
      active = false;
      window.removeEventListener('online', sync);
    };
  }, []);

  return null;
}
