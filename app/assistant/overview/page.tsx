
'use client';

import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  CircleAlert,
  Package,
  Receipt,
  Wallet,
  Zap,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

const BUSINESS_TIME_ZONE = 'Africa/Lagos';

const MODULES = [
  'overview',
  'cash_vault',
  'inventory',
  'sales',
  'transactions',
  'reports',
] as const;

type Module = (typeof MODULES)[number];
type PeriodKey =
  | 'today'
  | 'this-week'
  | 'this-month'
  | 'last-month'
  | 'this-year'
  | 'all';

type Permission = {
  module: Module;
  can_view: boolean;
  can_create: boolean;
  can_update: boolean;
  can_delete: boolean;
};

type Transaction = {
  id: string;
  user_id: string;
  business_id: string;
  cash_vault_id: string | null;
  type: string;
  amount: number | string;
  category: string | null;
  description: string | null;
  date: string;
  created_at: string | null;
  status: string | null;
  currency: string | null;
  exchange_rate: number | string | null;
  amount_base: number | string | null;
  reference: string | null;
  notes: string | null;
  is_deleted: boolean | null;
  source: string | null;
};

type Sale = {
  id: string;
  product_id: string | null;
  transaction_id: string | null;
  quantity: number | string;
  unit_cost: number | string | null;
  unit_cost_currency: string | null;
  total_amount: number | string;
  currency: string | null;
  status: string | null;
  sale_date: string;
  created_at: string | null;
};

type Product = {
  id: string;
  name: string;
  current_stock: number | null;
  available_stock: number | null;
  is_active: boolean | null;
};

type CashVault = {
  id: string;
  name: string;
  currency: string | null;
  balance: number | string | null;
};

type Business = {
  id: string;
  owner_id: string;
  name: string;
  currency: string | null;
  is_active: boolean | null;
};

type ChartDay = {
  label: string;
  income: number;
  expenses: number;
};

const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'this-week', label: 'This week' },
  { key: 'this-month', label: 'This month' },
  { key: 'last-month', label: 'Last month' },
  { key: 'this-year', label: 'This year' },
  { key: 'all', label: 'All time' },
];

const MODULE_PATHS: Partial<Record<Module, string>> = {
  cash_vault: '/assistant/cash-vault',
  inventory: '/assistant/inventory',
  sales: '/assistant/sales',
  transactions: '/assistant/transactions',
  reports: '/assistant/reports',
};

function toNumber(value: number | string | null | undefined) {
  const result = Number(value ?? 0);
  return Number.isFinite(result) ? result : 0;
}

