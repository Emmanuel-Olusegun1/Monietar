
'use client';

import {
  ArrowDownRight,
  ArrowUpRight,
  ArrowRight,
  BarChart3,
  CalendarDays,
  ChevronDown,
  CircleAlert,
  CheckCircle2,
  X,
  Package,
  Plus,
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
import type { LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  getDashboardCache,
  isDashboardCacheFresh,
  setDashboardCache,
} from '@/lib/dashboard-data-cache';
import {
  getUserOfflineSnapshot,
  saveUserOfflineSnapshot,
} from '@/lib/offline/store';
import { usePlanAccess } from '@/lib/use-plan-access';

/*
|--------------------------------------------------------------------------
| Constants
|--------------------------------------------------------------------------
*/

const BUSINESS_TIME_ZONE = 'Africa/Lagos';

const DAY_IN_MS = 1000 * 60 * 60 * 24;

/*
|--------------------------------------------------------------------------
| Plan
|--------------------------------------------------------------------------
*/

type Plan =
  | 'retail-starter'
  | 'growing-merchant'
  | 'borderless-pro';

const PLAN_CONFIG: Record<
  Plan,
  {
    name: string;
    cashVaultLimit: number;
    description: string;
  }
> = {
  'retail-starter': {
    name: 'Retail Starter',
    cashVaultLimit: 1,
    description:
      'A practical workspace for recording business money, importing statements and understanding performance.',
  },

  'growing-merchant': {
    name: 'Growing Merchant',
    cashVaultLimit: Infinity,
    description:
      'For growing businesses that need a clearer view of sales, spending and cash movement.',
  },

  'borderless-pro': {
    name: 'Borderless Pro',
    cashVaultLimit: Infinity,
    description:
      'For businesses that operate across different places and track more than one currency.',
  },
};

/*
|--------------------------------------------------------------------------
| Period
|--------------------------------------------------------------------------
*/

type PeriodKey =
  | 'all'
  | 'today'
  | 'this-week'
  | 'this-month'
  | 'last-month'
  | 'this-year';

const PERIODS: Record<
  PeriodKey,
  {
    label: string;
  }
> = {
  all: {
    label: 'All time',
  },

  today: {
    label: 'Today',
  },

  'this-week': {
    label: 'This week',
  },

  'this-month': {
    label: 'This month',
  },

  'last-month': {
    label: 'Last month',
  },

  'this-year': {
    label: 'This year',
  },
};

/*
|--------------------------------------------------------------------------
| Types
|--------------------------------------------------------------------------
*/

type Transaction = {
  id: string;
  user_id: string;
  business_id?: string | null;
  account_id: string | null;
  type: string;
  amount: number | string;
  category: string;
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

type CashVault = {
  id: string;
  business_id: string;
  name: string;
  currency: string | null;
  balance: number | string | null;
};

type Product = {
  id: string;
  name: string;
  current_stock: number | null;
  available_stock: number | null;
  is_active: boolean | null;
};

type Sale = {
  id: string;
  product_id: string | null;
  transaction_id: string | null;
  credit_sale_id: string | null;
  quantity: number | string;
  unit_cost: number | string | null;
  unit_cost_currency: string | null;
  total_amount: number | string;
  currency: string | null;
  status: string | null;
  sale_date: string;
  created_at: string | null;
};

type RecentSale = Pick<
  Sale,
  | 'id'
  | 'transaction_id'
  | 'credit_sale_id'
  | 'quantity'
  | 'total_amount'
  | 'currency'
  | 'status'
  | 'sale_date'
  | 'created_at'
>;

type OverviewDataSnapshot = {
  transactions: Transaction[];
  previousTransactions: Transaction[];
  recentTransactions: Transaction[];
  recentSales: RecentSale[];
  cashVaults: CashVault[];
  products: Product[];
  sales: Sale[];
  previousSales: Sale[];
  allTimeTransactions: Transaction[];
  allTimeSales: Sale[];
};

type Business = {
  id: string;
  owner_id: string;
  name: string;
  currency: string | null;
  is_active: boolean | null;
};

type CashFlowDay = {
  key: string;
  label: string;
  income: number;
  expenses: number;
};

type PeriodRange = {
  start: Date;
  end: Date;
  previousStart: Date | null;
  previousEnd: Date | null;
};

/*
|--------------------------------------------------------------------------
| Date Helpers
|--------------------------------------------------------------------------
*/

function getLagosDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-NG', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  return {
    year: Number(
      parts.find((part) => part.type === 'year')?.value ?? 0
    ),
    month: Number(
      parts.find((part) => part.type === 'month')?.value ?? 0
    ),
    day: Number(
      parts.find((part) => part.type === 'day')?.value ?? 0
    ),
  };
}

function getLagosHour(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-NG', {
    timeZone: BUSINESS_TIME_ZONE,
    hour: '2-digit',
    hour12: false,
  }).formatToParts(date);

  return Number(
    parts.find((part) => part.type === 'hour')?.value ?? 0
  );
}

function getLagosDateString(date = new Date()) {
  const { year, month, day } = getLagosDateParts(date);

  return `${year}-${String(month).padStart(
    2,
    '0'
  )}-${String(day).padStart(2, '0')}`;
}

function parseDateOnly(value: string) {
  const [year, month, day] = value
    .split('-')
    .map(Number);

  return new Date(
    year,
    (month || 1) - 1,
    day || 1,
    0,
    0,
    0,
    0
  );
}

function formatDateOnly(date: Date) {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();

  return `${year}-${String(month).padStart(
    2,
    '0'
  )}-${String(day).padStart(2, '0')}`;
}

function addDays(date: Date, amount: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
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

function startOfWeek(date: Date) {
  const result = startOfDay(date);
  const day = result.getDay();
  const difference = day === 0 ? 6 : day - 1;

  result.setDate(result.getDate() - difference);

  return result;
}

function startOfMonth(date: Date) {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    1,
    0,
    0,
    0,
    0
  );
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
  return new Date(
    date.getFullYear(),
    0,
    1,
    0,
    0,
    0,
    0
  );
}

function getLagosCalendarDate() {
  const { year, month, day } = getLagosDateParts();

  return new Date(
    year,
    month - 1,
    day,
    0,
    0,
    0,
    0
  );
}

function getPeriodRange(
  period: PeriodKey,
  now = getLagosCalendarDate()
): PeriodRange {
  const today = getLagosCalendarDate();

  if (period === 'all') {
    return {
      start: new Date(1970, 0, 1),
      end: endOfDay(today),
      previousStart: null,
      previousEnd: null,
    };
  }

  if (period === 'today') {
    const start = startOfDay(today);
    const end = endOfDay(today);
    const previousStart = addDays(start, -1);
    const previousEnd = endOfDay(previousStart);

    return {
      start,
      end,
      previousStart,
      previousEnd,
    };
  }

  if (period === 'this-week') {
    const start = startOfWeek(now);
    const end = endOfDay(today);
    const previousStart = addDays(start, -7);
    const previousEnd = endOfDay(addDays(today, -7));

    return {
      start,
      end,
      previousStart,
      previousEnd,
    };
  }

  if (period === 'this-month') {
    const start = startOfMonth(now);
    const end = endOfDay(today);

    const previousMonth = new Date(
      now.getFullYear(),
      now.getMonth() - 1,
      1
    );

    const previousMonthDay = Math.min(
      now.getDate(),
      new Date(
        previousMonth.getFullYear(),
        previousMonth.getMonth() + 1,
        0
      ).getDate()
    );

    return {
      start,
      end,
      previousStart: startOfMonth(previousMonth),
      previousEnd: endOfDay(
        new Date(
          previousMonth.getFullYear(),
          previousMonth.getMonth(),
          previousMonthDay
        )
      ),
    };
  }

  if (period === 'last-month') {
    const lastMonth = new Date(
      now.getFullYear(),
      now.getMonth() - 1,
      1
    );

    const previousMonth = new Date(
      now.getFullYear(),
      now.getMonth() - 2,
      1
    );

    return {
      start: startOfMonth(lastMonth),
      end: endOfMonth(lastMonth),
      previousStart: startOfMonth(previousMonth),
      previousEnd: endOfMonth(previousMonth),
    };
  }

  const start = startOfYear(now);
  const end = endOfDay(today);

  const previousYear = new Date(
    now.getFullYear() - 1,
    0,
    1
  );

  const previousYearMonthDay = Math.min(
    now.getDate(),
    new Date(
      previousYear.getFullYear(),
      now.getMonth() + 1,
      0
    ).getDate()
  );

  return {
    start,
    end,
    previousStart: startOfYear(previousYear),
    previousEnd: endOfDay(
      new Date(
        previousYear.getFullYear(),
        now.getMonth(),
        previousYearMonthDay
      )
    ),
  };
}

function dateToISO(date: Date) {
  return formatDateOnly(date);
}

/*
|--------------------------------------------------------------------------
| General Helpers
|--------------------------------------------------------------------------
*/

function formatCurrency(
  amount: number,
  currency = '₦'
) {
  return `${currency}${Math.round(
    amount
  ).toLocaleString('en-NG')}`;
}

function formatPercentage(value: number | null) {
  if (value === null || !Number.isFinite(value)) {
    return '—';
  }

  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
}

function toNumber(
  value: number | string | null | undefined
) {
  const parsed = Number(value ?? 0);

  return Number.isFinite(parsed) ? parsed : 0;
}

