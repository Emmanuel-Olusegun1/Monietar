
import { actionableError } from '@/lib/actionable-error';
import { createClient } from '@/lib/supabase/client';
import {
  claimNextOfflineEntry,
  getOfflineEntry,
  recoverInterruptedEntries,
  updateOfflineEntry,
  type OfflineEntry,
} from './store';

const activeSyncs = new Map<string, Promise<void>>();

function getRpcArgs(value: unknown): Record<string, unknown> {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    throw new Error(
      'The saved offline entry contains invalid RPC arguments. Please try recording it again.'
    );
  }

  return value as Record<string, unknown>;
}

async function sendEntry(
  entry: OfflineEntry
): Promise<Record<string, unknown>> {
  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw authError;
  if (!user || user.id !== entry.userId) {
    throw new Error(
      'Sign in as the person who recorded this offline entry before syncing it.'
    );
  }

  const payload = entry.payload;
  let name: string;
  let args: Record<string, unknown>;

  switch (entry.kind) {
    case 'inventory_sale':
      name = 'record_inventory_sale_multi_with_payment_once_for_actor';
      args = {
        p_recorded_by: entry.userId,
        p_entry_id: entry.id,
        p_recorded_at: entry.recordedAt,
        p_allow_stock_shortage: payload.recorded_offline === true,
        p_items: payload.items,
        p_currency: payload.currency,
        p_exchange_rate: payload.exchange_rate,
        p_sale_date: entry.businessDate,
        p_customer_name: payload.customer_name,
        p_customer_reference: payload.customer_reference,
        p_notes: payload.notes,
        p_cash_amount: payload.cash_amount,
        p_transfer_amount: payload.transfer_amount,
        p_cash_vault_id: payload.cash_vault_id,
      };
      break;

    case 'credit_sale':
      name =
        payload.total_only === true
          ? 'record_credit_sale_total'
          : 'record_credit_sale';

      args = {
        ...getRpcArgs(payload.rpc_args),
        p_idempotency_key: entry.id,
      };
      break;

    case 'credit_payment': {
      name = 'record_team_credit_sale_payment';

      const creditSaleId =
        typeof payload.credit_sale_entry_id === 'string'
          ? (
              await getOfflineEntry(payload.credit_sale_entry_id)
            )?.result?.credit_sale_id
          : payload.credit_sale_id;

      if (typeof creditSaleId !== 'string') {
        throw new Error(
          'The credit sale has not finished syncing yet. Try again when it is synced.'
        );
      }

      args = {
        ...getRpcArgs(payload.rpc_args),
        p_credit_sale_id: creditSaleId,
        p_idempotency_key: entry.id,
      };
      break;
    }

    case 'manual_transaction':
      name = 'record_manual_transaction_once';
      args = {
        p_entry_id: entry.id,
        p_business_id: entry.businessId,
        p_recorded_at: entry.recordedAt,
        p_type: payload.type,
        p_amount: payload.amount,
        p_amount_base: payload.amount_base,
        p_exchange_rate: payload.exchange_rate,
        p_currency: payload.currency,
        p_category: payload.category,
        p_description: payload.description,
        p_date: entry.businessDate,
        p_account_id: payload.account_id,
        p_notes: payload.notes,
        p_reference: payload.reference,
      };
      break;
  }

  const { data, error } = await supabase.rpc(name, args as never);

  if (error) throw error;

  if (!data?.success) {
    throw new Error(
      data?.message || 'The server did not confirm this entry.'
    );
  }

  if (
    entry.kind === 'credit_sale' ||
    entry.kind === 'credit_payment'
  ) {
    const { error: receiptError } = await supabase.rpc(
      'record_offline_sync_receipt_for_actor',
      {
        p_recorded_by: entry.userId,
        p_business_id: entry.businessId,
        p_entry_id: entry.id,
        p_kind: entry.kind,
        p_recorded_at: entry.recordedAt,
        p_result: data,
      }
    );

    if (receiptError) throw receiptError;
  }

  return data as Record<string, unknown>;
}

export async function syncOfflineEntries(
  userId: string,
  businessId: string
): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.onLine) {
    return;
  }

  // Do not sync without cross-tab coordination support.
  // This prevents unsafe concurrent queue recovery.
  if (!navigator.locks) {
    console.warn(
      'Offline sync requires browser Web Locks support.'
    );
    return;
  }

  const syncKey = JSON.stringify([userId, businessId]);

  // Prevent duplicate sync calls within this tab.
  const existingSync = activeSyncs.get(syncKey);

  if (existingSync) {
    return existingSync;
  }

  // Web Locks coordinates the same business queue across browser tabs.
  const syncPromise = navigator.locks.request(
    `monietar-offline-sync:${syncKey}`,
    async () => {
      if (!navigator.onLine) return;

      // Recover interrupted entries only after acquiring
      // the exclusive cross-tab lock.
      await recoverInterruptedEntries(userId, businessId);

      while (navigator.onLine) {
        const entry = await claimNextOfflineEntry(
          userId,
          businessId
        );

        if (!entry) break;

        try {
          const result = await sendEntry(entry);

          await updateOfflineEntry(entry.id, {
            status: 'synced',
            syncedAt: new Date().toISOString(),
            error: null,
            result,
          });
        } catch (error) {
          await updateOfflineEntry(entry.id, {
            status: 'failed',
            error: actionableError(
              error,
              'This entry is still waiting to sync.'
            ),
          });

          break;
        }
      }
    }
  );

  activeSyncs.set(syncKey, syncPromise);

  try {
    await syncPromise;
  } finally {
    if (activeSyncs.get(syncKey) === syncPromise) {
      activeSyncs.delete(syncKey);
    }
  }
}
