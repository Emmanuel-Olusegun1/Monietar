
import { NextResponse } from 'next/server';

import { supabaseAdmin } from '@/lib/supabase/admin';
import {
  getAssistantAccess,
  hasAssistantPermission,
} from '@/lib/assistant/access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type PageResult<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

type SaleRow = {
  id: string;
  product_id: string | null;
  transaction_id: string | null;
  quantity: number;
  unit_cost: number | null;
  unit_cost_currency: string | null;
  total_amount: number;
  currency: string;
  status: string;
  sale_date: string;
  created_at: string;
};

type TransactionRow = {
  id: string;
  user_id: string;
  business_id: string | null;
  cash_vault_id: string | null;
  type: string;
  amount: number;
  category: string | null;
  date: string;
  created_at: string;
  status: string;
  currency: string;
  exchange_rate: number | null;
  amount_base: number | null;
  is_deleted: boolean;
  source: string | null;
  description?: string | null;
  reference?: string | null;
  notes?: string | null;
};

type ProductRow = {
  id: string;
  name: string;
  current_stock: number | null;
  available_stock: number | null;
  is_active: boolean;
};

type CashVaultRow = {
  id: string;
  name: string;
  currency: string;
  balance: number;
};

async function fetchAllPages<T>(
  queryFactory: (
    from: number,
    to: number,
  ) => PromiseLike<PageResult<T>>,
): Promise<T[]> {
  const rows: T[] = [];
  const pageSize = 1000;
  let from = 0;

  while (true) {
    const { data, error } = await queryFactory(
      from,
      from + pageSize - 1,
    );

    if (error) {
      throw new Error(error.message);
    }

    const page = data ?? [];
    rows.push(...page);

    if (page.length < pageSize) {
      break;
    }

    from += pageSize;
  }

  return rows;
}

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { success: false, message },
    { status },
  );
}