function calculateChange(
  current: number,
  previous: number
) {
  if (previous === 0) {
    if (current === 0) return 0;
    return 100;
  }

  return ((current - previous) / previous) * 100;
}

function hasValidXofConversion(transaction: Transaction): boolean {
  const rate = toNumber(transaction.exchange_rate);

  const isLegacyInventorySale =
    transaction.source === 'manual' &&
    transaction.category === 'Sales' &&
    transaction.reference?.startsWith('SALE-');

  return (
    rate > 0 &&
    !(transaction.source === 'statement_import' && rate === 1) &&
    !(isLegacyInventorySale && rate === 1)
  );
}

function getTransactionAmount(transaction: Transaction): number {
  const currency = (transaction.currency || 'NGN').toUpperCase();
  const amount = toNumber(transaction.amount);
  const rate = toNumber(transaction.exchange_rate);

  if (currency === 'NGN') {
    const storedBase = toNumber(transaction.amount_base);
    return storedBase !== 0 ? storedBase : amount;
  }

  if (currency === 'XOF') {
    if (!hasValidXofConversion(transaction)) return 0;

    const storedBase = toNumber(transaction.amount_base);
    return storedBase !== 0 ? storedBase : amount * rate;
  }

  return 0;
}

function getSaleRevenueBase(
  sale: Sale,
  transactionsById: Map<string, Transaction>
): number {
  if (
    sale.transaction_id &&
    transactionsById.has(sale.transaction_id)
  ) {
    return 0;
  }

  const currency = (sale.currency || 'NGN').toUpperCase();

  return currency === 'NGN' ? toNumber(sale.total_amount) : 0;
}

function getCostOfGoodsSold(
  saleRows: Sale[],
  transactionsById: Map<string, Transaction>
): number {
  return saleRows.reduce((total, sale) => {
    if (!sale.product_id || sale.unit_cost === null) return total;

    const unitCost = toNumber(sale.unit_cost);

    const costCurrency = (
      sale.unit_cost_currency ||
      sale.currency ||
      'NGN'
    ).toUpperCase();

    let costInNgn = unitCost;

    if (costCurrency === 'XOF') {
      if (!sale.transaction_id) return total;

      const linked = transactionsById.get(sale.transaction_id);
      const rate = toNumber(linked?.exchange_rate);

      if (
        (linked?.currency || '').toUpperCase() !== 'XOF' ||
        !linked ||
        !hasValidXofConversion(linked)
      ) {
        return total;
      }

      costInNgn *= rate;
    } else if (costCurrency !== 'NGN') {
      return total;
    }

    return total + toNumber(sale.quantity) * costInNgn;
  }, 0);
}

function getIncome(transactions: Transaction[]) {
  return transactions
    .filter((transaction) => transaction.type === 'income')
    .reduce(
      (total, transaction) =>
        total + getTransactionAmount(transaction),
      0
    );
}

function getExpenses(transactions: Transaction[]) {
  return transactions
    .filter((transaction) => transaction.type === 'expense')
    .reduce(
      (total, transaction) =>
        total + getTransactionAmount(transaction),
      0
    );
}

function getUserDisplayName(
  metadata: Record<string, unknown> | null,
  email: string | undefined
) {
  if (metadata) {
    const displayNameCandidates = [
      metadata.display_name,
      metadata.full_name,
      metadata.name,
    ];

    for (const candidate of displayNameCandidates) {
      if (
        typeof candidate === 'string' &&
        candidate.trim()
      ) {
        return candidate.trim();
      }
    }

    const firstName =
      typeof metadata.first_name === 'string'
        ? metadata.first_name.trim()
        : '';

    const lastName =
      typeof metadata.last_name === 'string'
        ? metadata.last_name.trim()
        : '';

    const combinedName = [firstName, lastName]
      .filter(Boolean)
      .join(' ');

    if (combinedName) return combinedName;
  }

  if (!email) return 'there';

  const localPart = email.split('@')[0];

  const cleaned = localPart
    .replace(/[._-]+/g, ' ')
    .trim();

  if (!cleaned) return 'there';

  return cleaned
    .split(' ')
    .map(
      (word) =>
        word.charAt(0).toUpperCase() +
        word.slice(1).toLowerCase()
    )
    .join(' ');
}

