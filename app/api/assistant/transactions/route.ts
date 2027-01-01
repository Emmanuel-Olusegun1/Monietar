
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

    const { data: transactions, error: transactionsError } =
      await supabaseAdmin
        .from('transactions')
        .select(
          'id, user_id, type, amount, currency, category, description, date, created_at, status, reference, notes, source',
        )
        .eq('business_id', context.businessId)
        .eq('user_id', context.userId)
        .eq('is_deleted', false)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1000);

    if (transactionsError) {
      console.error(
        'Assistant transactions query error:',
        transactionsError,
      );

      return jsonError(
        'Unable to retrieve your business entries.',
        500,
      );
    }

    const orderedTransactions = (transactions ?? []).sort((a, b) => {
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
        transactions: orderedTransactions,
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
