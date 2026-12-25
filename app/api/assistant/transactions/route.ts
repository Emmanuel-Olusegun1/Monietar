
import { NextResponse } from 'next/server';

import {
  getAssistantAccess,
  hasAssistantPermission,
} from '@/lib/assistant/access';

import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const jsonError = (message: string, status: number) =>
  NextResponse.json(
    { success: false, message },
    { status },
  );

export async function GET() {
  try {
    const access = await getAssistantAccess();

    if (!access.success) {
      return jsonError(access.message, access.status);
    }

    const { context } = access;

    if (
      !hasAssistantPermission(
        context.permissions,
        'transactions',
        'can_view',
      )
    ) {
      return jsonError(
        'You do not have permission to view transactions.',
        403,
      );
    }

    // Resolve the business and its owner.
    const { data: business, error: businessError } =
      await supabaseAdmin
        .from('businesses')
        .select('id, owner_id, name, currency, is_active')
        .eq('id', context.businessId)
        .maybeSingle();

    if (businessError) {
      console.error(
        'Assistant transactions business lookup error:',
        businessError,
      );

      return jsonError(
        'Unable to load business information.',
        500,
      );
    }

    if (!business || business.is_active !== true) {
      return jsonError(
        'The business is unavailable.',
        404,
      );
    }

    const ownerId = business.owner_id;

    // Get Cash Vaults specifically assigned to this assistant.
    const { data: vaultAccess, error: vaultAccessError } =
      await supabaseAdmin
        .from('cash_vault_access')
        .select('cash_vault_id')
        .eq('business_id', context.businessId)
        .eq('member_user_id', context.userId);

    if (vaultAccessError) {
      console.error(
        'Assistant transaction vault access error:',
        vaultAccessError,
      );

      return jsonError(
        'Unable to verify Cash Vault access.',
        500,
      );
    }

    const assignedVaultIds = [
      ...new Set(
        (vaultAccess ?? [])
          .map((item) => item.cash_vault_id)
          .filter(Boolean),
      ),
    ];

    // Business-linked transactions.
    const { data: businessTransactions, error: businessTransactionsError } =
      await supabaseAdmin
        .from('transactions')
        .select('*')
        .eq('business_id', context.businessId)
        .eq('is_deleted', false)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1000);

    if (businessTransactionsError) {
      console.error(
        'Assistant business transactions query error:',
        businessTransactionsError,
      );

      return jsonError(
        'Unable to retrieve business transactions.',
        500,
      );
    }

    // Legacy owner transactions may not have business_id populated.
    const { data: legacyTransactions, error: legacyError } =
      await supabaseAdmin
        .from('transactions')
        .select('*')
        .eq('user_id', ownerId)
        .is('business_id', null)
        .eq('is_deleted', false)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1000);

    if (legacyError) {
      console.error(
        'Assistant legacy transactions query error:',
        legacyError,
      );

      return jsonError(
        'Unable to retrieve legacy transactions.',
        500,
      );
    }

    // Cash Vault movements can have business_id = null and
    // user_id = the assistant who performed the movement.
    let vaultTransactions: typeof businessTransactions = [];

    if (
      hasAssistantPermission(
        context.permissions,
        'cash_vault',
        'can_view',
      ) &&
      assignedVaultIds.length > 0
    ) {
      const { data, error } = await supabaseAdmin
        .from('transactions')
        .select('*')
        .in('cash_vault_id', assignedVaultIds)
        .eq('is_deleted', false)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1000);

      if (error) {
        console.error(
          'Assistant Cash Vault transactions query error:',
          error,
        );

        return jsonError(
          'Unable to retrieve Cash Vault transactions.',
          500,
        );
      }

      vaultTransactions = data ?? [];
    }

    // Merge and deduplicate records because a transaction may
    // appear in more than one of the queries above.
    const transactionMap = new Map<
      string,
      NonNullable<typeof businessTransactions>[number]
    >();

    for (const transaction of [
      ...(businessTransactions ?? []),
      ...(legacyTransactions ?? []),
      ...(vaultTransactions ?? []),
    ]) {
      transactionMap.set(transaction.id, transaction);
    }

    const transactions = Array.from(
      transactionMap.values(),
    ).sort((a, b) => {
      const dateA = new Date(
        a.date ?? a.created_at,
      ).getTime();

      const dateB = new Date(
        b.date ?? b.created_at,
      ).getTime();

      return dateB - dateA;
    });

    return NextResponse.json({
      success: true,
      data: {
        transactions,
        business: {
          id: business.id,
          name: business.name,
          currency: business.currency ?? 'NGN',
        },
      },
    });
  } catch (error) {
    console.error(
      'Unexpected assistant transactions API error:',
      error,
    );

    return jsonError(
      'An unexpected error occurred while loading transactions.',
      500,
    );
  }
}
