
import { NextResponse } from 'next/server';

import { supabaseAdmin } from '@/lib/supabase/admin';
import {
  getAssistantAccess,
  hasAssistantPermission,
} from '@/lib/assistant/access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const jsonError = (message: string, status: number) =>
  NextResponse.json(
    {
      success: false,
      message,
    },
    { status },
  );

export async function GET() {
  try {
    const accessResult = await getAssistantAccess();

    if (!accessResult.success) {
      return jsonError(
        accessResult.message,
        accessResult.status,
      );
    }

    const { context } = accessResult;

    if (
      !hasAssistantPermission(
        context.permissions,
        'inventory',
        'can_view',
      )
    ) {
      return jsonError(
        'You do not have permission to view inventory.',
        403,
      );
    }

    // Resolve the business owner. Products belong to the owner,
    // while the assistant accesses them through the shared business.
    const { data: business, error: businessError } = await supabaseAdmin
      .from('businesses')
      .select('id, owner_id')
      .eq('id', context.businessId)
      .maybeSingle();

    if (businessError) {
      console.error('Assistant inventory business lookup error:', businessError);
      return jsonError('Unable to load business information.', 500);
    }

    if (!business) {
      return jsonError('Business not found.', 404);
    }

    const { data: products, error: productsError } = await supabaseAdmin
      .from('products')
      .select(`
        id,
        name,
        is_active,
        is_service,
        available_stock,
        current_stock,
        currency,
        cost_price,
        updated_at
      `)
      .eq('user_id', business.owner_id)
      .order('updated_at', { ascending: false });

    if (productsError) {
      console.error('Assistant inventory products lookup error:', productsError);
      return jsonError('Unable to load inventory.', 500);
    }

    return NextResponse.json({
      success: true,
      data: {
        products: (products ?? []).map((product) => ({
          id: product.id,
          name: product.name,
          is_active: product.is_active === true,
          is_service: product.is_service === true,
          available_stock: Number(product.available_stock ?? 0),
          current_stock: Number(product.current_stock ?? 0),
          currency: product.currency || 'NGN',
          cost_price: Number(product.cost_price ?? 0),
          updated_at: product.updated_at ?? null,
        })),
      },
    });
  } catch (error) {
    console.error('Unexpected assistant inventory error:', error);

    return jsonError(
      'An unexpected error occurred while loading inventory.',
      500,
    );
  }
}
