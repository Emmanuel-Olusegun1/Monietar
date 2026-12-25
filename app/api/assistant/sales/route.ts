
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
        'sales',
        'can_view',
      )
    ) {
      return jsonError(
        'You do not have permission to view sales.',
        403,
      );
    }

    // Resolve the business owner. Products are stored against
    // the owner's user_id, while sales are shared by business_id.
    const { data: business, error: businessError } =
      await supabaseAdmin
        .from('businesses')
        .select('id, owner_id, name, currency, is_active')
        .eq('id', context.businessId)
        .maybeSingle();

    if (businessError) {
      console.error(
        'Assistant sales business lookup error:',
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

    // Include current business sales and legacy owner sales
    // that were created before business_id was populated.
    const { data: sales, error: salesError } =
      await supabaseAdmin
        .from('sales')
        .select(`
          id,
          product_id,
          transaction_id,
          quantity,
          unit_price,
          total_amount,
          currency,
          status,
          sale_date,
          customer_name,
          customer_reference,
          notes,
          created_at,
          updated_at,
          user_id,
          business_id,
          unit_cost,
          unit_cost_currency
        `)
        .or(
          `business_id.eq.${context.businessId},and(business_id.is.null,user_id.eq.${ownerId})`,
        )
        .order('sale_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1000);

    if (salesError) {
      console.error(
        'Assistant sales query error:',
        salesError,
      );

      return jsonError(
        'Unable to retrieve sales records.',
        500,
      );
    }

    const saleRows = sales ?? [];

    // Fetch products using the business owner's account because
    // products are owner-owned rather than assistant-owned.
    const { data: products, error: productsError } =
      await supabaseAdmin
        .from('products')
        .select(`
          id,
          name,
          sku,
          unit,
          selling_price,
          currency,
          current_stock,
          reserved_stock,
          available_stock,
          is_service
        `)
        .eq('user_id', ownerId);

    if (productsError) {
      console.error(
        'Assistant sales products query error:',
        productsError,
      );

      return jsonError(
        'Unable to retrieve product information.',
        500,
      );
    }

    const productMap = new Map(
      (products ?? []).map((product) => [
        product.id,
        product,
      ]),
    );

    const enrichedSales = saleRows.map((sale) => {
      const product = sale.product_id
        ? productMap.get(sale.product_id) ?? null
        : null;

      return {
        ...sale,

        // Supports pages that display the product name directly.
        product_name: product?.name ?? 'Deleted product',

        // Also provide the related product object for pages
        // that access sale.product.name.
        product,

        // Keep optional text fields predictable.
        notes: sale.notes ?? null,
        customer_name: sale.customer_name ?? null,
        customer_reference: sale.customer_reference ?? null,

        created_at: sale.created_at
          ? String(sale.created_at)
          : null,

        updated_at: sale.updated_at
          ? String(sale.updated_at)
          : null,
      };
    });

    return NextResponse.json({
      success: true,
      data: {
        sales: enrichedSales,
        business: {
          id: business.id,
          name: business.name,
          currency: business.currency ?? 'NGN',
        },
      },
    });
  } catch (error) {
    console.error(
      'Unexpected assistant sales API error:',
      error,
    );

    return jsonError(
      'An unexpected error occurred while loading sales.',
      500,
    );
  }
}
