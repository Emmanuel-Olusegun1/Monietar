import { NextRequest, NextResponse } from 'next/server';

import { hasPlanFeatureForUser } from '@/lib/plan-access';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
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

    const parameters = request.nextUrl.searchParams;
    const businessId = parameters.get('businessId');
    const periodDays = Number(parameters.get('periodDays'));

    if (!businessId || !Number.isInteger(periodDays)) {
      return NextResponse.json(
        { error: 'A business and 7- or 30-day period are required.' },
        { status: 400 },
      );
    }

    const [canViewRestock, canViewMovements] = await Promise.all([
      hasPlanFeatureForUser(user.id, 'inventory_restock_suggestions'),
      hasPlanFeatureForUser(user.id, 'inventory_movement_analytics'),
    ]);

    if (!canViewRestock || !canViewMovements) {
      return NextResponse.json(
        {
          error:
            'Restock suggestions and stock movement insights require a paid plan.',
          upgradeRequired: true,
        },
        { status: 403 },
      );
    }

    const { data, error } = await supabase.rpc(
      'get_paid_inventory_insights',
      {
        p_business_id: businessId,
        p_period_days: periodDays,
      },
    );

    if (error) {
      if (error.code === '42501') {
        return NextResponse.json(
          { error: error.message, upgradeRequired: true },
          { status: 403 },
        );
      }

      console.error('Inventory insights query failed:', error);
      return NextResponse.json(
        { error: 'Unable to load inventory insights.' },
        { status: 500 },
      );
    }

    return NextResponse.json({ products: data ?? [], periodDays });
  } catch (error) {
    console.error('Inventory insights endpoint failed:', error);
    return NextResponse.json(
      { error: 'Unable to load inventory insights.' },
      { status: 500 },
    );
  }
}
