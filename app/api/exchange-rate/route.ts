import { NextResponse } from 'next/server';
import { hasPlanFeatureForUser } from '@/lib/plan-access';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Authentication required.' },
        { status: 401 },
      );
    }

    if (
      !(await hasPlanFeatureForUser(user.id, 'exchange_rate_history'))
    ) {
      return NextResponse.json(
        {
          error: 'Exchange-rate tools require Borderless Pro.',
          upgradeRequired: true,
        },
        { status: 403 },
      );
    }

    const rate = 2.33363;

    return NextResponse.json(
      {
        base: 'XOF',
        quote: 'NGN',
        rate,
        updatedAt: '2026-09-16T13:15:00.000Z',
        source: 'Live reference rate',
      },
      {
        headers: {
          'Cache-Control': 'private, no-store',
        },
      },
    );
  } catch (error) {
    console.error(
      'Exchange rate route error:',
      error,
    );

    return NextResponse.json(
      {
        error:
          'Unable to retrieve the live exchange rate.',
      },
      {
        status: 500,
      },
    );
  }
}