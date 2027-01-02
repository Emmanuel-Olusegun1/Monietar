
import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';

import {
  getAssistantAccess,
  hasAssistantPermission,
} from '@/lib/assistant/access';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const jsonError = (message: string, status: number) =>
  NextResponse.json(
    { success: false, message },
    { status },
  );

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

    // Sales are scoped to this business and the signed-in assistant.
    const { data: sales, error: salesError } =
      await supabaseAdmin
        .from('sales')
        .select(`
          id,
          product_id,
          transaction_id,
          credit_sale_id,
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
          business_id
        `)
        .eq('business_id', context.businessId)
        .eq('user_id', context.userId)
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
        .eq('business_id', context.businessId)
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
        product: product ? { id: product.id, name: product.name } : null,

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

    const { data: catalogProducts, error: productCatalogError } =
      await supabaseAdmin
        .from('products')
        .select(
          'id, name, sku, selling_price, currency, available_stock, is_service',
        )
        .eq('business_id', context.businessId)
        .eq('user_id', ownerId)
        .eq('is_active', true)
        .order('name', { ascending: true });

    if (productCatalogError) {
      console.error(
        'Assistant sales product catalog error:',
        productCatalogError,
      );

      return jsonError(
        'Unable to retrieve products for recording sales.',
        500,
      );
    }

    const { data: vaultAssignments, error: vaultAssignmentError } =
      await supabaseAdmin
        .from('cash_vault_access')
        .select('cash_vault_id')
        .eq('business_id', context.businessId)
        .eq('member_user_id', context.userId);

    if (vaultAssignmentError) {
      console.error(
        'Assistant sales Cash Vault access error:',
        vaultAssignmentError,
      );

      return jsonError(
        'Unable to verify Cash Vault access.',
        500,
      );
    }

    const vaultIds = (vaultAssignments ?? []).map(
      (assignment) => assignment.cash_vault_id,
    );
    const { data: vaults, error: vaultError } =
      vaultIds.length > 0
        ? await supabaseAdmin
            .from('cash_vaults')
            .select('id, name, currency, accepts_new_entries')
            .eq('user_id', ownerId)
            .in('id', vaultIds)
        : { data: [], error: null };

    if (vaultError) {
      console.error(
        'Assistant sales Cash Vault lookup error:',
        vaultError,
      );

      return jsonError(
        'Unable to load assigned Cash Vaults.',
        500,
      );
    }

    const { data: creditSales, error: creditSalesError } =
      await supabaseAdmin
        .from('credit_sales')
        .select(
          'id, user_id, customer_name, customer_phone, currency, total_amount, sale_date, due_date, created_at',
        )
        .eq('business_id', context.businessId)
        .eq('user_id', context.userId)
        .order('created_at', { ascending: false })
        .limit(500);

    if (creditSalesError) {
      console.error(
        'Assistant credit customer lookup error:',
        creditSalesError,
      );

      return jsonError(
        'Unable to load customers who owe your business.',
        500,
      );
    }

    const creditSaleIds = (creditSales ?? []).map((sale) => sale.id);
    let customersOwing: Record<string, unknown>[] = [];

    if (creditSaleIds.length > 0) {
      const { data: payments, error: paymentsError } =
        await supabaseAdmin
          .from('credit_sale_payments')
          .select('id, credit_sale_id, amount')
          .eq('business_id', context.businessId)
          .in('credit_sale_id', creditSaleIds);

      if (paymentsError) {
        console.error(
          'Assistant credit payment lookup error:',
          paymentsError,
        );

        return jsonError(
          'Unable to calculate outstanding customer balances.',
          500,
        );
      }

      const paymentIds = (payments ?? []).map((payment) => payment.id);
      const { data: reversals, error: reversalError } =
        paymentIds.length > 0
          ? await supabaseAdmin
              .from('credit_sale_payment_reversals')
              .select('payment_id, amount')
              .eq('business_id', context.businessId)
              .in('payment_id', paymentIds)
          : { data: [], error: null };

      if (reversalError) {
        console.error(
          'Assistant credit reversal lookup error:',
          reversalError,
        );

        return jsonError(
          'Unable to calculate outstanding customer balances.',
          500,
        );
      }

      const reversedByPayment = new Map<string, number>();
      for (const reversal of reversals ?? []) {
        const paymentId = String(reversal.payment_id);
        reversedByPayment.set(
          paymentId,
          (reversedByPayment.get(paymentId) ?? 0) +
            Number(reversal.amount ?? 0),
        );
      }

      const paidBySale = new Map<string, number>();
      for (const payment of payments ?? []) {
        const saleId = String(payment.credit_sale_id);
        const validAmount =
          Number(payment.amount ?? 0) -
          (reversedByPayment.get(String(payment.id)) ?? 0);
        paidBySale.set(
          saleId,
          (paidBySale.get(saleId) ?? 0) + validAmount,
        );
      }

      customersOwing = (creditSales ?? [])
        .map((sale) => ({
          id: sale.id,
          customer_name: sale.customer_name,
          customer_phone: sale.customer_phone,
          currency: sale.currency,
          total_amount: Number(sale.total_amount),
          paid_amount: paidBySale.get(String(sale.id)) ?? 0,
          balance_due:
            Number(sale.total_amount) -
            (paidBySale.get(String(sale.id)) ?? 0),
          sale_date: sale.sale_date,
          due_date: sale.due_date,
        }))
        .filter((sale) => Number(sale.balance_due) > 0);
    }

    return NextResponse.json({
      success: true,
      data: {
        sales: enrichedSales,
        products: catalogProducts ?? [],
        vaults: vaults ?? [],
        customersOwing,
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

export async function POST(request: Request) {
  try {
    const access = await getAssistantAccess();

    if (!access.success) {
      return jsonError(access.message, access.status);
    }

    if (
      !hasAssistantPermission(
        access.context.permissions,
        'sales',
        'can_create',
      )
    ) {
      return jsonError(
        'You do not have permission to record sales or payments.',
        403,
      );
    }

    let body: Record<string, unknown>;

    try {
      body = await request.json();
    } catch {
      return jsonError('Invalid request body.', 400);
    }

    const supabase = await createClient();

    if (body.action === 'record_payment') {
      const creditSaleId = body.credit_sale_id;
      const cashAmount = Number(body.cash_amount ?? 0);
      const transferAmount = Number(body.transfer_amount ?? 0);
      const cashVaultId = body.cash_vault_id ?? null;

      if (
        typeof creditSaleId !== 'string' ||
        !UUID_REGEX.test(creditSaleId) ||
        !Number.isFinite(cashAmount) ||
        !Number.isFinite(transferAmount) ||
        cashAmount < 0 ||
        transferAmount < 0 ||
        cashAmount + transferAmount <= 0 ||
        (cashVaultId !== null &&
          (typeof cashVaultId !== 'string' ||
            !UUID_REGEX.test(cashVaultId)))
      ) {
        return jsonError('Enter valid payment details.', 400);
      }

      const { data, error } = await supabase.rpc(
        'record_team_credit_sale_payment',
        {
          p_credit_sale_id: creditSaleId,
          p_cash_amount: cashAmount,
          p_transfer_amount: transferAmount,
          p_cash_vault_id: cashVaultId,
          p_account_id: null,
          p_payment_date:
            typeof body.payment_date === 'string'
              ? body.payment_date
              : new Date().toISOString().slice(0, 10),
          p_notes: null,
          p_idempotency_key:
            typeof body.idempotency_key === 'string' &&
            UUID_REGEX.test(body.idempotency_key)
              ? body.idempotency_key
              : randomUUID(),
        },
      );

      if (error) throw error;

      return NextResponse.json({ success: true, data });
    }

    if (body.action === 'record_credit_sale') {
      const totalAmount = Number(body.total_amount);
      const initialCashAmount = Number(body.cash_amount ?? 0);
      const initialTransferAmount = Number(body.transfer_amount ?? 0);
      const customerName =
        typeof body.customer_name === 'string'
          ? body.customer_name.trim()
          : '';

      if (
        !Number.isFinite(totalAmount) ||
        totalAmount <= 0 ||
        !Number.isFinite(initialCashAmount) ||
        !Number.isFinite(initialTransferAmount) ||
        initialCashAmount < 0 ||
        initialTransferAmount < 0 ||
        initialCashAmount + initialTransferAmount > totalAmount ||
        !customerName ||
        customerName.length > 150
      ) {
        return jsonError('Enter valid credit sale details.', 400);
      }

      const cashVaultId = body.cash_vault_id ?? null;
      if (
        cashVaultId !== null &&
        (typeof cashVaultId !== 'string' ||
          !UUID_REGEX.test(cashVaultId))
      ) {
        return jsonError('Choose a valid Cash Vault.', 400);
      }

      const { data, error } = await supabase.rpc(
        'record_credit_sale_total',
        {
          p_business_id: access.context.businessId,
          p_total_amount: totalAmount,
          p_currency: 'NGN',
          p_customer_name: customerName,
          p_idempotency_key:
            typeof body.idempotency_key === 'string' &&
            UUID_REGEX.test(body.idempotency_key)
              ? body.idempotency_key
              : randomUUID(),
          p_customer_phone:
            typeof body.customer_phone === 'string'
              ? body.customer_phone.trim().slice(0, 40) || null
              : null,
          p_sale_date:
            typeof body.sale_date === 'string'
              ? body.sale_date
              : new Date().toISOString().slice(0, 10),
          p_due_date:
            typeof body.due_date === 'string' ? body.due_date : null,
          p_initial_cash_amount: initialCashAmount,
          p_initial_transfer_amount: initialTransferAmount,
          p_cash_vault_id: cashVaultId,
          p_notes: null,
        },
      );

      if (error) throw error;

      return NextResponse.json({ success: true, data });
    }

    const items = body.items;
    const currency = body.currency;
    const exchangeRate = Number(body.exchange_rate ?? 1);
    const cashAmount = Number(body.cash_amount ?? 0);
    const transferAmount = Number(body.transfer_amount ?? 0);
    const customerName =
      typeof body.customer_name === 'string'
        ? body.customer_name.trim()
        : null;
    const cashVaultId = body.cash_vault_id ?? null;

    if (
      !Array.isArray(items) ||
      items.length === 0 ||
      items.length > 100 ||
      (currency !== 'NGN' && currency !== 'XOF') ||
      !Number.isFinite(exchangeRate) ||
      exchangeRate <= 0 ||
      !Number.isFinite(cashAmount) ||
      !Number.isFinite(transferAmount) ||
      cashAmount < 0 ||
      transferAmount < 0 ||
      (cashVaultId !== null &&
        (typeof cashVaultId !== 'string' ||
          !UUID_REGEX.test(cashVaultId)))
    ) {
      return jsonError('Enter valid sale details.', 400);
    }

    for (const item of items) {
      if (
        !item ||
        typeof item !== 'object' ||
        typeof (item as Record<string, unknown>).product_id !== 'string' ||
        !UUID_REGEX.test(
          (item as Record<string, string>).product_id,
        ) ||
        !Number.isFinite(
          Number((item as Record<string, unknown>).quantity),
        ) ||
        Number((item as Record<string, unknown>).quantity) <= 0
      ) {
        return jsonError('Choose valid products and quantities.', 400);
      }
    }

    const { data, error } = await supabase.rpc(
      'record_inventory_sale_multi_with_payment_once_for_actor',
      {
        p_recorded_by: access.context.userId,
        p_entry_id:
          typeof body.entry_id === 'string' &&
          UUID_REGEX.test(body.entry_id)
            ? body.entry_id
            : randomUUID(),
        p_recorded_at: new Date().toISOString(),
        p_allow_stock_shortage: false,
        p_items: items,
        p_currency: currency,
        p_exchange_rate: exchangeRate,
        p_sale_date:
          typeof body.sale_date === 'string'
            ? body.sale_date
            : new Date().toISOString().slice(0, 10),
        p_customer_name: customerName,
        p_customer_reference:
          typeof body.customer_reference === 'string'
            ? body.customer_reference.trim().slice(0, 100) || null
            : null,
        p_notes: null,
        p_cash_amount: cashAmount,
        p_transfer_amount: transferAmount,
        p_cash_vault_id: cashVaultId,
      },
    );

    if (error) throw error;

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('Assistant sales write failed:', error);
    return jsonError(
      error instanceof Error
        ? error.message
        : 'Unable to save this sale or payment.',
      400,
    );
  }
}