function formatTransactionDate(
  date: string,
  createdAt: string | null
) {
  const dateValue = createdAt
    ? new Date(createdAt)
    : parseDateOnly(date);

  if (Number.isNaN(dateValue.getTime())) {
    return date;
  }

  return new Intl.DateTimeFormat('en-NG', {
    timeZone: BUSINESS_TIME_ZONE,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(dateValue);
}

/*
|--------------------------------------------------------------------------
| Cash Flow Chart
|--------------------------------------------------------------------------
*/

function getChartRange(
  period: PeriodKey,
  now = getLagosCalendarDate()
) {
  const selectedRange = getPeriodRange(period, now);

  return {
    start: selectedRange.start,
    end: selectedRange.end,
  };
}

function getTodayChartDays(
  transactions: Transaction[],
  now = new Date()
): CashFlowDay[] {
  const todayString = getLagosDateString(now);

  const buckets = [
    { start: 0, end: 3, label: '12 AM' },
    { start: 4, end: 7, label: '4 AM' },
    { start: 8, end: 11, label: '8 AM' },
    { start: 12, end: 15, label: '12 PM' },
    { start: 16, end: 19, label: '4 PM' },
    { start: 20, end: 23, label: '8 PM' },
  ];

  return buckets.map((bucket, index) => {
    const bucketTransactions = transactions.filter(
      (transaction) => {
        if (
          transaction.date !== todayString ||
          !transaction.created_at
        ) {
          return false;
        }

        const hour = getLagosHour(
          new Date(transaction.created_at)
        );

        return hour >= bucket.start && hour <= bucket.end;
      }
    );

    return {
      key: `today-${index}`,
      label: bucket.label,
      income: getIncome(bucketTransactions),
      expenses: getExpenses(bucketTransactions),
    };
  });
}

function getChartDays(
  period: PeriodKey,
  transactions: Transaction[],
  now = new Date()
): CashFlowDay[] {
  if (period === 'today') {
    return getTodayChartDays(transactions, now);
  }

  /*
  |--------------------------------------------------------------------------
  | All-time chart: group the complete history by month
  |--------------------------------------------------------------------------
  */

  if (period === 'all') {
    const dates = transactions
      .map((transaction) => parseDateOnly(transaction.date))
      .filter((date) => !Number.isNaN(date.getTime()));

    if (dates.length === 0) return [];

    const earliestDate = dates.reduce(
      (earliest, date) =>
        date < earliest ? date : earliest,
      dates[0]
    );

    const currentDate = getLagosCalendarDate();

    const firstMonth = new Date(
      earliestDate.getFullYear(),
      earliestDate.getMonth(),
      1
    );

    const lastMonth = new Date(
      currentDate.getFullYear(),
      currentDate.getMonth(),
      1
    );

    const months: CashFlowDay[] = [];

    for (
      let cursor = firstMonth;
      cursor <= lastMonth;
      cursor = new Date(
        cursor.getFullYear(),
        cursor.getMonth() + 1,
        1
      )
    ) {
      const monthStart = new Date(
        cursor.getFullYear(),
        cursor.getMonth(),
        1
      );

      const monthEnd = endOfMonth(cursor);

      const monthTransactions = transactions.filter(
        (transaction) => {
          const transactionDate = parseDateOnly(transaction.date);

          return (
            transactionDate >= monthStart &&
            transactionDate <= monthEnd
          );
        }
      );

      months.push({
        key: `all-${cursor.getFullYear()}-${cursor.getMonth()}`,
        label: cursor.toLocaleDateString('en-NG', {
          month: 'short',
          year: '2-digit',
        }),
        income: getIncome(monthTransactions),
        expenses: getExpenses(monthTransactions),
      });
    }

    return months;
  }

  const { start, end } = getChartRange(
    period,
    getLagosCalendarDate()
  );

  if (period === 'this-year') {
    const startYear = start.getFullYear();
    const currentMonth = getLagosDateParts(now).month - 1;

    const days: CashFlowDay[] = [];

    for (let month = 0; month <= currentMonth; month++) {
      const bucketStart = new Date(startYear, month, 1);

      const bucketEnd =
        month === currentMonth
          ? end
          : endOfMonth(bucketStart);

      const bucketTransactions = transactions.filter(
        (transaction) => {
          const transactionDate = parseDateOnly(transaction.date);

          return (
            transactionDate >= bucketStart &&
            transactionDate <= bucketEnd
          );
        }
      );

      days.push({
        key: `year-${startYear}-${month}`,
        label: bucketStart.toLocaleDateString('en-NG', {
          month: 'short',
        }),
        income: getIncome(bucketTransactions),
        expenses: getExpenses(bucketTransactions),
      });
    }

    return days;
  }

  const startDate = startOfDay(start);
  const endDate = startOfDay(end);

  const totalDays =
    Math.floor(
      (endDate.getTime() - startDate.getTime()) /
        DAY_IN_MS
    ) + 1;

  const days: CashFlowDay[] = [];

  for (let index = 0; index < totalDays; index++) {
    const bucketStart = addDays(startDate, index);
    const dateString = formatDateOnly(bucketStart);

    const bucketTransactions = transactions.filter(
      (transaction) => transaction.date === dateString
    );

    let label = '';

    if (period === 'this-week') {
      label = bucketStart.toLocaleDateString('en-NG', {
        weekday: 'short',
      });
    } else {
      label = bucketStart.toLocaleDateString('en-NG', {
        day: 'numeric',
        month: 'short',
      });
    }

    days.push({
      key: `${dateString}-${index}`,
      label,
      income: getIncome(bucketTransactions),
      expenses: getExpenses(bucketTransactions),
    });
  }

  return days;
}

/*
|--------------------------------------------------------------------------
| Greeting
|--------------------------------------------------------------------------
*/

function getGreeting() {
  const hour = getLagosHour();

  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';

  return 'Good evening';
}

/*
|--------------------------------------------------------------------------
| Page
|--------------------------------------------------------------------------
*/

export default function OverviewPage() {
  const supabase = useMemo(() => createClient(), []);
  const { plan: currentPlan } = usePlanAccess();

  const [selectedPeriod, setSelectedPeriod] =
    useState<PeriodKey>('this-month');

  const [periodOpen, setPeriodOpen] = useState(false);
  const chartScrollRef = useRef<HTMLDivElement>(null);

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [previousTransactions, setPreviousTransactions] =
    useState<Transaction[]>([]);
  const [recentTransactions, setRecentTransactions] =
    useState<Transaction[]>([]);
  const [recentSales, setRecentSales] = useState<RecentSale[]>([]);

  const [cashVaults, setCashVaults] = useState<CashVault[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [previousSales, setPreviousSales] = useState<Sale[]>([]);

  const [allTimeTransactions, setAllTimeTransactions] =
    useState<Transaction[]>([]);
  const [allTimeSales, setAllTimeSales] = useState<Sale[]>([]);

  const [userName, setUserName] = useState('there');
  const [onboardingUserId, setOnboardingUserId] = useState<string | null>(null);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [overviewReviewed, setOverviewReviewed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const plan = PLAN_CONFIG[currentPlan];
  const period = PERIODS[selectedPeriod];

  /*
  |--------------------------------------------------------------------------
  | Load Overview Data
  |--------------------------------------------------------------------------
  */

  useEffect(() => {
    let mounted = true;
    let hadCachedData = false;

    function restoreSnapshot(snapshot: OverviewDataSnapshot) {
      setTransactions(snapshot.transactions);
      setPreviousTransactions(snapshot.previousTransactions);
      setRecentTransactions(snapshot.recentTransactions);
      setRecentSales(snapshot.recentSales);
      setCashVaults(snapshot.cashVaults);
      setProducts(snapshot.products);
      setSales(snapshot.sales);
      setPreviousSales(snapshot.previousSales);
      setAllTimeTransactions(snapshot.allTimeTransactions);
      setAllTimeSales(snapshot.allTimeSales);
    }

    async function loadOverview() {
      setLoading(true);
      setError(null);

      try {
        const {
          data: { session },
          error: authError,
        } = await supabase.auth.getSession();

        const user = session?.user ?? null;

        if (authError) throw authError;

        if (!user) {
          throw new Error(
            'Please sign in to see your business information.'
          );
        }

        /*
        |--------------------------------------------------------------------------
        | User / Plan
        |--------------------------------------------------------------------------
        */

        const metadata = user.user_metadata || {};

        const displayName = getUserDisplayName(
          metadata as Record<string, unknown>,
          user.email
        );

        if (mounted) {
          setUserName(displayName);
          setOnboardingUserId(user.id);
        }

        const cacheKey = `overview:${user.id}:${selectedPeriod}`;
        const cached = getDashboardCache<OverviewDataSnapshot>(cacheKey);
        if (cached) {
          hadCachedData = true;
          restoreSnapshot(cached.value);
          setLoading(false);

          if (isDashboardCacheFresh(cached)) return;
        } else {
          try {
            const savedSnapshot =
              await getUserOfflineSnapshot<OverviewDataSnapshot>(
                user.id,
                `overview:${selectedPeriod}`,
              );
            if (savedSnapshot) {
              hadCachedData = true;
              restoreSnapshot(savedSnapshot);
              setLoading(false);
            }
          } catch (cacheError) {
            console.error('Could not restore saved Overview data:', cacheError);
          }
        }

        /*
        |--------------------------------------------------------------------------
        | Current Period
        |--------------------------------------------------------------------------
        */

        const {
          start,
          end,
          previousStart,
          previousEnd,
        } = getPeriodRange(selectedPeriod);

        /*
        |--------------------------------------------------------------------------
        | Business
        |--------------------------------------------------------------------------
        */

        const {
          data: businesses,
          error: businessError,
        } = await supabase
          .from('businesses')
          .select(`
            id,
            owner_id,
            name,
            currency,
            is_active
          `)
          .eq('owner_id', user.id)
          .eq('is_active', true)
          .order('created_at', {
            ascending: true,
          });

        if (businessError) {
          console.error(
            'Failed to load business record:',
            businessError
          );
        }

        let activeBusiness =
          (businesses?.[0] ?? null) as Business | null;

        if (!activeBusiness) {
          const provisionResponse = await fetch(
            '/api/business/provision',
            {
              method: 'POST',
            }
          );

          const provisionData = await provisionResponse.json();

          if (!provisionResponse.ok) {
            console.error(
              'Could not create a business profile for the overview:',
              provisionData.error || 'Unknown error'
            );
          } else {
            activeBusiness = (
              provisionData.business ?? null
            ) as Business | null;
          }
        }

        /*
        |--------------------------------------------------------------------------
        | Transaction Select
        |--------------------------------------------------------------------------
        */

        const transactionSelect = `
          id,
          user_id,
          account_id,
          type,
          amount,
          category,
          description,
          date,
          created_at,
          status,
          currency,
          exchange_rate,
          amount_base,
          reference,
          notes,
          is_deleted,
          source
        `;

        /*
        |--------------------------------------------------------------------------
        | Current Transactions
        |--------------------------------------------------------------------------
        */

        let currentQuery = supabase
          .from('transactions')
          .select(transactionSelect)
          .eq('user_id', user.id)
          .eq('status', 'completed')
          .eq('is_deleted', false);

        if (selectedPeriod !== 'all') {
          currentQuery = currentQuery
            .gte('date', dateToISO(start))
            .lte('date', dateToISO(end));
        }

        currentQuery = currentQuery
          .order('date', {
            ascending: false,
          })
          .order('created_at', {
            ascending: false,
          });

        /*
        |--------------------------------------------------------------------------
        | Previous Transactions
        |--------------------------------------------------------------------------
        */

        let previousQuery = supabase
          .from('transactions')
          .select(transactionSelect)
          .eq('user_id', user.id)
          .eq('status', 'completed')
          .eq('is_deleted', false);

        if (previousStart && previousEnd) {
          previousQuery = previousQuery
            .gte('date', dateToISO(previousStart))
            .lte('date', dateToISO(previousEnd));

          previousQuery = previousQuery
            .order('date', {
              ascending: false,
            })
            .order('created_at', {
              ascending: false,
            });
        } else {
          previousQuery = previousQuery.eq(
            'id',
            '00000000-0000-0000-0000-000000000000'
          );
        }

        /*
        |--------------------------------------------------------------------------
        | Recent Transactions
        |--------------------------------------------------------------------------
        */

        let recentQuery = supabase
          .from('transactions')
          .select(transactionSelect)
          .eq('user_id', user.id)
          .eq('status', 'completed')
          .eq('is_deleted', false);

        recentQuery = recentQuery
          .order('date', {
            ascending: false,
          })
          .order('created_at', {
            ascending: false,
          })
          .limit(4);

        /*
        |--------------------------------------------------------------------------
        | Business Data
        |--------------------------------------------------------------------------
        */

        let cashVaultsResult:
          | {
              data: CashVault[] | null;
              error: Error | null;
            }
          | null = null;

        let productsResult:
          | {
              data: Product[] | null;
              error: Error | null;
            }
          | null = null;

        let salesResult:
          | {
              data: Sale[] | null;
              error: Error | null;
            }
          | null = null;

        let previousSalesResult:
          | {
              data: Sale[] | null;
              error: Error | null;
            }
          | null = null;

        let allTimeSalesResult:
          | {
              data: Sale[] | null;
              error: Error | null;
            }
          | null = null;
        const reversedSaleIds = new Set<string>();
        const correctedSaleTotals = new Map<string, number>();
        const correctedCreditSaleTotals = new Map<string, number>();

        if (activeBusiness) {
          const businessId = activeBusiness.id;

          const saleReversalsResponse = await supabase
            .from('sale_reversals')
            .select('original_sale_ids')
            .eq('business_id', businessId);
          if (saleReversalsResponse.error) throw saleReversalsResponse.error;
          for (const reversal of saleReversalsResponse.data ?? []) {
            for (const saleId of reversal.original_sale_ids ?? []) reversedSaleIds.add(String(saleId));
          }
          const transactionCorrectionsResponse = await supabase
            .from('transaction_reversals')
            .select('original_transaction_id, corrected_amount, correction_version')
            .eq('business_id', businessId)
            .order('correction_version', { ascending: true });
          if (transactionCorrectionsResponse.error) throw transactionCorrectionsResponse.error;
          for (const correction of transactionCorrectionsResponse.data ?? []) {
            correctedSaleTotals.set(String(correction.original_transaction_id), Number(correction.corrected_amount ?? 0));
          }
          const creditSaleCorrectionsResponse = await supabase
            .from('credit_sale_amount_corrections')
            .select('credit_sale_id, corrected_amount, correction_version')
            .eq('business_id', businessId)
            .order('correction_version', { ascending: true });
          if (creditSaleCorrectionsResponse.error) throw creditSaleCorrectionsResponse.error;
          for (const correction of creditSaleCorrectionsResponse.data ?? []) {
            correctedCreditSaleTotals.set(String(correction.credit_sale_id), Number(correction.corrected_amount ?? 0));
          }

          const cashVaultsResponse = await supabase
            .from('cash_vaults')
            .select(`
              id,
              business_id,
              name,
              currency,
              balance
            `)
            .eq('business_id', businessId);

          cashVaultsResult = cashVaultsResponse;
        }

        /*
        |--------------------------------------------------------------------------
        | Products and Period Sales
        |--------------------------------------------------------------------------
        */

        const salesQuery = (() => {
          let query = supabase
            .from('sales')
            .select(`
              id, product_id, transaction_id, credit_sale_id, quantity,
              unit_cost, unit_cost_currency, total_amount,
              currency, status, sale_date, created_at
            `)
            .eq('user_id', user.id)
            .eq('status', 'completed');

          if (selectedPeriod !== 'all') {
            query = query
              .gte('sale_date', dateToISO(start))
              .lte('sale_date', dateToISO(end));
          }

          return query;
        })();

        [productsResult, salesResult] = await Promise.all([
          supabase
            .from('products')
            .select(`
              id, name, current_stock, available_stock, is_active
            `)
            .eq('user_id', user.id),

          salesQuery,
        ]);

        /*
        |--------------------------------------------------------------------------
        | Previous Sales
        |--------------------------------------------------------------------------
        */

        if (previousStart && previousEnd) {
          previousSalesResult = await supabase
            .from('sales')
            .select(`
              id, product_id, transaction_id, credit_sale_id, quantity,
              unit_cost, unit_cost_currency, total_amount,
              currency, status, sale_date, created_at
            `)
            .eq('user_id', user.id)
            .eq('status', 'completed')
            .gte('sale_date', dateToISO(previousStart))
            .lte('sale_date', dateToISO(previousEnd));
        }

        /*
        |--------------------------------------------------------------------------
        | All-time Sales
        |--------------------------------------------------------------------------
        */

        allTimeSalesResult = await supabase
          .from('sales')
          .select(`
            id, product_id, transaction_id, credit_sale_id, quantity,
            unit_cost, unit_cost_currency, total_amount,
            currency, status, sale_date, created_at
          `)
          .eq('user_id', user.id)
          .eq('status', 'completed');

        /*
        |--------------------------------------------------------------------------
        | Run Requests
        |--------------------------------------------------------------------------
        */

        const [
          currentResult,
          previousResult,
          recentResult,
          recentSalesResult,
          allTimeTransactionsResult,
        ] = await Promise.all([
          currentQuery,
          previousQuery,
          recentQuery,
          supabase
            .from('sales')
            .select(`
              id, transaction_id, credit_sale_id, quantity, total_amount,
              currency, status, sale_date, created_at
            `)
            .eq('user_id', user.id)
            .eq('status', 'completed')
            .is('transaction_id', null)
            .order('created_at', {
              ascending: false,
            })
            .limit(4),
          supabase
            .from('transactions')
            .select(transactionSelect)
            .eq('user_id', user.id)
            .eq('status', 'completed')
            .eq('is_deleted', false),
        ]);

        if (currentResult.error) throw currentResult.error;
        if (previousResult.error) throw previousResult.error;
        if (recentResult.error) throw recentResult.error;
        if (recentSalesResult.error) throw recentSalesResult.error;

        if (allTimeTransactionsResult.error) {
          throw allTimeTransactionsResult.error;
        }

        if (cashVaultsResult?.error) {
          console.error(
            'Failed to load saved cash:',
            cashVaultsResult.error
          );
        }

        if (productsResult?.error) {
          console.error(
            'Failed to load products:',
            productsResult.error
          );
        }

        if (salesResult?.error) throw salesResult.error;
        if (previousSalesResult?.error) throw previousSalesResult.error;
        if (allTimeSalesResult?.error) throw allTimeSalesResult.error;

        if (!mounted) return;

        setTransactions(
          (currentResult.data ?? []) as Transaction[]
        );

        setPreviousTransactions(
          (previousResult.data ?? []) as Transaction[]
        );

        setRecentTransactions(
          (recentResult.data ?? []) as Transaction[]
        );

        const applySaleCorrections = <T extends Pick<Sale, 'id' | 'transaction_id' | 'credit_sale_id' | 'total_amount'>>(rows: T[]) => {
          const kept = rows.filter((sale) => !reversedSaleIds.has(String(sale.id)));
          const totals = new Map<string, number>();
          const correctionKey = (sale: Pick<Sale, 'transaction_id' | 'credit_sale_id'>) => {
            if (sale.credit_sale_id && correctedCreditSaleTotals.has(sale.credit_sale_id)) return `credit:${sale.credit_sale_id}`;
            if (!sale.credit_sale_id && sale.transaction_id && correctedSaleTotals.has(sale.transaction_id)) return `transaction:${sale.transaction_id}`;
            return null;
          };
          for (const sale of kept) {
            const key = correctionKey(sale);
            if (key) totals.set(key, (totals.get(key) ?? 0) + Number(sale.total_amount));
          }
          return kept
            .filter((sale) => {
              const key = correctionKey(sale);
              if (!key) return true;
              const target = key.startsWith('credit:')
                ? correctedCreditSaleTotals.get(key.slice(7))
                : correctedSaleTotals.get(key.slice(12));
              return (target ?? 1) > 0;
            })
            .map((sale) => {
              const key = correctionKey(sale);
              if (!key) return sale;
              const oldTotal = totals.get(key) ?? 0;
              const targetTotal = key.startsWith('credit:')
                ? correctedCreditSaleTotals.get(key.slice(7)) ?? 0
                : correctedSaleTotals.get(key.slice(12)) ?? 0;
              const ratio = oldTotal > 0 ? targetTotal / oldTotal : 0;
              return { ...sale, total_amount: Number(sale.total_amount) * ratio };
            });
        };

        const snapshot: OverviewDataSnapshot = {
          transactions: (currentResult.data ?? []) as Transaction[],
          previousTransactions: (previousResult.data ??
            []) as Transaction[],
          recentTransactions: (recentResult.data ?? []) as Transaction[],
          recentSales: applySaleCorrections(
            (recentSalesResult.data ?? []) as RecentSale[],
          ),
          cashVaults: cashVaultsResult?.data ?? [],
          products: productsResult?.data ?? [],
          sales: applySaleCorrections(salesResult?.data ?? []),
          previousSales: applySaleCorrections(
            previousSalesResult?.data ?? [],
          ),
          allTimeTransactions: (allTimeTransactionsResult.data ??
            []) as Transaction[],
          allTimeSales: applySaleCorrections(allTimeSalesResult?.data ?? []),
        };
        restoreSnapshot(snapshot);
        setDashboardCache(cacheKey, snapshot);
        void saveUserOfflineSnapshot(
          user.id,
          `overview:${selectedPeriod}`,
          snapshot,
        ).catch((cacheError) => {
          console.error('Could not save Overview data for fast startup:', cacheError);
        });
      } catch (loadError) {
        console.error(
          'Failed to load dashboard overview:',
          loadError
        );

        if (!mounted) return;

        setError(
          loadError instanceof Error
            ? loadError.message
            : 'We could not load your business information.'
        );

        if (!hadCachedData) {
          setTransactions([]);
          setPreviousTransactions([]);
          setRecentTransactions([]);
          setRecentSales([]);
          setCashVaults([]);
          setProducts([]);
          setSales([]);
          setPreviousSales([]);
          setAllTimeTransactions([]);
          setAllTimeSales([]);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    loadOverview();

    return () => {
      mounted = false;
    };
  }, [selectedPeriod, supabase]);

  /*
  |--------------------------------------------------------------------------
  | Onboarding Preferences
  |--------------------------------------------------------------------------
  */

  useEffect(() => {
    if (!onboardingUserId) return;

    try {
      setOnboardingDismissed(
        window.localStorage.getItem(
          `monietar-overview-onboarding-dismissed:${onboardingUserId}`
        ) === 'true'
      );

      setOverviewReviewed(
        window.localStorage.getItem(
          `monietar-overview-reviewed:${onboardingUserId}`
        ) === 'true'
      );
    } catch (storageError) {
      console.warn(
        'Could not restore onboarding preferences:',
        storageError
      );
    }
  }, [onboardingUserId]);

  /*
  |--------------------------------------------------------------------------
  | Money Calculations
  |--------------------------------------------------------------------------
  */

  const transactionsById = useMemo(
    () =>
      new Map<string, Transaction>(
        transactions.map(
          (transaction): [string, Transaction] => [
            transaction.id,
            transaction,
          ]
        )
      ),
    [transactions]
  );

  const allTimeTransactionsById = useMemo(
    () =>
      new Map<string, Transaction>(
        allTimeTransactions.map(
          (transaction): [string, Transaction] => [
            transaction.id,
            transaction,
          ]
        )
      ),
    [allTimeTransactions]
  );

  const transactionMoneyIn = getIncome(transactions);

  const standaloneSalesRevenue = sales.reduce(
    (total, sale) =>
      total + getSaleRevenueBase(sale, transactionsById),
    0
  );

  const moneyIn = transactionMoneyIn + standaloneSalesRevenue;
  const moneyOut = getExpenses(transactions);

  const cogs = getCostOfGoodsSold(
    sales,
    allTimeTransactionsById
  );

  const grossProfit = moneyIn - cogs;
  const netProfit = grossProfit - moneyOut;
  const netMovement = netProfit;

  const previousTransactionsById = new Map<string, Transaction>(
    previousTransactions.map(
      (transaction): [string, Transaction] => [
        transaction.id,
        transaction,
      ]
    )
  );

  const previousMoneyIn =
    getIncome(previousTransactions) +
    previousSales.reduce(
      (total, sale) =>
        total + getSaleRevenueBase(sale, previousTransactionsById),
      0
    );

  const previousMoneyOut = getExpenses(previousTransactions);

  const previousCogs = getCostOfGoodsSold(
    previousSales,
    allTimeTransactionsById
  );

  const previousNetProfit =
    previousMoneyIn - previousCogs - previousMoneyOut;

  const revenue = moneyIn;
  const profit = netProfit;
  const totalExpenses = moneyOut + cogs;
  const previousTotalExpenses = previousMoneyOut + previousCogs;

  const revenueChange =
    selectedPeriod === 'all'
      ? null
      : calculateChange(revenue, previousMoneyIn);

  const profitChange =
    selectedPeriod === 'all'
      ? null
      : calculateChange(profit, previousNetProfit);

  const expensesChange =
    selectedPeriod === 'all'
      ? null
      : calculateChange(totalExpenses, previousTotalExpenses);

  const unconvertedXofCount = allTimeTransactions.filter(
    (transaction) =>
      (transaction.currency || '').toUpperCase() === 'XOF' &&
      !hasValidXofConversion(transaction)
  ).length;

  const unconvertedXofSalesCount = allTimeSales.filter(
    (sale) =>
      (sale.currency || '').toUpperCase() === 'XOF' &&
      (!sale.transaction_id ||
        !allTimeTransactionsById.has(sale.transaction_id))
  ).length;

  const missingCostSnapshotSalesCount = allTimeSales.filter(
    (sale) =>
      sale.product_id &&
      sale.unit_cost === null
  ).length;

  /*
  |--------------------------------------------------------------------------
  | Business Cash Position
  |--------------------------------------------------------------------------
  */

  const businessCashPosition = useMemo(() => {
    const transactionMovement =
      getIncome(allTimeTransactions) -
      getExpenses(allTimeTransactions);

    const unlinkedSales = allTimeSales.reduce(
      (total, sale) =>
        total + getSaleRevenueBase(sale, allTimeTransactionsById),
      0
    );

    return transactionMovement + unlinkedSales;
  }, [
    allTimeTransactions,
    allTimeSales,
    allTimeTransactionsById,
  ]);

  const displayCurrency = '₦';

  const cashVaultBalance = cashVaults
    .slice(0, plan.cashVaultLimit)
    .filter(
      (vault) =>
        (vault.currency || 'NGN').toUpperCase() === 'NGN'
    )
    .reduce(
      (total, vault) => total + toNumber(vault.balance),
      0
    );

  const visibleCashVaultCount =
    plan.cashVaultLimit === Infinity
      ? cashVaults.length
      : Math.min(cashVaults.length, plan.cashVaultLimit);

  /*
  |--------------------------------------------------------------------------
  | Business Snapshot
  |--------------------------------------------------------------------------
  */

  const salesCount = sales.length;

  const activeProductCount = products.filter(
    (product) => product.is_active !== false
  ).length;

  const lowStockCount = products.filter((product) => {
    if (product.is_active === false) return false;

    const available =
      product.available_stock ??
      product.current_stock ??
      0;

    return available <= 0;
  }).length;

  /*
  |--------------------------------------------------------------------------
  | Money In and Out Chart
  |--------------------------------------------------------------------------
  */

  const chartTransactions = useMemo<Transaction[]>(
    () => [
      ...transactions,
      ...sales
        .filter(
          (sale) =>
            !(
              sale.transaction_id &&
              transactionsById.has(sale.transaction_id)
            ) &&
            (sale.currency || 'NGN').toUpperCase() === 'NGN'
        )
        .map((sale) => ({
          id: `sale-${sale.id}`,
          user_id: '',
          account_id: null,
          type: 'income',
          amount: sale.total_amount,
          category: 'Sale',
          description: 'Recorded sale',
          date: sale.sale_date,
          created_at: sale.created_at,
          status: 'completed',
          currency: 'NGN',
          exchange_rate: 1,
          amount_base: sale.total_amount,
          reference: null,
          notes: null,
          is_deleted: false,
          source: 'sales',
        })),
    ],
    [transactions, sales, transactionsById]
  );

  const recentMoneyActivity = useMemo(() => {
    const standaloneSaleTransactions = recentSales.map(
      (sale): Transaction => ({
        id: `standalone-sale-${sale.id}`,
        user_id: '',
        account_id: null,
        type: 'income',
        amount: sale.total_amount,
        category: 'Sales',
        description: 'Standalone sale',
        date: sale.sale_date,
        created_at: sale.created_at,
        status: sale.status,
        currency: sale.currency || 'NGN',
        exchange_rate:
          (sale.currency || 'NGN').toUpperCase() === 'NGN'
            ? 1
            : null,
        amount_base:
          (sale.currency || 'NGN').toUpperCase() === 'NGN'
            ? sale.total_amount
            : null,
        reference: null,
        notes: null,
        is_deleted: false,
        source: 'sales',
      })
    );

    return [...recentTransactions, ...standaloneSaleTransactions]
      .sort((left, right) => {
        const leftTime = new Date(
          left.created_at || left.date
        ).getTime();

        const rightTime = new Date(
          right.created_at || right.date
        ).getTime();

        return (
          (Number.isNaN(rightTime) ? 0 : rightTime) -
          (Number.isNaN(leftTime) ? 0 : leftTime)
        );
      })
      .slice(0, 4);
  }, [recentSales, recentTransactions]);

  const cashFlow = useMemo(
    () => getChartDays(selectedPeriod, chartTransactions),
    [selectedPeriod, chartTransactions]
  );

  const areaChartData = loading
    ? Array.from({ length: 7 }, (_, index) => ({
        key: `loading-${index}`,
        label: '',
        income: 25 + ((index * 19) % 55),
        expenses: 15 + ((index * 13) % 40),
      }))
    : cashFlow;

  const chartMaximum = Math.max(
    0,
    ...areaChartData.flatMap((day) => [
      day.income,
      day.expenses,
    ])
  );

  const yAxisMaximum = chartMaximum > 0 ? chartMaximum : 1;

  const yAxisTicks = [
    yAxisMaximum,
    yAxisMaximum * 0.75,
    yAxisMaximum * 0.5,
    yAxisMaximum * 0.25,
    0,
  ];

  const formatAxisValue = (value: number) =>
    `₦${Intl.NumberFormat('en-NG', {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value)}`;

  useEffect(() => {
    if (loading) return;

    const frame = window.requestAnimationFrame(() => {
      const scrollContainer = chartScrollRef.current;

      if (scrollContainer) {
        scrollContainer.scrollLeft = scrollContainer.scrollWidth;
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, [cashFlow, loading]);

  /*
  |--------------------------------------------------------------------------
  | Transaction Counts
  |--------------------------------------------------------------------------
  */

  const transactionCount = transactions.length;
  const recentActivityCount = recentMoneyActivity.length;

  /*
  |--------------------------------------------------------------------------
  | Monietar's Advice
  |--------------------------------------------------------------------------
  */

  let insightTitle =
    'Add sales and spending to see how your business is doing.';

  const overviewName = userName;

  let insightDescription =
    'As you add sales and spending, you will see where your money comes from and where it goes.';

  if (!loading) {
    if (transactions.length > 0 || sales.length > 0) {
      if (netProfit > 0) {
        insightTitle =
          'You have money left after paying for products and other bills.';

        insightDescription =
          'More money came in than went out on products and other costs during this period.';
      } else if (netProfit < 0) {
        insightTitle =
          'You spent more than you received during this period.';

        insightDescription =
          'Review your sales and what you spent on products and other bills.';
      } else {
        insightTitle =
          'The money you received and spent was equal this period.';

        insightDescription =
          'Keep adding sales and spending to get a clearer picture of your money.';
      }
    }
  }

  const hasAnyMoneyRecord =
    allTimeTransactions.length > 0 || allTimeSales.length > 0;

  const hasImportedStatement = allTimeTransactions.some(
    (transaction) => transaction.source === 'statement_import'
  );

  const onboardingTasks = [
    {
      id: 'first-record',
      title: 'Add your first money record',
      description:
        'Record income or an expense to start building your business history.',
      href: '/dashboard/transactions?addTransaction=1',
      action: 'Add a record',
      complete: hasAnyMoneyRecord,
    },
    {
      id: 'statement',
      title: 'Import a bank statement',
      description:
        'Bring an existing statement into Monietar to build a fuller picture.',
      href: '/dashboard/transactions',
      action: 'Go to transactions',
      complete: hasImportedStatement,
    },
    {
      id: 'cash-vault',
      title: 'Set up your Cash Vault',
      description:
        'Create a digital record of physical cash your business keeps aside, so you can track how much is held and where it is kept.',
      href: '/dashboard/cash-vault',
      action: 'Set up Cash Vault',
      complete: cashVaults.length > 0,
    },
    {
      id: 'review',
      title: 'Review your financial overview',
      description:
        'Get familiar with income, expenses, net profit and cash position.',
      action: 'Mark as reviewed',
      complete: overviewReviewed,
    },
  ];

  const completedOnboardingTasks = onboardingTasks.filter(
    (task) => task.complete
  ).length;

  const showOnboarding =
    !loading &&
    !error &&
    !onboardingDismissed &&
    completedOnboardingTasks < onboardingTasks.length;

  function dismissOnboarding() {
    setOnboardingDismissed(true);

    if (!onboardingUserId) return;

    try {
      window.localStorage.setItem(
        `monietar-overview-onboarding-dismissed:${onboardingUserId}`,
        'true'
      );
    } catch (storageError) {
      console.warn(
        'Could not save onboarding preference:',
        storageError
      );
    }
  }

  function markOverviewReviewed() {
    setOverviewReviewed(true);

    if (!onboardingUserId) return;

    try {
      window.localStorage.setItem(
        `monietar-overview-reviewed:${onboardingUserId}`,
        'true'
      );
    } catch (storageError) {
      console.warn(
        'Could not save onboarding progress:',
        storageError
      );
    }
  }

  /*
  |--------------------------------------------------------------------------
  | Render
  |--------------------------------------------------------------------------
  */

  return (
    <main className="min-h-full bg-[#f1f1f1] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="mx-auto max-w-[1500px]">

        {/* Page Introduction */}

        <section className="mb-7 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-gray-400">
              Your business
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl">
                {getGreeting()}, {overviewName}.
              </h2>

              <span className="border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.08em] text-emerald-900">
                {plan.name}
              </span>
            </div>

            <p className="mt-2 max-w-xl text-sm leading-6 text-gray-500">
              Here is a look at the money coming into your business and what you spend.
            </p>
          </div>

          {/* Period selector */}

          <div className="relative">
            <button
              type="button"
              onClick={() => setPeriodOpen((open) => !open)}
              className="
                flex h-10 w-fit items-center gap-2
                border border-gray-200
                bg-white
                px-3
                text-sm text-gray-700
                transition-colors
                hover:bg-gray-50
              "
              aria-expanded={periodOpen}
              aria-haspopup="listbox"
            >
              <CalendarDays size={16} strokeWidth={1.7} />

              <span>{period.label}</span>

              <ChevronDown
                size={15}
                strokeWidth={1.7}
                className={`text-gray-400 transition-transform ${
                  periodOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {periodOpen && (
              <div
                className="
                  absolute right-0 z-30 mt-2
                  w-44
                  border border-gray-200
                  bg-white
                  py-1
                  shadow-sm
                "
                role="listbox"
              >
                {(
                  Object.entries(PERIODS) as [
                    PeriodKey,
                    (typeof PERIODS)[PeriodKey]
                  ][]
                ).map(([key, option]) => (
                  <button
                    key={key}
                    type="button"
                    role="option"
                    aria-selected={selectedPeriod === key}
                    onClick={() => {
                      setSelectedPeriod(key);
                      setPeriodOpen(false);
                    }}
                    className={`flex w-full items-center justify-between px-3 py-2.5 text-left text-sm transition-colors ${
                      selectedPeriod === key
                        ? 'bg-emerald-50 text-emerald-900'
                        : 'text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    <span>{option.label}</span>

                    {selectedPeriod === key && (
                      <span className="h-1.5 w-1.5 bg-emerald-900" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Error */}

        {error && (
          <section className="mb-6 border border-red-200 bg-red-50 px-5 py-4">
            <div className="flex items-start gap-3">
              <CircleAlert
                size={17}
                className="mt-0.5 shrink-0 text-red-600"
              />

              <div>
                <p className="text-sm font-medium text-red-900">
                  We couldn&apos;t load your business information.
                </p>

                <p className="mt-1 text-xs leading-5 text-red-700">
                  {error}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Getting Started */}

        {showOnboarding && (
          <section className="mb-6 border border-gray-200 bg-white">
            <div className="flex flex-col gap-4 border-b border-gray-100 px-5 py-5 sm:flex-row sm:items-start sm:justify-between sm:px-6">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-800">
                  Getting started
                </p>

                <h3 className="mt-1 text-lg font-semibold text-gray-900">
                  Set up your Monietar workspace
                </h3>

                <p className="mt-1 max-w-2xl text-xs leading-5 text-gray-500">
                  Complete these steps to build a useful financial picture of your business. Progress updates from your records.
                </p>
              </div>

              <button
                type="button"
                onClick={dismissOnboarding}
                className="inline-flex shrink-0 items-center gap-1.5 self-start text-xs text-gray-400 transition-colors hover:text-gray-700"
                aria-label="Dismiss getting started checklist"
              >
                Dismiss <X size={14} />
              </button>
            </div>

            <div className="px-5 py-4 sm:px-6">
              <div className="mb-4 flex items-center justify-between">
                <p className="text-xs font-medium text-gray-700">
                  Your setup progress
                </p>

                <p className="text-xs font-semibold text-emerald-900">
                  {completedOnboardingTasks} of {onboardingTasks.length} complete
                </p>
              </div>

              <div className="mb-5 h-1.5 overflow-hidden bg-gray-100">
                <div
                  className="h-full bg-emerald-800 transition-all"
                  style={{
                    width: `${
                      (completedOnboardingTasks /
                        onboardingTasks.length) *
                      100
                    }%`,
                  }}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {onboardingTasks.map((task, index) => (
                  <div
                    key={task.id}
                    className={`flex items-start gap-3 border p-4 ${
                      task.complete
                        ? 'border-emerald-100 bg-emerald-50/50'
                        : 'border-gray-100'
                    }`}
                  >
                    <div className="mt-0.5 shrink-0 text-emerald-800">
                      {task.complete ? (
                        <CheckCircle2
                          size={17}
                          strokeWidth={1.8}
                        />
                      ) : (
                        <span className="flex h-[17px] w-[17px] items-center justify-center border border-gray-300 text-[9px] text-gray-500">
                          {index + 1}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-xs font-semibold ${
                          task.complete
                            ? 'text-emerald-900'
                            : 'text-gray-900'
                        }`}
                      >
                        {task.title}
                      </p>

                      <p className="mt-1 text-[11px] leading-5 text-gray-500">
                        {task.description}
                      </p>

                      {!task.complete &&
                        (task.href ? (
                          <Link
                            href={task.href}
                            className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-900 hover:underline"
                          >
                            {task.action}
                            <ArrowRight size={11} />
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={markOverviewReviewed}
                            className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-900 hover:underline"
                          >
                            {task.action}
                            <ArrowRight size={11} />
                          </button>
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Money Summary */}

        <section className="grid grid-cols-1 gap-px overflow-hidden border border-gray-200 bg-gray-200 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Total Income"
            value={
              loading
                ? '—'
                : formatCurrency(revenue, displayCurrency)
            }
            change={revenueChange}
            description="Recorded business income during this period"
            icon={ArrowDownRight}
          />

          <MetricCard
            label="Total Expenses"
            value={
              loading
                ? '—'
                : formatCurrency(totalExpenses, displayCurrency)
            }
            change={expensesChange}
            description="Operating expenses and recorded product costs"
            icon={ArrowUpRight}
          />

          <MetricCard
            label="Net Profit"
            value={
              loading
                ? '—'
                : formatCurrency(netProfit, displayCurrency)
            }
            change={profitChange}
            description="Income after product costs and other expenses"
            icon={Wallet}
          />

          <MetricCard
            label="Business Cash Position"
            value={
              loading
                ? '—'
                : formatCurrency(businessCashPosition, displayCurrency)
            }
            change={null}
            description="All-time money received minus all-time spending"
            icon={Zap}
          />
        </section>

        {(unconvertedXofCount > 0 ||
          unconvertedXofSalesCount > 0) && (
          <p className="mt-3 border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-800">
            {unconvertedXofCount + unconvertedXofSalesCount}{' '}
            record
            {unconvertedXofCount + unconvertedXofSalesCount === 1
              ? ''
              : 's'}{' '}
            in CFA francs{' '}
            {unconvertedXofCount + unconvertedXofSalesCount === 1
              ? 'does'
              : 'do'}{' '}
            not have a reliable exchange rate. We leave{' '}
            {unconvertedXofCount + unconvertedXofSalesCount === 1
              ? 'it'
              : 'them'}{' '}
            out of naira totals.
          </p>
        )}

        {missingCostSnapshotSalesCount > 0 && (
          <p className="mt-3 border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-800">
            {missingCostSnapshotSalesCount}{' '}
            older sale
            {missingCostSnapshotSalesCount === 1
              ? ' has'
              : 's have'}{' '}
            no saved product cost. We leave those costs out of profit totals instead of guessing from today&apos;s product price.
          </p>
        )}

        {/* Main Content */}

        <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.8fr)]">

          {/* Money In and Out */}

          <section className="border border-gray-200 bg-white">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-5 sm:px-6">
              <div>
                <p className="text-sm font-semibold text-gray-900">
                  Money Received and Spent
                </p>

                <p className="mt-1 text-xs text-gray-400">
                  See how much money came in and how much went out
                </p>
              </div>

              <Link
                href="/dashboard/reports"
                className="flex items-center gap-1.5 text-xs font-medium text-emerald-900 hover:underline"
              >
                See report
                <ArrowRight size={13} strokeWidth={1.8} />
              </Link>
            </div>

            <div className="p-5 sm:p-6">

              {/* Summary */}

              <div className="mb-7 grid grid-cols-2 gap-6 sm:grid-cols-3">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.12em] text-gray-400">
                    Received
                  </p>

                  <p className="mt-1 text-lg font-semibold text-gray-900">
                    {loading
                      ? '—'
                      : formatCurrency(moneyIn, displayCurrency)}
                  </p>
                </div>

                <div>
                  <p className="text-[10px] uppercase tracking-[0.12em] text-gray-400">
                    Spent
                  </p>

                  <p className="mt-1 text-lg font-semibold text-gray-900">
                    {loading
                      ? '—'
                      : formatCurrency(moneyOut, displayCurrency)}
                  </p>
                </div>

                <div className="col-span-2 sm:col-span-1">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-gray-400">
                    Cash Left
                  </p>

                  <p
                    className={`mt-1 text-lg font-semibold ${
                      netMovement >= 0
                        ? 'text-emerald-900'
                        : 'text-red-600'
                    }`}
                  >
                    {loading
                      ? '—'
                      : `${
                          netMovement >= 0 ? '+' : ''
                        }${formatCurrency(
                          netMovement,
                          displayCurrency
                        )}`}
                  </p>
                </div>
              </div>

              {/* Empty state */}

              {!loading &&
                !error &&
                transactions.length === 0 &&
                sales.length === 0 && (
                  <div className="flex min-h-[230px] flex-col items-center justify-center border border-dashed border-gray-200 px-6 text-center">
                    <div className="flex h-10 w-10 items-center justify-center bg-gray-50 text-gray-400">
                      <BarChart3 size={18} strokeWidth={1.7} />
                    </div>

                    <p className="mt-3 text-sm font-medium text-gray-700">
                      Nothing has been added for this period
                    </p>

                    <p className="mt-1 max-w-sm text-xs leading-5 text-gray-400">
                      Add your first sale, expense or other money record to see it here.
                    </p>

                    <Link
                      href="/dashboard/transactions?addTransaction=1"
                      className="mt-4 inline-flex items-center gap-2 bg-emerald-900 px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-emerald-800"
                    >
                      <Plus size={13} strokeWidth={1.8} />
                      Add a record
                    </Link>
                  </div>
                )}

              {/* Chart */}

              {(loading ||
                transactions.length > 0 ||
                sales.length > 0) && (
                <div
                  className="flex min-w-0"
                  role="group"
                  aria-label="Money received and spent chart"
                >
                  {/* Fixed Y-axis */}

                  <div
                    className="h-[270px] w-[58px] shrink-0"
                    aria-hidden="true"
                  >
                    <div className="flex h-full flex-col justify-between pb-[25px] pt-2">
                      {yAxisTicks.map((tick, index) => (
                        <span
                          key={index}
                          className="pr-2 text-right text-[9px] text-gray-400"
                        >
                          {loading ? '' : formatAxisValue(tick)}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Horizontally scrollable chart only */}

                  <div
                    ref={chartScrollRef}
                    className="min-w-0 flex-1 overflow-x-auto"
                    role="region"
                    aria-label="Chart data. Scroll horizontally to view other dates."
                    tabIndex={0}
                  >
                    <div
                      className="h-[270px]"
                      style={{
                        width: `${Math.max(
                          360,
                          areaChartData.length * 52
                        )}px`,
                      }}
                    >
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart
                          data={areaChartData}
                          margin={{
                            top: 8,
                            right: 24,
                            left: 0,
                            bottom: 0,
                          }}
                        >
                          <defs>
                            <linearGradient
                              id="overview-income-fill"
                              x1="0"
                              y1="0"
                              x2="0"
                              y2="1"
                            >
                              <stop
                                offset="5%"
                                stopColor="#16A34A"
                                stopOpacity={0.25}
                              />
                              <stop
                                offset="95%"
                                stopColor="#16A34A"
                                stopOpacity={0.02}
                              />
                            </linearGradient>

                            <linearGradient
                              id="overview-expenses-fill"
                              x1="0"
                              y1="0"
                              x2="0"
                              y2="1"
                            >
                              <stop
                                offset="5%"
                                stopColor="#DC2626"
                                stopOpacity={0.2}
                              />
                              <stop
                                offset="95%"
                                stopColor="#DC2626"
                                stopOpacity={0.02}
                              />
                            </linearGradient>
                          </defs>

                          <CartesianGrid
                            vertical={false}
                            stroke="#E5E7EB"
                            strokeDasharray="3 3"
                          />

                          <XAxis
                            dataKey="label"
                            hide={loading}
                            interval={0}
                            axisLine={false}
                            tickLine={false}
                            tick={{
                              fill: '#6B7280',
                              fontSize: 10,
                            }}
                            tickMargin={8}
                          />

                          {/* Y-axis scale is kept inside the chart, but its labels are rendered outside the scroll area. */}

                          <YAxis
                            hide
                            width={0}
                            domain={[0, yAxisMaximum]}
                            ticks={yAxisTicks}
                          />

                          <Tooltip
                            cursor={{
                              stroke: '#CBD5E1',
                              strokeDasharray: '4 4',
                            }}
                            content={({ active, label }) => {
                              if (!active || loading) return null;

                              const day = cashFlow.find(
                                (item) => item.label === label
                              );

                              if (!day) return null;

                              const cashLeft =
                                day.income - day.expenses;

                              return (
                                <div className="w-44 border border-gray-200 bg-white p-3 shadow-lg">
                                  <p className="mb-2 text-xs font-medium text-gray-700">
                                    {day.label}
                                  </p>

                                  <div className="space-y-1.5">
                                    <div className="flex items-center justify-between gap-3">
                                      <span className="text-[10px] text-gray-500">
                                        Received
                                      </span>

                                      <span className="text-[10px] font-semibold text-gray-900">
                                        {formatCurrency(
                                          day.income,
                                          displayCurrency
                                        )}
                                      </span>
                                    </div>

                                    <div className="flex items-center justify-between gap-3">
                                      <span className="text-[10px] text-gray-500">
                                        Spent
                                      </span>

                                      <span className="text-[10px] font-semibold text-gray-900">
                                        {formatCurrency(
                                          day.expenses,
                                          displayCurrency
                                        )}
                                      </span>
                                    </div>

                                    <div className="flex items-center justify-between border-t border-gray-100 pt-2">
                                      <span className="text-[10px] text-gray-400">
                                        Cash left
                                      </span>

                                      <span
                                        className={`text-[10px] font-semibold ${
                                          cashLeft >= 0
                                            ? 'text-emerald-900'
                                            : 'text-red-600'
                                        }`}
                                      >
                                        {cashLeft >= 0 ? '+' : '-'}
                                        {formatCurrency(
                                          Math.abs(cashLeft),
                                          displayCurrency
                                        )}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            }}
                          />

                          <Area
                            type="linear"
                            dataKey="income"
                            name="Received"
                            stroke={loading ? '#E5E7EB' : '#16A34A'}
                            strokeWidth={2}
                            fill={
                              loading
                                ? '#F3F4F6'
                                : 'url(#overview-income-fill)'
                            }
                            dot={
                              !loading && areaChartData.length <= 16
                                ? {
                                    r: 2,
                                    fill: '#16A34A',
                                    strokeWidth: 0,
                                  }
                                : false
                            }
                            activeDot={{ r: 4 }}
                            isAnimationActive={!loading}
                          />

                          <Area
                            type="linear"
                            dataKey="expenses"
                            name="Spent"
                            stroke={loading ? '#E5E7EB' : '#DC2626'}
                            strokeWidth={2}
                            fill={
                              loading
                                ? '#F3F4F6'
                                : 'url(#overview-expenses-fill)'
                            }
                            dot={
                              !loading && areaChartData.length <= 16
                                ? {
                                    r: 2,
                                    fill: '#DC2626',
                                    strokeWidth: 0,
                                  }
                                : false
                            }
                            activeDot={{ r: 4 }}
                            isAnimationActive={!loading}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              )}

              {/* Legend */}

              <div className="mt-5 flex items-center gap-5 border-t border-gray-100 pt-4">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 bg-green-600" />

                  <span className="text-[10px] text-gray-400">
                    Received
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 bg-red-600" />

                  <span className="text-[10px] text-gray-400">
                    Spent
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Monietar's Advice */}

          <section className="border border-gray-200 bg-emerald-900 text-white">
            <div className="border-b border-white/10 px-5 py-5 sm:px-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold">
                    Monietar&apos;s Advice
                  </p>

                  <p className="mt-1 text-xs text-emerald-200">
                    A simple look at how your money is doing
                  </p>
                </div>

                <div className="flex h-9 w-9 items-center justify-center border border-white/10 bg-white/5">
                  <Zap size={17} strokeWidth={1.7} />
                </div>
              </div>
            </div>

            <div className="p-5 sm:p-6">
              {loading ? (
                <>
                  <div className="h-5 w-4/5 animate-pulse bg-white/10" />

                  <div className="mt-3 h-5 w-3/5 animate-pulse bg-white/10" />

                  <div className="mt-6 space-y-2">
                    <div className="h-3 w-full animate-pulse bg-white/10" />
                    <div className="h-3 w-11/12 animate-pulse bg-white/10" />
                    <div className="h-3 w-4/5 animate-pulse bg-white/10" />
                  </div>
                </>
              ) : (
                <>
                  <p className="text-lg font-medium leading-7">
                    {insightTitle}
                  </p>

                  <p className="mt-4 text-sm leading-6 text-emerald-100">
                    {insightDescription}
                  </p>
                </>
              )}

              <div className="mt-7 border-t border-white/10 pt-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-emerald-200">
                    Profit this period
                  </span>

                  <span
                    className={`text-sm font-semibold ${
                      netMovement >= 0
                        ? 'text-white'
                        : 'text-red-200'
                    }`}
                  >
                    {loading
                      ? '—'
                      : `${
                          netMovement >= 0 ? '+' : '-'
                        }${formatCurrency(
                          Math.abs(netMovement),
                          displayCurrency
                        )}`}
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Lower Content */}

        <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">

          {/* Recent Money Activity */}

          <section className="border border-gray-200 bg-white">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-5 sm:px-6">
              <div>
                <p className="text-sm font-semibold text-gray-900">
                  Recent money activity
                </p>

                <p className="mt-1 text-xs text-gray-400">
                  The latest money you received or spent
                </p>
              </div>

              <div className="flex items-center gap-4">
                <Link
                  href="/dashboard/sales"
                  className="flex items-center gap-1.5 text-xs font-medium text-emerald-900 hover:underline"
                >
                  See sales
                  <ArrowRight size={13} strokeWidth={1.8} />
                </Link>

                <Link
                  href="/dashboard/transactions"
                  className="flex items-center gap-1.5 text-xs font-medium text-emerald-900 hover:underline"
                >
                  See money entries
                  <ArrowRight size={13} strokeWidth={1.8} />
                </Link>
              </div>
            </div>

            {loading ? (
              <div className="divide-y divide-gray-100">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="h-9 w-9 shrink-0 animate-pulse bg-gray-100" />

                      <div className="min-w-0">
                        <div className="h-3 w-28 animate-pulse bg-gray-100" />
                        <div className="mt-2 h-2 w-20 animate-pulse bg-gray-100" />
                      </div>
                    </div>

                    <div className="shrink-0">
                      <div className="h-3 w-20 animate-pulse bg-gray-100" />
                      <div className="mt-2 ml-auto h-2 w-14 animate-pulse bg-gray-100" />
                    </div>
                  </div>
                ))}
              </div>
            ) : recentActivityCount === 0 ? (
              <div className="px-6 py-12 text-center">
                <div className="mx-auto flex h-10 w-10 items-center justify-center bg-gray-50 text-gray-400">
                  <Receipt size={18} strokeWidth={1.7} />
                </div>

                <p className="mt-3 text-sm font-medium text-gray-700">
                  No money activity yet
                </p>

                <p className="mt-1 text-xs leading-5 text-gray-400">
                  Your latest sales, spending and other money records will appear here.
                </p>

                <Link
                  href="/dashboard/transactions?addTransaction=1"
                  className="mt-4 inline-flex items-center gap-2 border border-gray-200 px-4 py-2.5 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50"
                >
                  <Plus size={13} strokeWidth={1.8} />
                  Add money activity
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {recentMoneyActivity.map((transaction) => {
                  const amount = getTransactionAmount(transaction);

                  const isUnconvertedXof =
                    (transaction.currency || '').toUpperCase() === 'XOF' &&
                    !hasValidXofConversion(transaction);

                  const recentAmount = isUnconvertedXof
                    ? toNumber(transaction.amount)
                    : amount;

                  const recentCurrency = isUnconvertedXof
                    ? 'XOF'
                    : displayCurrency;

                  const isIncome = transaction.type === 'income';

                  return (
                    <div
                      key={transaction.id}
                      className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center ${
                            isIncome
                              ? 'bg-emerald-50 text-emerald-900'
                              : 'bg-gray-100 text-gray-500'
                          }`}
                        >
                          {isIncome ? (
                            <ArrowDownRight
                              size={16}
                              strokeWidth={1.7}
                            />
                          ) : (
                            <ArrowUpRight
                              size={16}
                              strokeWidth={1.7}
                            />
                          )}
                        </div>

                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-gray-900">
                            {transaction.description?.trim() ||
                              transaction.category ||
                              'Money activity'}
                          </p>

                          <div className="mt-1 flex items-center gap-2">
                            <span className="text-[10px] text-gray-400">
                              {transaction.category}
                            </span>

                            <span className="h-0.5 w-0.5 rounded-full bg-gray-300" />

                            <span className="text-[10px] text-gray-400">
                              {transaction.currency || 'NGN'}
                            </span>

                            <span className="h-0.5 w-0.5 rounded-full bg-gray-300" />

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
                        <p
                          className={`text-sm font-semibold ${
                            isIncome
                              ? 'text-emerald-900'
                              : 'text-gray-900'
                          }`}
                        >
                          {isIncome ? '+' : '-'}
                          {formatCurrency(
                            recentAmount,
                            recentCurrency
                          )}
                        </p>

                        <p className="mt-1 text-[10px] text-gray-400">
                          {formatTransactionDate(
                            transaction.date,
                            transaction.created_at
                          )}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Business at a Glance */}

          <section className="border border-gray-200 bg-white">
            <div className="border-b border-gray-200 px-5 py-5 sm:px-6">
              <p className="text-sm font-semibold text-gray-900">
                Your business summary
              </p>

              <p className="mt-1 text-xs text-gray-400">
                A quick look at what you have added
              </p>
            </div>

            <div className="divide-y divide-gray-100">
              <SnapshotRow
                icon={Receipt}
                label="Money Records"
                value={
                  loading
                    ? 'Loading...'
                    : `${transactionCount} added`
                }
                detail="This period"
              />

              <SnapshotRow
                icon={Receipt}
                label="Sales"
                value={
                  loading
                    ? 'Loading...'
                    : `${salesCount} added`
                }
                detail={
                  salesCount > 0
                    ? 'This period'
                    : 'No sales yet'
                }
                href="/dashboard/sales"
              />

              <SnapshotRow
                icon={Package}
                label="Products"
                value={
                  loading
                    ? 'Loading...'
                    : `${activeProductCount} available`
                }
                detail={
                  lowStockCount > 0
                    ? `${lowStockCount} need more`
                    : 'See products'
                }
                href="/dashboard/inventory"
                warning={lowStockCount > 0}
              />

              <SnapshotRow
                icon={Wallet}
                label="Physical Cash At Hand"
                value={
                  loading
                    ? 'Loading...'
                    : `${visibleCashVaultCount} ${
                        visibleCashVaultCount === 1
                          ? 'place'
                          : 'places'
                      }`
                }
                detail={
                  visibleCashVaultCount > 0
                    ? formatCurrency(
                        cashVaultBalance,
                        displayCurrency
                      )
                    : 'Track physical cash'
                }
                href="/dashboard/cash-vault"
              />
            </div>

            <div className="border-t border-gray-200 p-4">
              <Link
                href="/dashboard/transactions?addTransaction=1"
                className="flex w-full items-center justify-center gap-2 border border-gray-200 bg-white px-4 py-2.5 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50"
              >
                <Plus size={14} strokeWidth={1.8} />
                Add a money record
              </Link>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

/*
|--------------------------------------------------------------------------
| Metric Card
|--------------------------------------------------------------------------
*/

function MetricCard({
  label,
  value,
  change,
  description,
  icon: Icon,
}: {
  label: string;
  value: string;
  change: number | null;
  description: string;
  icon: LucideIcon;
}) {
  return (
    <div className="bg-white p-5 sm:p-6">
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
        <p className="text-xs text-gray-400">
          {description}
        </p>

        {change !== null ? (
          <span
            className={`inline-flex items-center gap-1 text-[10px] font-medium ${
              change >= 0
                ? 'text-emerald-800'
                : 'text-red-600'
            }`}
          >
            {change >= 0 ? (
              <ArrowUpRight size={12} strokeWidth={1.8} />
            ) : (
              <ArrowDownRight size={12} strokeWidth={1.8} />
            )}

            {formatPercentage(change)}
          </span>
        ) : (
          <span className="text-[10px] text-gray-400">
            —
          </span>
        )}
      </div>
    </div>
  );
}

/*
|--------------------------------------------------------------------------
| Snapshot Row
|--------------------------------------------------------------------------
*/

function SnapshotRow({
  icon: Icon,
  label,
  value,
  detail,
  href,
  warning = false,
}: {
  icon: LucideIcon;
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
          <p className="text-xs text-gray-400">
            {label}
          </p>

          <p className="mt-0.5 truncate text-sm font-medium text-gray-900">
            {value}
          </p>
        </div>
      </div>

      <div
        className={`flex shrink-0 items-center gap-1 text-[10px] ${
          warning
            ? 'text-amber-600'
            : href
              ? 'text-emerald-900'
              : 'text-gray-400'
        }`}
      >
        {warning && (
          <CircleAlert size={12} strokeWidth={1.7} />
        )}

        {detail}

        {href && (
          <ArrowRight size={11} strokeWidth={1.8} />
        )}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="block hover:bg-gray-50"
      >
        {content}
      </Link>
    );
  }

  return content;
}
