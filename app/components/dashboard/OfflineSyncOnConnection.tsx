'use client';

import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { getOfflineScope } from '@/lib/offline/store';
import { syncOfflineEntries } from '@/lib/offline/sync';

export default function OfflineSyncOnConnection() {
  useEffect(() => {
    let active = true;
    const supabase = createClient();
    const sync = async () => {
      if (!navigator.onLine) return;
      const { data: { session } } = await supabase.auth.getSession();
      if (!active || !session?.user) return;
      try {
        const scope = await getOfflineScope(session.user.id);
        if (active && scope?.businessId) await syncOfflineEntries(session.user.id, scope.businessId);
      } catch (error) {
        console.error('Could not sync saved entries:', error);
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