function formatCurrency(amount: number, currency = 'NGN') {
  const code = currency.toUpperCase() === 'XOF' ? 'XOF' : 'NGN';

  try {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: code,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${code} ${Math.round(amount).toLocaleString('en-NG')}`;
  }
}

function getLagosDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-NG', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  return {
    year: Number(parts.find((part) => part.type === 'year')?.value ?? 0),
    month: Number(parts.find((part) => part.type === 'month')?.value ?? 0),
    day: Number(parts.find((part) => part.type === 'day')?.value ?? 0),
  };
}

function getLagosDateString(date = new Date()) {
  const { year, month, day } = getLagosDateParts(date);

  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getLagosHour(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-NG', {
    timeZone: BUSINESS_TIME_ZONE,
    hour: '2-digit',
    hour12: false,
  }).formatToParts(date);

  return Number(parts.find((part) => part.type === 'hour')?.value ?? 0);
}

function parseDate(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function startOfDay(date: Date) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

function endOfDay(date: Date) {
  const result = new Date(date);
  result.setHours(23, 59, 59, 999);
  return result;
}

function addDays(date: Date, amount: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

function startOfWeek(date: Date) {
  const result = startOfDay(date);
  const day = result.getDay();
  result.setDate(result.getDate() - (day === 0 ? 6 : day - 1));
  return result;
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function endOfMonth(date: Date) {
  return new Date(
    date.getFullYear(),
    date.getMonth() + 1,
    0,
    23,
    59,
    59,
    999
  );
}

function startOfYear(date: Date) {
  return new Date(date.getFullYear(), 0, 1);
}

function getPeriodRange(period: PeriodKey) {
  const { year, month, day } = getLagosDateParts();
  const today = new Date(year, month - 1, day);
  const todayEnd = endOfDay(today);

  if (period === 'all') {
    return {
      start: new Date(1970, 0, 1),
      end: todayEnd,
      previousStart: null as Date | null,
      previousEnd: null as Date | null,
    };
  }

  if (period === 'today') {
    const start = startOfDay(today);
    const previousStart = addDays(start, -1);

    return {
      start,
      end: todayEnd,
      previousStart,
      previousEnd: endOfDay(previousStart),
    };
  }

  if (period === 'this-week') {
    const start = startOfWeek(today);
    const previousStart = addDays(start, -7);

    return {
      start,
      end: todayEnd,
      previousStart,
      previousEnd: endOfDay(addDays(today, -7)),
    };
  }

  if (period === 'this-month') {
    const start = startOfMonth(today);
    const previousMonth = new Date(year, month - 2, 1);
    const previousDay = Math.min(
      day,
      new Date(previousMonth.getFullYear(), previousMonth.getMonth() + 1, 0).getDate()
    );

    return {
      start,
      end: todayEnd,
      previousStart: startOfMonth(previousMonth),
      previousEnd: endOfDay(
        new Date(previousMonth.getFullYear(), previousMonth.getMonth(), previousDay)
      ),
    };
  }

  if (period === 'last-month') {
    const lastMonth = new Date(year, month - 2, 1);
    const previousMonth = new Date(year, month - 3, 1);

    return {
      start: startOfMonth(lastMonth),
      end: endOfMonth(lastMonth),
      previousStart: startOfMonth(previousMonth),
      previousEnd: endOfMonth(previousMonth),
    };
  }

  const previousYear = new Date(year - 1, 0, 1);
  const previousDay = Math.min(
    day,
    new Date(year - 1, month, 0).getDate()
  );

  return {
    start: startOfYear(today),
    end: todayEnd,
    previousStart: startOfYear(previousYear),
    previousEnd: endOfDay(
      new Date(year - 1, month - 1, previousDay)
    ),
  };
}

function toISODate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function getTransactionAmount(transaction: Transaction) {
  const currency = (transaction.currency || 'NGN').toUpperCase();
  const amount = toNumber(transaction.amount);
  const rate = toNumber(transaction.exchange_rate);

  if (currency === 'NGN') {
    const base = toNumber(transaction.amount_base);
    return base !== 0 ? base : amount;
  }

  if (currency === 'XOF') {
    const legacySale =
      transaction.source === 'manual' &&
      transaction.category === 'Sales' &&
      transaction.reference?.startsWith('SALE-');

    const invalidRate =
      rate <= 0 ||
      (transaction.source === 'statement_import' && rate === 1) ||
      (legacySale && rate === 1);

    if (invalidRate) return 0;

    const base = toNumber(transaction.amount_base);
    return base !== 0 ? base : amount * rate;
  }

  return 0;
}

function getIncome(transactions: Transaction[]) {
  return transactions
    .filter((item) => item.type === 'income')
    .reduce((total, item) => total + getTransactionAmount(item), 0);
}

function getExpenses(transactions: Transaction[]) {
  return transactions
    .filter((item) => item.type === 'expense')
    .reduce((total, item) => total + getTransactionAmount(item), 0);
}

function getSaleRevenue(
  sale: Sale,
  transactionsById: Map<string, Transaction>
) {
  if (sale.transaction_id && transactionsById.has(sale.transaction_id)) {
    return 0;
  }

  return (sale.currency || 'NGN').toUpperCase() === 'NGN'
    ? toNumber(sale.total_amount)
    : 0;
}

function getCostOfGoodsSold(
  sales: Sale[],
  transactionsById: Map<string, Transaction>
) {
  return sales.reduce((total, sale) => {
    if (!sale.product_id || sale.unit_cost === null) return total;

    const costCurrency = (
      sale.unit_cost_currency ||
      sale.currency ||
      'NGN'
    ).toUpperCase();

    let cost = toNumber(sale.unit_cost);

    if (costCurrency === 'XOF') {
      if (!sale.transaction_id) return total;

      const linked = transactionsById.get(sale.transaction_id);
      const rate = toNumber(linked?.exchange_rate);

      if (
        !linked ||
        (linked.currency || '').toUpperCase() !== 'XOF' ||
        rate <= 0 ||
        (linked.source === 'statement_import' && rate === 1)
      ) {
        return total;
      }

      cost *= rate;
    } else if (costCurrency !== 'NGN') {
      return total;
    }

    return total + toNumber(sale.quantity) * cost;
  }, 0);
}

function getDisplayName(
  metadata: Record<string, unknown>,
  email?: string
) {
  const candidates = [
    metadata.display_name,
    metadata.full_name,
    metadata.name,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }

  const first = typeof metadata.first_name === 'string'
    ? metadata.first_name.trim()
    : '';
  const last = typeof metadata.last_name === 'string'
    ? metadata.last_name.trim()
    : '';

  if (first || last) return `${first} ${last}`.trim();

  const localPart = email?.split('@')[0] ?? 'there';

  return localPart
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function getGreeting() {
  const hour = getLagosHour();

  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getChartData(
  period: PeriodKey,
  transactions: Transaction[]
): ChartDay[] {
  const { start, end } = getPeriodRange(period);

  if (period === 'today') {
    const buckets = [
      { start: 0, end: 3, label: '12 AM' },
      { start: 4, end: 7, label: '4 AM' },
      { start: 8, end: 11, label: '8 AM' },
      { start: 12, end: 15, label: '12 PM' },
      { start: 16, end: 19, label: '4 PM' },
      { start: 20, end: 23, label: '8 PM' },
    ];

    return buckets.map((bucket) => {
      const rows = transactions.filter((transaction) => {
        if (!transaction.created_at || transaction.date !== getLagosDateString()) {
          return false;
        }

        const hour = getLagosHour(new Date(transaction.created_at));
        return hour >= bucket.start && hour <= bucket.end;
      });

      return {
        label: bucket.label,
        income: getIncome(rows),
        expenses: getExpenses(rows),
      };
    });
  }

  if (period === 'all' || period === 'this-year') {
    const first = period === 'all'
      ? transactions.reduce<Date | null>((earliest, transaction) => {
          const date = parseDate(transaction.date);
          return !earliest || date < earliest ? date : earliest;
        }, null) ?? start
      : start;

    const last = period === 'all' ? end : end;
    const months: ChartDay[] = [];

    for (
      let cursor = new Date(first.getFullYear(), first.getMonth(), 1);
      cursor <= last;
      cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1)
    ) {
      const rows = transactions.filter((transaction) => {
        const date = parseDate(transaction.date);
        return (
          date.getFullYear() === cursor.getFullYear() &&
          date.getMonth() === cursor.getMonth()
        );
      });

      months.push({
        label: cursor.toLocaleDateString('en-NG', {
          month: 'short',
          year: period === 'all' ? '2-digit' : undefined,
        }),
        income: getIncome(rows),
        expenses: getExpenses(rows),
      });
    }

    return months;
  }

  const days: ChartDay[] = [];
  const totalDays = Math.floor(
    (startOfDay(end).getTime() - startOfDay(start).getTime()) /
      (1000 * 60 * 60 * 24)
  ) + 1;

  for (let index = 0; index < totalDays; index++) {
    const date = addDays(start, index);
    const dateString = toISODate(date);
    const rows = transactions.filter((item) => item.date === dateString);

    days.push({
      label: period === 'this-week'
        ? date.toLocaleDateString('en-NG', { weekday: 'short' })
        : date.toLocaleDateString('en-NG', { day: 'numeric', month: 'short' }),
      income: getIncome(rows),
      expenses: getExpenses(rows),
    });
  }

  return days;
}

function calculateChange(current: number, previous: number) {
  if (previous === 0) return current === 0 ? 0 : 100;
  return ((current - previous) / previous) * 100;
}

function formatActivityDate(date: string, createdAt: string | null) {
  const value = createdAt ? new Date(createdAt) : parseDate(date);

  if (Number.isNaN(value.getTime())) return date;

  return new Intl.DateTimeFormat('en-NG', {
    timeZone: BUSINESS_TIME_ZONE,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(value);
}

function MetricCard({
  label,
  value,
  description,
  change,
  icon: Icon,
}: {
  label: string;
  value: string;
  description: string;
  change?: number | null;
  icon: typeof Wallet;
}) {
  return (
    <div className="border border-gray-200 bg-white p-5 sm:p-6">
      <div className="mb-5 flex items-start justify-between">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-gray-400">
            {label}
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">
            {value}
          </p>
        </div>

        <div className="flex h-9 w-9 items-center justify-center bg-emerald-50 text-emerald-900">
          <Icon size={17} strokeWidth={1.7} />
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-gray-400">{description}</p>

        {change !== undefined && change !== null ? (
          <span className={`inline-flex items-center gap-1 text-[10px] font-medium ${
            change >= 0 ? 'text-emerald-800' : 'text-red-600'
          }`}>
            {change >= 0
              ? <ArrowUpRight size={12} />
              : <ArrowDownRight size={12} />}
            {change > 0 ? '+' : ''}{change.toFixed(1)}%
          </span>
        ) : null}
      </div>
    </div>
  );
}

function SnapshotRow({
  icon: Icon,
  label,
  value,
  detail,
  href,
  warning = false,
}: {
  icon: typeof Wallet;
  label: string;
  value: string;
  detail: string;
  href?: string;
  warning?: boolean;
}) {
  const content = (
    <div className="flex items-center justify-between gap-4 px-5 py-4 transition-colors sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center bg-gray-50 text-gray-500">
          <Icon size={16} strokeWidth={1.7} />
        </div>

        <div className="min-w-0">
          <p className="text-xs text-gray-400">{label}</p>
          <p className="mt-0.5 truncate text-sm font-medium text-gray-900">
            {value}
          </p>
        </div>
      </div>

      <div className={`flex shrink-0 items-center gap-1 text-[10px] ${
        warning ? 'text-amber-600' : href ? 'text-emerald-900' : 'text-gray-400'
      }`}>
        {warning ? <CircleAlert size={12} /> : null}
        {detail}
        {href ? <ArrowRight size={11} /> : null}
      </div>
    </div>
  );

  return href ? (
    <Link href={href} className="block hover:bg-gray-50">
      {content}
    </Link>
  ) : content;
}

export default function AssistantOverviewPage() {
  const supabase = useMemo(() => createClient(), []);

  const [period, setPeriod] = useState<PeriodKey>('this-month');
  const [userName, setUserName] = useState('there');
  const [business, setBusiness] = useState<Business | null>(null);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [previousTransactions, setPreviousTransactions] = useState<Transaction[]>([]);
  const [allTimeTransactions, setAllTimeTransactions] = useState<Transaction[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [previousSales, setPreviousSales] = useState<Sale[]>([]);
  const [allTimeSales, setAllTimeSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [cashVaults, setCashVaults] = useState<CashVault[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canView = useCallback(
    (module: Module) =>
      permissions.some((permission) =>
        permission.module === module && permission.can_view
      ),
    [permissions]
  );

  useEffect(() => {
    let mounted = true;

    async function loadOverview() {
      setLoading(true);
      setError(null);

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;
        if (!user) throw new Error('Please sign in to continue.');

        const metadata = (user.user_metadata || {}) as Record<string, unknown>;
        if (mounted) {
          setUserName(getDisplayName(metadata, user.email));
        }

        // Resolve this assistant's accepted, non-owner business membership.
        const { data: memberships, error: membershipError } = await supabase
          .from('business_members')
          .select('business_id, role, is_owner, accepted_at')
          .eq('user_id', user.id)
          .eq('is_owner', false)
          .not('accepted_at', 'is', null)
          .order('accepted_at', { ascending: false })
          .limit(2);

        if (membershipError) throw membershipError;

        if (!memberships?.length) {
          throw new Error('You do not have an accepted business invitation yet.');
        }

        if (memberships.length > 1) {
          throw new Error(
            'Your account has more than one accepted business membership. Please contact the business owner to confirm which workspace you should use.'
          );
        }

        const membership = memberships[0];

        const { data: businessRow, error: businessError } = await supabase
          .from('businesses')
          .select('id, owner_id, name, currency, is_active')
          .eq('id', membership.business_id)
          .eq('is_active', true)
          .maybeSingle();

        if (businessError) throw businessError;
        if (!businessRow) {
          throw new Error('This business is no longer active or available.');
        }

        const activeBusiness = businessRow as Business;

        const { data: permissionRows, error: permissionError } = await supabase
          .from('business_member_permissions')
          .select('module, can_view, can_create, can_update, can_delete')
          .eq('business_id', activeBusiness.id)
          .eq('member_user_id', user.id);

        if (permissionError) throw permissionError;

        const loadedPermissions = (permissionRows ?? []) as Permission[];

        if (!loadedPermissions.some((item) =>
          item.module === 'overview' && item.can_view
        )) {
          throw new Error('Your business owner has not granted you access to the Overview.');
        }

        if (mounted) {
          setBusiness(activeBusiness);
          setPermissions(loadedPermissions);
        }

        const { start, end, previousStart, previousEnd } = getPeriodRange(period);
        const businessId = activeBusiness.id;

        const transactionSelect = `
          id, user_id, business_id, cash_vault_id, type, amount,
          category, description, date, created_at, status, currency,
          exchange_rate, amount_base, reference, notes, is_deleted, source
        `;

        const saleSelect = `
          id, product_id, transaction_id, quantity, unit_cost,
          unit_cost_currency, total_amount, currency, status,
          sale_date, created_at
        `;

        // Every business ledger query is scoped to the shared business.
        const currentTransactionsQuery = supabase
          .from('transactions')
          .select(transactionSelect)
          .eq('business_id', businessId)
          .eq('status', 'completed')
          .eq('is_deleted', false)
          .gte('date', toISODate(start))
          .lte('date', toISODate(end))
          .order('date', { ascending: false })
          .order('created_at', { ascending: false });

        const allTransactionsQuery = supabase
          .from('transactions')
          .select(transactionSelect)
          .eq('business_id', businessId)
          .eq('status', 'completed')
          .eq('is_deleted', false)
          .order('date', { ascending: false })
          .order('created_at', { ascending: false });

        const previousTransactionsQuery = previousStart && previousEnd
          ? supabase
              .from('transactions')
              .select(transactionSelect)
              .eq('business_id', businessId)
              .eq('status', 'completed')
              .eq('is_deleted', false)
              .gte('date', toISODate(previousStart))
              .lte('date', toISODate(previousEnd))
          : Promise.resolve({ data: [], error: null });

        const currentSalesQuery = supabase
          .from('sales')
          .select(saleSelect)
          .eq('business_id', businessId)
          .eq('status', 'completed')
          .gte('sale_date', toISODate(start))
          .lte('sale_date', toISODate(end));

        const allSalesQuery = supabase
          .from('sales')
          .select(saleSelect)
          .eq('business_id', businessId)
          .eq('status', 'completed');

        const previousSalesQuery = previousStart && previousEnd
          ? supabase
              .from('sales')
              .select(saleSelect)
              .eq('business_id', businessId)
              .eq('status', 'completed')
              .gte('sale_date', toISODate(previousStart))
              .lte('sale_date', toISODate(previousEnd))
          : Promise.resolve({ data: [], error: null });

        const productsQuery = canView('inventory')
          ? supabase
              .from('products')
              .select('id, name, current_stock, available_stock, is_active')
              .eq('business_id', businessId)
              .eq('is_active', true)
          : Promise.resolve({ data: [], error: null });

        // Cash Vault access requires BOTH module permission and individual assignment.
        let assignedVaultIds: string[] = [];

        if (canView('cash_vault')) {
          const { data: assignments, error: assignmentError } = await supabase
            .from('cash_vault_access')
            .select('cash_vault_id')
            .eq('business_id', businessId)
            .eq('member_user_id', user.id);

          if (assignmentError) throw assignmentError;

          assignedVaultIds = (assignments ?? [])
            .map((item) => item.cash_vault_id)
            .filter((id): id is string => typeof id === 'string');
        }

        const cashVaultsQuery = canView('cash_vault') && assignedVaultIds.length
          ? supabase
              .from('cash_vaults')
              .select('id, name, currency, balance')
              .eq('business_id', businessId)
              .in('id', assignedVaultIds)
          : Promise.resolve({ data: [], error: null });

        const [
          currentTransactionsResult,
          previousTransactionsResult,
          allTransactionsResult,
          currentSalesResult,
          previousSalesResult,
          allSalesResult,
          productsResult,
          cashVaultsResult,
        ] = await Promise.all([
          currentTransactionsQuery,
          previousTransactionsQuery,
          allTransactionsQuery,
          currentSalesQuery,
          previousSalesQuery,
          allSalesQuery,
          productsQuery,
          cashVaultsQuery,
        ]);

        const results = [
          currentTransactionsResult,
          previousTransactionsResult,
          allTransactionsResult,
          currentSalesResult,
          previousSalesResult,
          allSalesResult,
          productsResult,
          cashVaultsResult,
        ];

        const failedResult = results.find((result) => result.error);
        if (failedResult?.error) throw failedResult.error;

        if (!mounted) return;

        setTransactions((currentTransactionsResult.data ?? []) as Transaction[]);
        setPreviousTransactions((previousTransactionsResult.data ?? []) as Transaction[]);
        setAllTimeTransactions((allTransactionsResult.data ?? []) as Transaction[]);
        setSales((currentSalesResult.data ?? []) as Sale[]);
        setPreviousSales((previousSalesResult.data ?? []) as Sale[]);
        setAllTimeSales((allSalesResult.data ?? []) as Sale[]);
        setProducts((productsResult.data ?? []) as Product[]);
        setCashVaults((cashVaultsResult.data ?? []) as CashVault[]);
      } catch (loadError) {
        console.error('Failed to load assistant overview:', loadError);

        if (!mounted) return;

        setError(
          loadError instanceof Error
            ? loadError.message
            : 'We could not load this business overview.'
        );

        setBusiness(null);
        setPermissions([]);
        setTransactions([]);
        setPreviousTransactions([]);
        setAllTimeTransactions([]);
        setSales([]);
        setPreviousSales([]);
        setAllTimeSales([]);
        setProducts([]);
        setCashVaults([]);
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadOverview();

    return () => {
      mounted = false;
    };
  }, [supabase, period, canView]);

  const transactionsById = useMemo(
    () => new Map(transactions.map((item) => [item.id, item])),
    [transactions]
  );

  const allTransactionsById = useMemo(
    () => new Map(allTimeTransactions.map((item) => [item.id, item])),
    [allTimeTransactions]
  );

  const moneyIn = useMemo(
    () => getIncome(transactions) +
      sales.reduce((total, sale) => total + getSaleRevenue(sale, transactionsById), 0),
    [transactions, sales, transactionsById]
  );

  const moneyOut = useMemo(
    () => getExpenses(transactions),
    [transactions]
  );

  const cogs = useMemo(
    () => getCostOfGoodsSold(sales, transactionsById),
    [sales, transactionsById]
  );

  const netMovement = moneyIn - moneyOut - cogs;
  const grossProfit = moneyIn - cogs;

  const previousMoneyIn = useMemo(
    () => getIncome(previousTransactions) +
      previousSales.reduce(
        (total, sale) => total + getSaleRevenue(sale, new Map()),
        0
      ),
    [previousTransactions, previousSales]
  );

  const previousMoneyOut = useMemo(
    () => getExpenses(previousTransactions),
    [previousTransactions]
  );

  const previousCogs = useMemo(
    () => getCostOfGoodsSold(previousSales, allTransactionsById),
    [previousSales, allTransactionsById]
  );

  const previousNetMovement = previousMoneyIn - previousMoneyOut - previousCogs;

  const allTimeMoneyIn = useMemo(
    () => getIncome(allTimeTransactions) +
      allTimeSales.reduce(
        (total, sale) => total + getSaleRevenue(sale, allTransactionsById),
        0
      ),
    [allTimeTransactions, allTimeSales, allTransactionsById]
  );

  const allTimeMoneyOut = useMemo(
    () => getExpenses(allTimeTransactions),
    [allTimeTransactions]
  );

  const cashVaultBalance = useMemo(
    () => cashVaults.reduce((total, vault) => {
      if ((vault.currency || 'NGN').toUpperCase() !== 'NGN') return total;
      return total + toNumber(vault.balance);
    }, 0),
    [cashVaults]
  );

  const displayCurrency = (business?.currency || 'NGN').toUpperCase();
  const chartData = useMemo(
    () => getChartData(period, transactions),
    [period, transactions]
  );

  const yAxisMaximum = Math.max(
    100,
    ...chartData.map((item) => Math.max(item.income, item.expenses))
  ) * 1.15;

  const yAxisTicks = [0, 0.25, 0.5, 0.75, 1].map(
    (factor) => yAxisMaximum * factor
  );

  const activeProductCount = products.length;
  const lowStockCount = products.filter((product) => {
    const stock = product.available_stock ?? product.current_stock ?? 0;
    return stock <= 5;
  }).length;

  const recentActivity = useMemo(
    () => [...transactions]
      .sort((a, b) => {
        const dateA = new Date(a.created_at || a.date).getTime();
        const dateB = new Date(b.created_at || b.date).getTime();
        return dateB - dateA;
      })
      .slice(0, 6),
    [transactions]
  );

  const transactionCount = transactions.length;
  const salesCount = sales.length;

  const unconvertedXofCount = transactions.filter((transaction) => {
    if ((transaction.currency || '').toUpperCase() !== 'XOF') return false;

    const rate = toNumber(transaction.exchange_rate);
    const legacySale =
      transaction.source === 'manual' &&
      transaction.category === 'Sales' &&
      transaction.reference?.startsWith('SALE-');

    return (
      rate <= 0 ||
      (transaction.source === 'statement_import' && rate === 1) ||
      (legacySale && rate === 1)
    );
  }).length;

  const missingCostSnapshotSalesCount = sales.filter(
    (sale) => sale.product_id && sale.unit_cost === null
  ).length;

  const insightTitle = loading
    ? 'Reviewing your business activity'
    : netMovement >= 0
      ? 'Your business is in a positive position this period.'
      : 'Your spending and costs are higher than money received this period.';

  const insightDescription = loading
    ? 'Your business figures will appear here.'
    : netMovement >= 0
      ? 'Keep monitoring sales, expenses and stock costs to understand what is driving your results.'
      : 'Review expenses and product costs alongside sales to identify where cash is being used.';

  if (!loading && !error && !canView('overview')) {
    return (
      <main className="min-h-screen bg-gray-50 px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-3xl border border-gray-200 bg-white p-8">
          <h1 className="text-lg font-semibold text-gray-900">
            Overview access unavailable
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            Your business owner has not granted you permission to view this page.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1440px]">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-emerald-800">
              Assistant workspace
            </p>

            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl">
              {getGreeting()}, {userName}
            </h1>

            <p className="mt-2 text-sm text-gray-500">
              {business?.name || 'Your business'} overview
            </p>
          </div>

          <div className="flex items-center gap-2 self-start border border-gray-200 bg-white px-3 py-2 sm:self-auto">
            <CalendarDays size={15} className="text-gray-400" />
            <select
              value={period}
              onChange={(event) => setPeriod(event.target.value as PeriodKey)}
              className="bg-transparent text-sm text-gray-700 outline-none"
              aria-label="Select overview period"
            >
              {PERIODS.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error ? (
          <div className="mt-6 flex items-start gap-3 border border-red-200 bg-red-50 p-4">
            <CircleAlert size={18} className="mt-0.5 shrink-0 text-red-600" />
            <div>
              <p className="text-sm font-semibold text-red-900">
                We could not load the overview
              </p>
              <p className="mt-1 text-sm text-red-700">{error}</p>
            </div>
          </div>
        ) : null}

        {unconvertedXofCount > 0 ? (
          <div className="mt-6 flex items-start gap-3 border border-amber-200 bg-amber-50 p-4">
            <CircleAlert size={17} className="mt-0.5 shrink-0 text-amber-600" />
            <p className="text-xs leading-5 text-amber-800">
              {unconvertedXofCount} XOF money record
              {unconvertedXofCount === 1 ? ' has' : 's have'} no valid exchange-rate
              conversion. Those records are excluded from NGN totals until their
              conversion can be verified.
            </p>
          </div>
        ) : null}

        {missingCostSnapshotSalesCount > 0 ? (
          <div className="mt-3 flex items-start gap-3 border border-amber-200 bg-amber-50 p-4">
            <CircleAlert size={17} className="mt-0.5 shrink-0 text-amber-600" />
            <p className="text-xs leading-5 text-amber-800">
              {missingCostSnapshotSalesCount} sale
              {missingCostSnapshotSalesCount === 1 ? ' has' : 's have'} no saved
              product cost. Those costs are excluded from profit totals instead of
              being estimated from today's product price.
            </p>
          </div>
        ) : null}

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Money received"
            value={loading ? '—' : formatCurrency(moneyIn, displayCurrency)}
            description="Income and sales this period"
            change={loading ? null : calculateChange(moneyIn, previousMoneyIn)}
            icon={ArrowDownRight}
          />

          <MetricCard
            label="Money spent"
            value={loading ? '—' : formatCurrency(moneyOut, displayCurrency)}
            description="Recorded expenses this period"
            change={loading ? null : calculateChange(moneyOut, previousMoneyOut)}
            icon={ArrowUpRight}
          />

          <MetricCard
            label="Gross profit"
            value={loading ? '—' : formatCurrency(grossProfit, displayCurrency)}
            description="Money received less product costs"
            change={loading ? null : calculateChange(
              grossProfit,
              previousMoneyIn - previousCogs
            )}
            icon={BarChart3}
          />

          <MetricCard
            label="Net movement"
            value={loading ? '—' : formatCurrency(netMovement, displayCurrency)}
            description="After expenses and product costs"
            change={loading ? null : calculateChange(
              netMovement,
              previousNetMovement
            )}
            icon={Wallet}
          />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.8fr)]">
          <section className="border border-gray-200 bg-white">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-5 sm:px-6">
              <div>
                <p className="text-sm font-semibold text-gray-900">
                  Money Received and Spent
                </p>
                <p className="mt-1 text-xs text-gray-400">
                  Business cash movement over the selected period
                </p>
              </div>

              {canView('reports') ? (
                <Link
                  href="/assistant/reports"
                  className="flex items-center gap-1.5 text-xs font-medium text-emerald-900 hover:underline"
                >
                  See report <ArrowRight size={13} />
                </Link>
              ) : null}
            </div>

            <div className="p-5 sm:p-6">
              <div className="mb-7 grid grid-cols-2 gap-6 sm:grid-cols-3">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.12em] text-gray-400">
                    Received
                  </p>
                  <p className="mt-1 text-lg font-semibold text-gray-900">
                    {loading ? '—' : formatCurrency(moneyIn, displayCurrency)}
                  </p>
                </div>

                <div>
                  <p className="text-[10px] uppercase tracking-[0.12em] text-gray-400">
                    Spent
                  </p>
                  <p className="mt-1 text-lg font-semibold text-gray-900">
                    {loading ? '—' : formatCurrency(moneyOut, displayCurrency)}
                  </p>
                </div>

                <div className="col-span-2 sm:col-span-1">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-gray-400">
                    Cash left
                  </p>
                  <p className={`mt-1 text-lg font-semibold ${
                    netMovement >= 0 ? 'text-emerald-900' : 'text-red-600'
                  }`}>
                    {loading ? '—' : formatCurrency(netMovement, displayCurrency)}
                  </p>
                </div>
              </div>

              {!loading && !error && transactions.length === 0 && sales.length === 0 ? (
                <div className="flex min-h-[230px] flex-col items-center justify-center border border-dashed border-gray-200 px-6 text-center">
                  <div className="flex h-10 w-10 items-center justify-center bg-gray-50 text-gray-400">
                    <BarChart3 size={18} />
                  </div>
                  <p className="mt-3 text-sm font-medium text-gray-700">
                    Nothing has been added for this period
                  </p>
                  <p className="mt-1 max-w-sm text-xs leading-5 text-gray-400">
                    Business sales, spending and other money records will appear here.
                  </p>
                </div>
              ) : (
                <div className="h-[280px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={chartData}
                      margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="assistant-income-fill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#16A34A" stopOpacity={0.25} />
                          <stop offset="95%" stopColor="#16A34A" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="assistant-expenses-fill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#DC2626" stopOpacity={0.2} />
                          <stop offset="95%" stopColor="#DC2626" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>

                      <CartesianGrid vertical={false} stroke="#E5E7EB" strokeDasharray="3 3" />
                      <XAxis
                        dataKey="label"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#6B7280', fontSize: 10 }}
                        tickMargin={8}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#9CA3AF', fontSize: 10 }}
                        tickFormatter={(value) => {
                          if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}m`;
                          if (value >= 1_000) return `${(value / 1_000).toFixed(0)}k`;
                          return String(Math.round(value));
                        }}
                        width={48}
                        domain={[0, yAxisMaximum]}
                        ticks={yAxisTicks}
                      />
                      <Tooltip
                        formatter={(value, name) => [
                          formatCurrency(Number(value ?? 0), displayCurrency),
                          name === 'income' ? 'Received' : 'Spent',
                        ]}
                        contentStyle={{
                          border: '1px solid #E5E7EB',
                          borderRadius: 0,
                          fontSize: 11,
                        }}
                      />
                      <Area
                        type="linear"
                        dataKey="income"
                        name="income"
                        stroke="#16A34A"
                        strokeWidth={2}
                        fill="url(#assistant-income-fill)"
                        activeDot={{ r: 4 }}
                      />
                      <Area
                        type="linear"
                        dataKey="expenses"
                        name="expenses"
                        stroke="#DC2626"
                        strokeWidth={2}
                        fill="url(#assistant-expenses-fill)"
                        activeDot={{ r: 4 }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}

              <div className="mt-5 flex items-center gap-5 border-t border-gray-100 pt-4">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 bg-green-600" />
                  <span className="text-[10px] text-gray-400">Received</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 bg-red-600" />
                  <span className="text-[10px] text-gray-400">Spent</span>
                </div>
              </div>
            </div>
          </section>

          <section className="border border-gray-200 bg-emerald-900 text-white">
            <div className="border-b border-white/10 px-5 py-5 sm:px-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold">Monietar's Advice</p>
                  <p className="mt-1 text-xs text-emerald-200">
                    A simple look at how business money is doing
                  </p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center border border-white/10 bg-white/5">
                  <Zap size={17} strokeWidth={1.7} />
                </div>
              </div>
            </div>

            <div className="p-5 sm:p-6">
              {loading ? (
                <div className="space-y-3">
                  <div className="h-5 w-4/5 animate-pulse bg-white/10" />
                  <div className="h-5 w-3/5 animate-pulse bg-white/10" />
                  <div className="mt-6 h-3 w-full animate-pulse bg-white/10" />
                  <div className="h-3 w-11/12 animate-pulse bg-white/10" />
                </div>
              ) : (
                <>
                  <p className="text-lg font-medium leading-7">{insightTitle}</p>
                  <p className="mt-4 text-sm leading-6 text-emerald-100">
                    {insightDescription}
                  </p>
                </>
              )}

              <div className="mt-7 border-t border-white/10 pt-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-emerald-200">Profit this period</span>
                  <span className={`text-sm font-semibold ${
                    netMovement >= 0 ? 'text-white' : 'text-red-200'
                  }`}>
                    {loading ? '—' : formatCurrency(netMovement, displayCurrency)}
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">
          <section className="border border-gray-200 bg-white">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-5 sm:px-6">
              <div>
                <p className="text-sm font-semibold text-gray-900">
                  Recent money activity
                </p>
                <p className="mt-1 text-xs text-gray-400">
                  The latest money received or spent across this business
                </p>
              </div>

              {canView('transactions') ? (
                <Link
                  href="/assistant/transactions"
                  className="flex items-center gap-1.5 text-xs font-medium text-emerald-900 hover:underline"
                >
                  See money entries <ArrowRight size={13} />
                </Link>
              ) : null}
            </div>

            {loading ? (
              <div className="divide-y divide-gray-100">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="flex items-center justify-between px-5 py-5 sm:px-6">
                    <div className="space-y-2">
                      <div className="h-3 w-32 animate-pulse bg-gray-100" />
                      <div className="h-2 w-20 animate-pulse bg-gray-100" />
                    </div>
                    <div className="h-3 w-20 animate-pulse bg-gray-100" />
                  </div>
                ))}
              </div>
            ) : recentActivity.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <div className="mx-auto flex h-10 w-10 items-center justify-center bg-gray-50 text-gray-400">
                  <Receipt size={18} />
                </div>
                <p className="mt-3 text-sm font-medium text-gray-700">
                  No money activity yet
                </p>
                <p className="mt-1 text-xs leading-5 text-gray-400">
                  Business money records will appear here when they are added.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {recentActivity.map((transaction) => {
                  const isIncome = transaction.type === 'income';
                  const amount = getTransactionAmount(transaction);
                  const isXof = (transaction.currency || '').toUpperCase() === 'XOF';
                  const isUnconverted = isXof && amount === 0;

                  return (
                    <div
                      key={transaction.id}
                      className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className={`flex h-9 w-9 shrink-0 items-center justify-center ${
                          isIncome
                            ? 'bg-emerald-50 text-emerald-900'
                            : 'bg-gray-100 text-gray-500'
                        }`}>
                          {isIncome
                            ? <ArrowDownRight size={16} />
                            : <ArrowUpRight size={16} />}
                        </div>

                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-gray-900">
                            {transaction.description?.trim() ||
                              transaction.category ||
                              'Money activity'}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <span className="text-[10px] text-gray-400">
                              {transaction.category || 'Uncategorised'}
                            </span>
                            <span className="text-[10px] text-gray-400">
                              {transaction.currency || 'NGN'}
                            </span>
                            <span className="text-[10px] text-gray-400">
                              {transaction.source === 'statement_import'
                                ? 'Statement import'
                                : transaction.source === 'manual'
                                  ? 'Manual'
                                  : transaction.source === 'sales'
                                    ? 'Sales'
                                    : 'Recorded'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <p className={`text-sm font-semibold ${
                          isIncome ? 'text-emerald-900' : 'text-gray-900'
                        }`}>
                          {isIncome ? '+' : '-'}
                          {formatCurrency(
                            isUnconverted ? toNumber(transaction.amount) : amount,
                            isUnconverted ? 'XOF' : displayCurrency
                          )}
                        </p>
                        <p className="mt-1 text-[10px] text-gray-400">
                          {formatActivityDate(transaction.date, transaction.created_at)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="border border-gray-200 bg-white">
            <div className="border-b border-gray-200 px-5 py-5 sm:px-6">
              <p className="text-sm font-semibold text-gray-900">
                Business summary
              </p>
              <p className="mt-1 text-xs text-gray-400">
                A quick look at the records you can access
              </p>
            </div>

            <div className="divide-y divide-gray-100">
              {canView('transactions') ? (
                <SnapshotRow
                  icon={Receipt}
                  label="Money Records"
                  value={loading ? 'Loading...' : `${transactionCount} recorded`}
                  detail="This period"
                />
              ) : null}

              {canView('sales') ? (
                <SnapshotRow
                  icon={Receipt}
                  label="Sales"
                  value={loading ? 'Loading...' : `${salesCount} recorded`}
                  detail={salesCount > 0 ? 'This period' : 'No sales yet'}
                  href="/assistant/sales"
                />
              ) : null}

              {canView('inventory') ? (
                <SnapshotRow
                  icon={Package}
                  label="Products"
                  value={loading ? 'Loading...' : `${activeProductCount} available`}
                  detail={lowStockCount > 0 ? `${lowStockCount} need more` : 'See products'}
                  href="/assistant/inventory"
                  warning={lowStockCount > 0}
                />
              ) : null}

              {canView('cash_vault') ? (
                <SnapshotRow
                  icon={Wallet}
                  label="Assigned Physical Cash"
                  value={loading ? 'Loading...' : `${cashVaults.length} ${
                    cashVaults.length === 1 ? 'vault' : 'vaults'
                  }`}
                  detail={cashVaults.length
                    ? formatCurrency(cashVaultBalance, 'NGN')
                    : 'No assigned vaults'}
                  href="/assistant/cash-vault"
                />
              ) : null}

              {!canView('transactions') &&
              !canView('sales') &&
              !canView('inventory') &&
              !canView('cash_vault') ? (
                <p className="px-5 py-6 text-xs text-gray-400">
                  Your owner has not granted access to additional business modules.
                </p>
              ) : null}
            </div>
          </section>
        </div>

        <p className="mt-6 text-center text-[10px] text-gray-400">
          You are viewing shared business information using the permissions granted by the business owner.
        </p>
      </div>
    </main>
  );
}
