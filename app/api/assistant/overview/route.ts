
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
    // 1. Authenticate the assistant and verify accepted membership.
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

    const canViewSales = hasAssistantPermission(
      access.permissions,
      'sales',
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
      console.error(
        'Assistant overview business error:',
        businessError,
      );

      return jsonError(
        'Unable to load business information.',
        500,
      );
    }

    if (!business || business.is_active !== true) {
      return jsonError(
        'This business is currently unavailable.',
        404,
      );
    }

    const ownerId = business.owner_id;

    // 3. Fetch sales only when the assistant has sales-view permission.
    // Include current business sales and legacy owner sales without
    // a business_id, while excluding sales belonging to other businesses.
    let sales: SaleRow[] = [];

    if (canViewSales) {
      sales = await fetchAllPages<SaleRow>((from, to) =>
        supabaseAdmin
          .from('sales')
          .select(
            'id, product_id, transaction_id, unit_cost, unit_cost_currency, quantity, total_amount, currency, status, sale_date, created_at',
          )
          .or(
            `business_id.eq.${access.businessId},and(business_id.is.null,user_id.eq.${ownerId})`,
          )
          .eq('status', 'completed')
          .order('sale_date', { ascending: false })
          .order('created_at', { ascending: false })
          .range(from, to)
          .returns<SaleRow[]>(),
      );
    }

    // 4. Fetch only Cash Vaults assigned to this assistant.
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

        return jsonError(
          'Unable to load assigned Cash Vaults.',
          500,
        );
      }

      assignedVaultIds = [
        ...new Set(
          (assignments ?? [])
            .map((assignment) => assignment.cash_vault_id)
            .filter((id): id is string => Boolean(id)),
        ),
      ];

      if (assignedVaultIds.length > 0) {
        cashVaults = await fetchAllPages<CashVaultRow>(
          (from, to) =>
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

    // 5. Fetch products only when inventory-view permission is granted.
    // Products belong to the business owner, not the assistant account.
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

    // 6. Fetch transactions only when transaction-view permission
    // is granted. Cash Vault transactions are restricted to assigned
    // vaults, even when general transaction access is granted.
    let transactions: TransactionRow[] = [];

    if (canViewTransactions) {
      const transactionColumns =
        'id, user_id, business_id, cash_vault_id, type, amount, category, date, created_at, status, currency, exchange_rate, amount_base, is_deleted, source, description, reference, notes';

      const transactionGroups: TransactionRow[][] = [];

      // Regular business transactions:
      // - Business-linked records from owners and assistants.
      // - Legacy owner records without a business_id.
      // Cash Vault transactions are deliberately excluded here.
      const regularTransactions =
        await fetchAllPages<TransactionRow>((from, to) =>
          supabaseAdmin
            .from('transactions')
            .select(transactionColumns)
            .or(
              `business_id.eq.${access.businessId},and(business_id.is.null,user_id.eq.${ownerId})`,
            )
            .is('cash_vault_id', null)
            .eq('status', 'completed')
            .eq('is_deleted', false)
            .order('date', { ascending: false })
            .order('created_at', { ascending: false })
            .range(from, to)
            .returns<TransactionRow[]>(),
        );

      transactionGroups.push(regularTransactions);

      // Assigned Cash Vault transactions only.
      if (assignedVaultIds.length > 0) {
        const vaultTransactions =
          await fetchAllPages<TransactionRow>((from, to) =>
            supabaseAdmin
              .from('transactions')
              .select(transactionColumns)
              .in('cash_vault_id', assignedVaultIds)
              .eq('status', 'completed')
              .eq('is_deleted', false)
              .order('date', { ascending: false })
              .order('created_at', { ascending: false })
              .range(from, to)
              .returns<TransactionRow[]>(),
          );

        transactionGroups.push(vaultTransactions);
      }

      // Merge and deduplicate records.
      const transactionMap = new Map<string, TransactionRow>();

      for (const group of transactionGroups) {
        for (const transaction of group) {
          transactionMap.set(transaction.id, transaction);
        }
      }

      transactions = Array.from(transactionMap.values()).sort(
        (a, b) => {
          const dateA = new Date(
            a.date || a.created_at,
          ).getTime();

          const dateB = new Date(
            b.date || b.created_at,
          ).getTime();

          return dateB - dateA;
        },
      );
    }

    // 7. Return only data the assistant is permitted to access.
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
        can_view_sales: canViewSales,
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
    console.error(
      'Assistant overview API error:',
      error,
    );

    return jsonError(
      error instanceof Error
        ? error.message
        : 'Unable to load assistant overview.',
      500,
    );
  }
}