export async function GET() {
  try {
    // 1. Authenticate assistant and verify membership.
    const accessResult = await getAssistantAccess();

    if (!accessResult.success) {
      return jsonError(
        accessResult.message,
        accessResult.status,
      );
    }

    const access = accessResult.context;

    const canViewOverview = hasAssistantPermission(
      access.permissions,
      'overview',
      'can_view',
    );

    if (!canViewOverview) {
      return jsonError(
        'You do not have permission to view the overview.',
        403,
      );
    }

    const canViewTransactions = hasAssistantPermission(
      access.permissions,
      'transactions',
      'can_view',
    );

    const canViewInventory = hasAssistantPermission(
      access.permissions,
      'inventory',
      'can_view',
    );

    const canViewCashVault = hasAssistantPermission(
      access.permissions,
      'cash_vault',
      'can_view',
    );

    // 2. Resolve the business and its owner.
    const { data: business, error: businessError } =
      await supabaseAdmin
        .from('businesses')
        .select('id, owner_id, name, currency, is_active')
        .eq('id', access.businessId)
        .maybeSingle();

    if (businessError) {
      console.error('Assistant overview business error:', businessError);
      return jsonError('Unable to load business information.', 500);
    }

    if (!business || business.is_active !== true) {
      return jsonError('This business is currently unavailable.', 404);
    }

    const ownerId = business.owner_id;

    // 3. Fetch completed business sales.
    const sales = await fetchAllPages<SaleRow>((from, to) =>
      supabaseAdmin
        .from('sales')
        .select(
          'id, product_id, transaction_id, quantity, unit_cost, unit_cost_currency, total_amount, currency, status, sale_date, created_at',
        )
        .eq('business_id', access.businessId)
        .eq('status', 'completed')
        .order('sale_date', { ascending: false })
        .order('created_at', { ascending: false })
        .range(from, to)
        .returns<SaleRow[]>(),
    );

    // 4. Fetch assigned Cash Vaults.
    let assignedVaultIds: string[] = [];
    let cashVaults: CashVaultRow[] = [];

    if (canViewCashVault) {
      const { data: assignments, error: assignmentError } =
        await supabaseAdmin
          .from('cash_vault_access')
          .select('cash_vault_id')
          .eq('business_id', access.businessId)
          .eq('member_user_id', access.userId);

      if (assignmentError) {
        console.error(
          'Assistant Cash Vault assignments error:',
          assignmentError,
        );

        return jsonError('Unable to load assigned Cash Vaults.', 500);
      }

      assignedVaultIds = [
        ...new Set(
          (assignments ?? [])
            .map((assignment) => assignment.cash_vault_id)
            .filter((id): id is string => Boolean(id)),
        ),
      ];

      if (assignedVaultIds.length > 0) {
        cashVaults = await fetchAllPages<CashVaultRow>((from, to) =>
          supabaseAdmin
            .from('cash_vaults')
            .select('id, name, currency, balance')
            .eq('user_id', ownerId)
            .in('id', assignedVaultIds)
            .order('created_at', { ascending: true })
            .range(from, to)
            .returns<CashVaultRow[]>(),
        );
      }
    }

    // 5. Fetch products owned by the business owner.
    let products: ProductRow[] = [];

    if (canViewInventory) {
      products = await fetchAllPages<ProductRow>((from, to) =>
        supabaseAdmin
          .from('products')
          .select(
            'id, name, current_stock, available_stock, is_active',
          )
          .eq('user_id', ownerId)
          .eq('is_active', true)
          .order('updated_at', { ascending: false })
          .range(from, to)
          .returns<ProductRow[]>(),
      );
    }

    // 6. Transaction columns depend on transaction-view permission.
    const transactionColumns = canViewTransactions
      ? 'id, user_id, business_id, cash_vault_id, type, amount, category, date, created_at, status, currency, exchange_rate, amount_base, is_deleted, source, description, reference, notes'
      : 'id, user_id, business_id, cash_vault_id, type, amount, category, date, created_at, status, currency, exchange_rate, amount_base, is_deleted, source';

    // IMPORTANT: .returns() must be the LAST query-builder operation.

    const fetchTransactions = (
      from: number,
      to: number,
      filter: 'owner' | 'business' | 'vault' | 'sale',
    ) => {
      let query = supabaseAdmin
        .from('transactions')
        .select(transactionColumns);

      if (filter === 'owner') {
        query = query.eq('user_id', ownerId);
      }

      if (filter === 'business') {
        query = query.eq('business_id', access.businessId);
      }

      if (filter === 'vault') {
        query = query.in('cash_vault_id', assignedVaultIds);
      }

      return query
        .eq('status', 'completed')
        .eq('is_deleted', false)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })
        .range(from, to)
        .returns<TransactionRow[]>();
    };

    // 7. Fetch owner, business and assigned-vault transactions.
    const transactionQueries: Promise<TransactionRow[]>[] = [
      fetchAllPages<TransactionRow>((from, to) =>
        fetchTransactions(from, to, 'owner'),
      ),

      fetchAllPages<TransactionRow>((from, to) =>
        fetchTransactions(from, to, 'business'),
      ),
    ];

    if (assignedVaultIds.length > 0) {
      transactionQueries.push(
        fetchAllPages<TransactionRow>((from, to) =>
          fetchTransactions(from, to, 'vault'),
        ),
      );
    }

    const transactionResults = await Promise.all(transactionQueries);

    // 8. Include transactions linked to business sales.
    const saleTransactionIds = [
      ...new Set(
        sales
          .map((sale) => sale.transaction_id)
          .filter(
            (id): id is string =>
              typeof id === 'string' && id.length > 0,
          ),
      ),
    ];

    let saleTransactions: TransactionRow[] = [];

    if (saleTransactionIds.length > 0) {
      saleTransactions = await fetchAllPages<TransactionRow>(
        (from, to) =>
          supabaseAdmin
            .from('transactions')
            .select(transactionColumns)
            .in('id', saleTransactionIds)
            .eq('status', 'completed')
            .eq('is_deleted', false)
            .order('date', { ascending: false })
            .order('created_at', { ascending: false })
            .range(from, to)
            .returns<TransactionRow[]>(),
      );
    }

    // 9. Merge and deduplicate transactions.
    const transactionMap = new Map<string, TransactionRow>();

    for (const group of transactionResults) {
      for (const transaction of group) {
        transactionMap.set(transaction.id, transaction);
      }
    }

    for (const transaction of saleTransactions) {
      transactionMap.set(transaction.id, transaction);
    }

    const transactions = Array.from(transactionMap.values()).sort(
      (a, b) => {
        const dateA = new Date(a.date || a.created_at).getTime();
        const dateB = new Date(b.date || b.created_at).getTime();

        return dateB - dateA;
      },
    );

    // 10. Return overview data.
    return NextResponse.json({
      success: true,

      business: {
        id: business.id,
        name: business.name,
        currency: business.currency,
        owner_id: ownerId,
      },

      assistant: {
        id: access.userId,
        email: access.email,
        role: access.role,
      },

      permissions: access.permissions,

      access: {
        can_view_overview: canViewOverview,
        can_view_transactions: canViewTransactions,
        can_view_inventory: canViewInventory,
        can_view_cash_vault: canViewCashVault,
      },

      data: {
        transactions,
        sales,
        products,
        cashVaults,
      },
    });
  } catch (error) {
    console.error('Assistant overview API error:', error);

    return jsonError(
      error instanceof Error
        ? error.message
        : 'Unable to load assistant overview.',
      500,
    );
  }
}
