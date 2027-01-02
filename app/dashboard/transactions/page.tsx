'use client';

import {
  ArrowDownRight,
  ArrowUpRight,
  ArrowRight,
  CalendarDays,
  ChevronDown,
  Download,
  Search,
  Check,
  SlidersHorizontal,
  Receipt,
  TrendingUp,
  TrendingDown,
  Zap,
  X,
  Lock,
  Plus,
  Loader2,
  BarChart3,
  FileText,
  Upload,
} from 'lucide-react';
import Image from "next/image"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { createClient } from '@/lib/supabase/client';
import {
  getDashboardCache,
  isDashboardCacheFresh,
  setDashboardCache,
} from '@/lib/dashboard-data-cache';
import { actionableError } from '@/lib/actionable-error';
import { usePlanAccess } from '@/lib/use-plan-access';
import OfflineQueueNotice from '@/components/dashboard/OfflineQueueNotice';
import { useOfflineQueue } from '@/lib/offline/use-offline-queue';
import {
  enqueueOfflineEntry,
  getOfflineScope,
  getOfflineSnapshot,
  saveOfflineScope,
  saveOfflineSnapshot,
  type OfflineEntry,
  type OfflineStatus,
} from '@/lib/offline/store';

/*
|--------------------------------------------------------------------------
| Types
|--------------------------------------------------------------------------
*/

type TransactionType = 'income' | 'expense';

type Currency = 'NGN' | 'XOF';

type Plan =
  | 'retail-starter'
  | 'growing-merchant'
  | 'borderless-pro';

type PeriodKey =
  | 'all-time'
  | 'today'
  | 'this-week'
  | 'this-month'
  | 'last-month'
  | 'this-year';

type TransactionSource =
  | 'manual'
  | 'bank_sync'
  | 'statement_import'
  | 'inventory_sale'
  | string;

type TransactionRow = {
  id: string;
  user_id: string;
  type: string;
  amount: number | string;
  amount_base: number | string | null;
  exchange_rate: number | string | null;
  currency: string | null;
  category: string;
  description: string | null;
  date: string;
  created_at: string | null;
  status: string | null;
  is_deleted: boolean | null;
  account_id: string | null;
  reference: string | null;
  notes: string | null;
  source: string | null;
};

type Transaction = {
  id: string;
  description: string;
  category: string;
  amount: number;
  amountBase: number | null;
  exchangeRate: number | null;
  hasValidConversion: boolean;
  type: TransactionType;
  date: string;
  createdAt: string | null;
  accountId: string | null;
  accountLabel: string;
  reference: string;
  notes: string;
  currency: Currency;
  source: TransactionSource;
  syncStatus?: 'waiting' | 'syncing' | 'failed';
  syncError?: string | null;
  correctedAmount?: number;
  correctionVersion?: number;
  correctionReason?: string;
};

type AccountOption = {
  id: string;
  name: string;
  currency: Currency;
};

type TransactionsPageCache = {
  businessId: string;
  transactions: Transaction[];
  accounts: AccountOption[];
};

type ChartPoint = {
  key: string;
  label: string;
  moneyIn: number;
  moneyOut: number;
};

type StatementPreviewTransaction = {
  type: TransactionType;
  amount: number;
  date: string;
  description: string;
  reference: string | null;
};

type StatementPreview = {
  fileName: string;
  summary: {
    totalTransactions: number;
    incomeTransactions: number;
    expenseTransactions: number;
    totalIncome: number;
    totalExpenses: number;
    netMovement: number;
  };
  transactions: StatementPreviewTransaction[];
};

/*
|--------------------------------------------------------------------------
| Constants
|--------------------------------------------------------------------------
*/

const BUSINESS_TIME_ZONE = 'Africa/Lagos';

const SUPPORTED_CURRENCIES: Currency[] = ['NGN', 'XOF'];

const STATEMENT_IMPORT_ENDPOINT =
  '/api/transactions/import-statement';

const periods: {
  key: PeriodKey;
  label: string;
}[] = [
  {
    key: 'all-time',
    label: 'All time',
  },
  {
    key: 'today',
    label: 'Today',
  },
  {
    key: 'this-week',
    label: 'This week',
  },
  {
    key: 'this-month',
    label: 'This month',
  },
  {
    key: 'last-month',
    label: 'Last month',
  },
  {
    key: 'this-year',
    label: 'This year',
  },
];

const DEFAULT_CATEGORIES = [
  'Sales',
  'Salary',
  'Transfer',
  'Other income',
  'Food',
  'Transport',
  'Rent',
  'Utilities',
  'Inventory',
  'Marketing',
  'Equipment',
  'Bank charges',
  'Other expense',
];

/*
|--------------------------------------------------------------------------
| Date Helpers
|--------------------------------------------------------------------------
*/

function getLagosDateParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  const parts = formatter.formatToParts(date);

  const year = Number(
    parts.find((part) => part.type === 'year')?.value
  );

  const month = Number(
    parts.find((part) => part.type === 'month')?.value
  );

  const day = Number(
    parts.find((part) => part.type === 'day')?.value
  );

  return {
    year,
    month,
    day,
  };
}

function getLagosHour(date = new Date()) {
  return Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: BUSINESS_TIME_ZONE,
      hour: 'numeric',
      hourCycle: 'h23',
    }).format(date)
  );
}

function getLagosDateString(date = new Date()) {
  const { year, month, day } = getLagosDateParts(date);

  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(
    2,
    '0'
  )}`;
}

function parseDateOnly(value: string) {
  const [year, month, day] = value
    .split('-')
    .map(Number);

  return new Date(
    Date.UTC(
      year,
      month - 1,
      day
    )
  );
}

function formatDateOnly(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number) {
  const next = new Date(date);

  next.setUTCDate(
    next.getUTCDate() + days
  );

  return next;
}

function getTodayInputValue() {
  return getLagosDateString();
}

function getPeriodRange(
  period: PeriodKey,
): { start: string; end: string } | null {
  if (period === 'all-time') return null;

  const today = parseDateOnly(
    getLagosDateString()
  );

  const dayOfWeek = today.getUTCDay();

  switch (period) {
    case 'today':
      return {
        start: formatDateOnly(today),
        end: formatDateOnly(today),
      };

    case 'this-week': {
      const mondayOffset =
        dayOfWeek === 0
          ? -6
          : 1 - dayOfWeek;

      const start = addDays(
        today,
        mondayOffset
      );

      return {
        start: formatDateOnly(start),
        end: formatDateOnly(today),
      };
    }

    case 'this-month': {
      const start = new Date(
        Date.UTC(
          today.getUTCFullYear(),
          today.getUTCMonth(),
          1
        )
      );

      return {
        start: formatDateOnly(start),
        end: formatDateOnly(today),
      };
    }

    case 'last-month': {
      const start = new Date(
        Date.UTC(
          today.getUTCFullYear(),
          today.getUTCMonth() - 1,
          1
        )
      );

      const end = new Date(
        Date.UTC(
          today.getUTCFullYear(),
          today.getUTCMonth(),
          0
        )
      );

      return {
        start: formatDateOnly(start),
        end: formatDateOnly(end),
      };
    }

    case 'this-year': {
      const start = new Date(
        Date.UTC(
          today.getUTCFullYear(),
          0,
          1
        )
      );

      return {
        start: formatDateOnly(start),
        end: formatDateOnly(today),
      };
    }

    default:
      return {
        start: formatDateOnly(today),
        end: formatDateOnly(today),
      };
  }
}

function formatTransactionDate(
  value: string
) {
  const date = parseDateOnly(value);

  return new Intl.DateTimeFormat(
    'en-NG',
    {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }
  ).format(date);
}

function formatEntryTimestamp(value: string | null) {
  if (!value) return 'Entry time unavailable';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Entry time unavailable';

  return new Intl.DateTimeFormat('en-NG', {
    timeZone: BUSINESS_TIME_ZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

function formatShortDate(
  value: string
) {
  const date = parseDateOnly(value);

  return new Intl.DateTimeFormat(
    'en-NG',
    {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }
  ).format(date);
}

/*
|--------------------------------------------------------------------------
| General Helpers
|--------------------------------------------------------------------------
*/

function getPlanName(
  plan: Plan
) {
  switch (plan) {
    case 'growing-merchant':
      return 'Growing Merchant';

    case 'borderless-pro':
      return 'Borderless Pro';

    default:
      return 'Retail Starter';
  }
}

function formatCurrency(
  amount: number,
  currency: Currency = 'NGN'
) {
  if (currency === 'XOF') {
    return `CFA ${amount.toLocaleString(
      'fr-FR',
      {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      }
    )}`;
  }

  return `₦${amount.toLocaleString(
    'en-NG',
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }
  )}`;
}

function toNumber(
  value: unknown
) {
  const number = Number(value);

  return Number.isFinite(number)
    ? number
    : 0;
}

function normalizeCurrency(
  value: unknown
): Currency | null {
  const currency = String(
    value ?? ''
  ).toUpperCase();

  if (
    currency === 'NGN' ||
    currency === 'XOF'
  ) {
    return currency;
  }

  return null;
}

function getTransactionAmount(
  transaction: TransactionRow
) {
  return toNumber(
    transaction.amount
  );
}

function getAccountLabel(
  accountId: string | null
) {
  if (!accountId) {
    return 'No account';
  }

  return `Account ${accountId.slice(
    0,
    8
  )}`;
}

function getTransactionReference(
  transaction: TransactionRow
) {
  return (
    transaction.reference ||
    transaction.id.slice(0, 8)
  );
}

function normalizeTransaction(
  transaction: TransactionRow
): Transaction | null {
  const currency =
    normalizeCurrency(
      transaction.currency
    );

  if (!currency) {
    return null;
  }

  const exchangeRate =
    currency === 'NGN'
      ? 1
      : transaction.exchange_rate == null
        ? null
        : toNumber(transaction.exchange_rate);

  const hasValidConversion =
    currency === 'NGN' ||
    (exchangeRate !== null &&
      exchangeRate > 0 &&
      !(transaction.source === 'statement_import' && exchangeRate === 1) &&
      !(
        transaction.source === 'manual' &&
        transaction.category === 'Sales' &&
        transaction.reference?.startsWith('SALE-') &&
        exchangeRate === 1
      ));

  return {
    id: transaction.id,
    description:
      transaction.description?.trim() ||
      transaction.category ||
      'Transaction',
    category:
      transaction.category ||
      'Other',
    amount:
      getTransactionAmount(
        transaction
      ),
    amountBase: hasValidConversion
      ? transaction.amount_base == null
        ? currency === 'NGN'
          ? getTransactionAmount(transaction)
          : getTransactionAmount(transaction) * (exchangeRate ?? 0)
        : toNumber(transaction.amount_base)
      : null,
    exchangeRate,
    hasValidConversion,
    type:
      transaction.type === 'expense'
        ? 'expense'
        : 'income',
    date: transaction.date,
    createdAt:
      transaction.created_at,
    accountId:
      transaction.account_id,
    accountLabel:
      getAccountLabel(
        transaction.account_id
      ),
    reference:
      getTransactionReference(
        transaction
      ),
    notes: transaction.notes?.trim() || '',
    currency,
    source:
      transaction.source ||
      'manual',
  };
}

function formatTransactionExchangeRate(transaction: Transaction) {
  if (transaction.currency === 'NGN') {
    return 'Rate: 1 NGN / NGN';
  }

  if (
    !transaction.hasValidConversion ||
    transaction.exchangeRate === null
  ) {
    return 'Conversion not recorded';
  }

  return `Rate: ₦${transaction.exchangeRate.toLocaleString('en-NG')} / XOF`;
}

function getDateValue(
  transaction: Transaction
) {
  return transaction.date;
}

function getPeriodChartPoints(
  period: PeriodKey,
  transactions: Transaction[]
): ChartPoint[] {
  const points: ChartPoint[] = [];

  if (period === 'all-time') {
    const monthlyTotals = new Map<string, ChartPoint>();

    for (const transaction of transactions) {
      const month = transaction.date.slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(month)) continue;

      const point = monthlyTotals.get(month) ?? {
        key: month,
        label: new Intl.DateTimeFormat('en-NG', {
          month: 'short',
          year: '2-digit',
          timeZone: 'UTC',
        }).format(parseDateOnly(`${month}-01`)),
        moneyIn: 0,
        moneyOut: 0,
      };

      if (transaction.type === 'income') {
        point.moneyIn += transaction.amount;
      } else {
        point.moneyOut += transaction.amount;
      }

      monthlyTotals.set(month, point);
    }

    return [...monthlyTotals.values()].sort((a, b) =>
      a.key.localeCompare(b.key)
    );
  }

  const range = getPeriodRange(period);
  if (!range) return points;

  const start = parseDateOnly(range.start);
  const end = parseDateOnly(range.end);

  if (period === 'today') {
    for (
      let hour = 0;
      hour <= Math.floor(getLagosHour() / 4) * 4;
      hour += 4
    ) {
      const key = `${hour}`;

      points.push({
        key,
        label: `${hour === 0 ? '12' : hour > 12 ? hour - 12 : hour}${hour < 12 ? 'am' : 'pm'}`,
        moneyIn: 0,
        moneyOut: 0,
      });
    }

    transactions.forEach(
      (transaction) => {
        const createdDate =
          transaction.createdAt
            ? new Date(
                transaction.createdAt
              )
            : parseDateOnly(
                transaction.date
              );

        const hour =
          getLagosHour(
            createdDate
          );

        const bucket =
          Math.min(
            20,
            Math.floor(hour / 4) * 4
          );

        const point =
          points.find(
            (item) =>
              item.key ===
              String(bucket)
          );

        if (!point) {
          return;
        }

        if (
          transaction.type ===
          'income'
        ) {
          point.moneyIn +=
            transaction.amount;
        } else {
          point.moneyOut +=
            transaction.amount;
        }
      }
    );

    return points;
  }

  if (
    period === 'this-year'
  ) {
    for (
      let month = 0;
      month <= getLagosDateParts().month - 1;
      month += 1
    ) {
      const date = new Date(
        Date.UTC(
          start.getUTCFullYear(),
          month,
          1
        )
      );

      points.push({
        key: `${date.getUTCFullYear()}-${month}`,
        label:
          new Intl.DateTimeFormat(
            'en-NG',
            {
              month: 'short',
              timeZone: 'UTC',
            }
          ).format(date),
        moneyIn: 0,
        moneyOut: 0,
      });
    }

    transactions.forEach(
      (transaction) => {
        const date =
          parseDateOnly(
            transaction.date
          );

        const key = `${date.getUTCFullYear()}-${date.getUTCMonth()}`;

        const point =
          points.find(
            (item) =>
              item.key === key
          );

        if (!point) {
          return;
        }

        if (
          transaction.type ===
          'income'
        ) {
          point.moneyIn +=
            transaction.amount;
        } else {
          point.moneyOut +=
            transaction.amount;
        }
      }
    );

    return points;
  }

  const totalDays =
    Math.floor(
      (end.getTime() -
        start.getTime()) /
        86400000
    ) + 1;

  for (
    let index = 0;
    index < totalDays;
    index += 1
  ) {
    const date =
      addDays(start, index);

    const value =
      formatDateOnly(date);

    points.push({
      key: value,
      label:
        formatShortDate(value),
      moneyIn: 0,
      moneyOut: 0,
    });
  }

  transactions.forEach(
    (transaction) => {
      const point =
        points.find(
          (item) =>
            item.key ===
            transaction.date
        );

      if (!point) {
        return;
      }

      if (
        transaction.type ===
        'income'
      ) {
        point.moneyIn +=
          transaction.amount;
      } else {
        point.moneyOut +=
          transaction.amount;
      }
    }
  );

  return points;
}

/*
|--------------------------------------------------------------------------
| Page
|--------------------------------------------------------------------------
*/

export default function TransactionsPage() {
  const supabase = useMemo(
    () => createClient(),
    []
  );
  const { plan, features } = usePlanAccess();
  const [exportAccessRevoked, setExportAccessRevoked] = useState(false);
  const [exportQuotaResetAt, setExportQuotaResetAt] = useState<number | null>(
    null,
  );
  const hasExportEntitlement =
    features.financial_statement_exports === true;
  const canExport =
    hasExportEntitlement && !exportAccessRevoked;
  const exportQuotaReached =
    exportQuotaResetAt !== null && exportQuotaResetAt > Date.now();
  const exportTitle = exportQuotaReached
    ? 'Growing Merchant weekly export limit reached. Resets Monday.'
    : plan === 'borderless-pro'
      ? 'Unlimited exports with Borderless Pro'
      : canExport
        ? 'Growing Merchant includes 5 exports per Monday–Sunday week'
        : 'Available on Growing Merchant and Borderless Pro';

  useEffect(() => {
    setExportAccessRevoked(false);
    setExportQuotaResetAt(null);
  }, [hasExportEntitlement, plan]);

  useEffect(() => {
    if (exportQuotaResetAt === null) return;

    const delay = exportQuotaResetAt - Date.now();
    if (delay <= 0) {
      setExportQuotaResetAt(null);
      return;
    }

    const timeout = window.setTimeout(
      () => setExportQuotaResetAt(null),
      delay,
    );
    return () => window.clearTimeout(timeout);
  }, [exportQuotaResetAt]);

  /*
  |--------------------------------------------------------------------------
  | Main State
  |--------------------------------------------------------------------------
  */

  const [
    transactions,
    setTransactions,
  ] = useState<Transaction[]>(
    []
  );

  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [businessId, setBusinessId] = useState<string | null>(null);
  const offlineQueue = useOfflineQueue(currentUserId, businessId);
  const observedOfflineStatuses = useRef(
    new Map<string, OfflineStatus>(),
  );
  const syncCompletedEntries = useRef(false);
  const queueWasSyncing = useRef(false);

  const [
    accounts,
    setAccounts,
  ] = useState<AccountOption[]>([]);

  const [
    loading,
    setLoading,
  ] = useState(true);

  const [
    error,
    setError,
  ] = useState<string | null>(
    null
  );

  const [
    search,
    setSearch,
  ] = useState('');

  const [
    selectedCategory,
    setSelectedCategory,
  ] = useState(
    'All categories'
  );

  const [
    selectedAccount,
    setSelectedAccount,
  ] = useState(
    'All accounts'
  );

  const [
    selectedPeriod,
    setSelectedPeriod,
  ] = useState<PeriodKey>(
    'this-month'
  );

  const [
    selectedCurrency,
    setSelectedCurrency,
  ] = useState<Currency>(
    'NGN'
  );

  const [
    filterOpen,
    setFilterOpen,
  ] = useState(false);

  const [
    periodOpen,
    setPeriodOpen,
  ] = useState(false);

  const [
    selectedTransactions,
    setSelectedTransactions,
  ] = useState<string[]>(
    []
  );

  const [selectedReceipt, setSelectedReceipt] = useState<Transaction | null>(null);
  const [reversalTarget, setReversalTarget] = useState<Transaction | null>(null);
  const [reversalCorrectAmount, setReversalCorrectAmount] = useState('');
  const [reversalReason, setReversalReason] = useState('');
  const [reversalIdempotencyKey, setReversalIdempotencyKey] = useState('');
  const [reversalBusy, setReversalBusy] = useState(false);
  const [reversalError, setReversalError] = useState('');
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [receiptMessage, setReceiptMessage] = useState('');

  async function submitTransactionReversal() {
    const correctAmount = Number(reversalCorrectAmount);
    if (!reversalTarget || !Number.isFinite(correctAmount) || correctAmount < 0 || !reversalReason.trim()) {
      setReversalError('Enter zero or the correct amount, and say why you are changing it.');
      return;
    }

    setReversalBusy(true);
    setReversalError('');
    try {
      const { data, error: rpcError } = await supabase.rpc('correct_transaction_entry', {
        p_transaction_id: reversalTarget.id,
        p_correct_amount: correctAmount,
        p_reason: reversalReason.trim(),
        p_idempotency_key: reversalIdempotencyKey,
      });
      if (rpcError) throw rpcError;
      if (!data?.success) throw new Error(data?.message || 'This entry was not corrected.');

      setReversalTarget(null);
      setReversalCorrectAmount('');
      setReversalReason('');
      setReversalIdempotencyKey('');
      setSelectedReceipt(null);
      await loadTransactions(true);
    } catch (error) {
      setReversalError(actionableError(error, 'This entry was not corrected.'));
    } finally {
      setReversalBusy(false);
    }
  }

  /*
  |--------------------------------------------------------------------------
  | Plan
  |--------------------------------------------------------------------------
  */

  const [exporting, setExporting] = useState(false);

  /*
  |--------------------------------------------------------------------------
  | Manual Transaction Modal
  |--------------------------------------------------------------------------
  */

  const [
    addTransactionOpen,
    setAddTransactionOpen,
  ] = useState(false);

  const [
    savingTransaction,
    setSavingTransaction,
  ] = useState(false);

  const [
    transactionError,
    setTransactionError,
  ] = useState<string | null>(
    null
  );

  const [
    transactionType,
    setTransactionType,
  ] = useState<TransactionType>(
    'income'
  );

  const [
    amount,
    setAmount,
  ] = useState('');

  const [
    category,
    setCategory,
  ] = useState('');

  const [
    description,
    setDescription,
  ] = useState('');

  const [
    date,
    setDate,
  ] = useState(
    getTodayInputValue()
  );

  const [
    currency,
    setCurrency,
  ] = useState<Currency>(
    'NGN'
  );

  const [exchangeRate, setExchangeRate] = useState('');

  const [
    accountId,
    setAccountId,
  ] = useState('');

  const [
    reference,
    setReference,
  ] = useState('');

  const [
    notes,
    setNotes,
  ] = useState('');

  /*
  |--------------------------------------------------------------------------
  | Bank Statement Modal
  |--------------------------------------------------------------------------
  */

  const [
    statementModalOpen,
    setStatementModalOpen,
  ] = useState(false);

  const [
    statementFile,
    setStatementFile,
  ] = useState<File | null>(
    null
  );

  const [
    statementCurrency,
    setStatementCurrency,
  ] = useState<Currency>(
    'NGN'
  );

  const [
    statementAccountId,
    setStatementAccountId,
  ] = useState('');

  const [
    statementError,
    setStatementError,
  ] = useState<string | null>(
    null
  );

  const [
    statementPassword,
    setStatementPassword,
  ] = useState('');

  const [
    statementPasswordRequired,
    setStatementPasswordRequired,
  ] = useState(false);

  const [
    uploadingStatement,
    setUploadingStatement,
  ] = useState(false);

  const [
    statementPreview,
    setStatementPreview,
  ] = useState<StatementPreview | null>(null);

  const canSubmitStatement =
    Boolean(statementFile);

  /*
  |--------------------------------------------------------------------------
  | Load Accounts
  |--------------------------------------------------------------------------
  */

  const loadAccounts =
    useCallback(
      async (userId: string) => {
        const {
          data,
          error: accountError,
        } = await supabase
          .from('accounts')
          .select(
            `
              id,
              name,
              currency
            `
          )
          .eq(
            'user_id',
            userId
          )
          .eq(
            'is_active',
            true
          )
          .in(
            'currency',
            SUPPORTED_CURRENCIES
          )
          .order(
            'is_default',
            {
              ascending: false,
            }
          )
          .order(
            'name',
            {
              ascending: true,
            }
          );

        if (accountError) {
          console.error(
            'Failed to load accounts:',
            accountError
          );

          return [];
        }

        const normalized =
          (data ?? [])
            .map(
              (account) => {
                const accountCurrency =
                  normalizeCurrency(
                    account.currency
                  );

                if (
                  !accountCurrency
                ) {
                  return null;
                }

                return {
                  id: account.id,
                  name: account.name,
                  currency:
                    accountCurrency,
                };
              }
            )
            .filter(
              (
                account
              ): account is AccountOption =>
                account !== null
            );

        setAccounts(
          normalized
        );
        return normalized;
      },
      [supabase]
    );

  /*
  |--------------------------------------------------------------------------
  | Load Transactions
  |--------------------------------------------------------------------------
  */

  const loadTransactions =
    useCallback(
      async (forceRefresh = false, silent = false) => {
        if (!silent) setLoading(true);
        setError(null);

        const { data: { session } } = await supabase.auth.getSession();
        const user = session?.user;
        setCurrentUserId(user?.id ?? null);

        if (!user) {
          setError(
            'Your session has expired. Please sign in again.'
          );
          setLoading(false);
          return;
        }

        const cached = getDashboardCache<TransactionsPageCache>(
          `transactions:${user.id}`,
        );
        let hasSavedData = Boolean(cached);
        if (cached) {
          setBusinessId(cached.value.businessId);
          setTransactions(cached.value.transactions);
          setAccounts(cached.value.accounts);
          setError(null);
          setLoading(false);

          if (!forceRefresh && isDashboardCacheFresh(cached)) return;
        }

        if (!cached) {
          const savedScope = await getOfflineScope(user.id);
          const savedSnapshot = savedScope?.businessId
            ? await getOfflineSnapshot<{
                transactions: Transaction[];
                accounts: AccountOption[];
              }>(user.id, savedScope.businessId, 'transactions-page')
            : null;
          if (savedScope?.businessId && savedSnapshot) {
            hasSavedData = true;
            setBusinessId(savedScope.businessId);
            setTransactions(savedSnapshot.transactions ?? []);
            setAccounts(savedSnapshot.accounts ?? []);
            setError(null);
            setLoading(false);
          }
        }

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          if (hasSavedData) return;
          setError('Open this page while connected once so Monietar can save your business details for offline use.');
          setTransactions([]);
          setLoading(false);
          return;
        }

        let activeBusinessId: string | null = null;
        const { data: ownedBusiness, error: ownedBusinessError } = await supabase
          .from('businesses')
          .select('id')
          .eq('owner_id', user.id)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (ownedBusinessError) throw ownedBusinessError;
        activeBusinessId = ownedBusiness?.id ?? null;
        if (!activeBusinessId) {
          const { data: membership, error: membershipError } = await supabase
            .from('business_members')
            .select('business_id')
            .eq('user_id', user.id)
            .not('accepted_at', 'is', null)
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();
          if (membershipError) throw membershipError;
          activeBusinessId = membership?.business_id ?? null;
        }
        if (!activeBusinessId) {
          setError('Your account is not linked to a business yet. Ask the business owner to check your access.');
          setLoading(false);
          return;
        }
        setBusinessId(activeBusinessId);
        await saveOfflineScope({ userId: user.id, businessId: activeBusinessId, canCreateSales: false, savedAt: new Date().toISOString() });

        const loadedAccounts = await loadAccounts(
          user.id
        );

        const {
          data,
          error: transactionError,
        } = await supabase
          .from('transactions')
          .select(
            `
              id,
              user_id,
              business_id,
              type,
              amount,
              amount_base,
              exchange_rate,
              currency,
              category,
              description,
              date,
              created_at,
              status,
              is_deleted,
              account_id,
              reference,
              notes,
              source
            `
          )
          .eq(
            'user_id',
            user.id
          )
          .eq('business_id', activeBusinessId)
          .eq(
            'is_deleted',
            false
          )
          .eq(
            'status',
            'completed'
          )
          .order(
            'date',
            {
              ascending: false,
            }
          )
          .order(
            'created_at',
            {
              ascending: false,
            }
          );

        if (
          transactionError
        ) {
          console.error(
            'Failed to load transactions:',
            transactionError
          );

          const saved = await getOfflineSnapshot<{ transactions: Transaction[]; accounts: AccountOption[] }>(user.id, activeBusinessId, 'transactions-page');
          if (saved) {
            setTransactions(saved.transactions ?? []);
            setAccounts(saved.accounts ?? []);
            setError(null);
            setLoading(false);
            return;
          }

          setError(actionableError(transactionError, 'We could not load your transactions.'));

          setTransactions(
            []
          );
          setLoading(false);
          return;
        }

        const normalized =
          (data ?? [])
            .map(
              (transaction) =>
                              normalizeTransaction(
                  transaction as TransactionRow
                )
            )
            .filter(
              (
                transaction
              ): transaction is Transaction =>
                transaction !== null
            );

        const correctionRows = normalized.length > 0
          ? await supabase
              .from('transaction_reversals')
              .select('original_transaction_id, corrected_amount, correction_version, reason')
              .in('original_transaction_id', normalized.map((transaction) => transaction.id))
              .order('correction_version', { ascending: true })
          : { data: [], error: null };
        if (correctionRows.error) {
          console.warn('Could not load correction notes for transaction history:', correctionRows.error.message);
        }
        const corrections = new Map((correctionRows.data ?? []).map((row: any) => [
          String(row.original_transaction_id),
          { amount: Number(row.corrected_amount ?? 0), version: Number(row.correction_version ?? 1), reason: String(row.reason ?? '') },
        ]));
        const normalizedWithCorrections = normalized.map((transaction) => {
          const correction = corrections.get(transaction.id);
          return correction
            ? { ...transaction, correctedAmount: correction.amount, correctionVersion: correction.version, correctionReason: correction.reason }
            : transaction;
        });
        setTransactions(normalizedWithCorrections);
        setDashboardCache<TransactionsPageCache>(
          `transactions:${user.id}`,
          {
            businessId: activeBusinessId,
            transactions: normalizedWithCorrections,
            accounts: loadedAccounts,
          },
        );
        await saveOfflineSnapshot(user.id, activeBusinessId, 'transactions-page', {
          transactions: normalizedWithCorrections,
          accounts: loadedAccounts,
        });

        setLoading(false);
      },
      [
        loadAccounts,
        supabase,
      ]
    );

  /*
  |--------------------------------------------------------------------------
  | Initial Transactions
  |--------------------------------------------------------------------------
  */

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  useEffect(() => {
    for (const entry of offlineQueue.entries) {
      const previousStatus = observedOfflineStatuses.current.get(entry.id);
      if (previousStatus && previousStatus !== 'synced' && entry.status === 'synced') {
        syncCompletedEntries.current = true;
      }
      observedOfflineStatuses.current.set(entry.id, entry.status);
    }
  }, [offlineQueue.entries]);

  useEffect(() => {
    if (offlineQueue.syncing) {
      queueWasSyncing.current = true;
      return;
    }

    if (queueWasSyncing.current) {
      queueWasSyncing.current = false;
      if (syncCompletedEntries.current) {
        syncCompletedEntries.current = false;
        void loadTransactions(true, true);
      }
    }
  }, [loadTransactions, offlineQueue.syncing]);

  /*
  |--------------------------------------------------------------------------
  | Current Period
  |--------------------------------------------------------------------------
  */

  const period = periods.find(
    (item) =>
      item.key ===
      selectedPeriod
  ) ?? periods.find((item) => item.key === 'this-month') ?? periods[0];

  const periodRange =
    useMemo(
      () =>
        getPeriodRange(
          selectedPeriod
        ),
      [selectedPeriod]
    );

  /*
  |--------------------------------------------------------------------------
  | Categories
  |--------------------------------------------------------------------------
  */

  const categoryOptions =
    useMemo(() => {
      const values =
        transactions
          .filter(
            (transaction) =>
              transaction.currency ===
              selectedCurrency
          )
          .map(
            (transaction) =>
              transaction.category
          )
          .filter(Boolean);

      return [
        'All categories',
        ...Array.from(
          new Set(values)
        ).sort(),
      ];
    }, [
      selectedCurrency,
      transactions,
    ]);

  /*
  |--------------------------------------------------------------------------
  | Accounts
  |--------------------------------------------------------------------------
  */

  const accountOptions =
    useMemo(() => {
      return [
        'All accounts',
        ...accounts
          .filter(
            (account) =>
              account.currency ===
              selectedCurrency
          )
          .map(
            (account) =>
              account.name
          ),
      ];
    }, [
      accounts,
      selectedCurrency,
    ]);

  const transactionsWithPending = useMemo(() => {
    const pending: Transaction[] = offlineQueue.entries
      .filter((entry) => entry.status !== 'synced')
      .map((entry) => {
        const payload = entry.payload as any;
        let type: TransactionType = 'income';
        let amountValue = 0;
        let categoryValue = 'Sale';
        let descriptionValue = 'Sale waiting to sync';
        let accountValue: string | null = null;
        if (entry.kind === 'manual_transaction') {
          type = payload.type === 'expense' ? 'expense' : 'income';
          amountValue = toNumber(payload.amount);
          categoryValue = String(payload.category || 'Transaction');
          descriptionValue = String(payload.description || categoryValue);
          accountValue = payload.account_id || null;
        } else if (entry.kind === 'inventory_sale') {
          amountValue = toNumber(payload.cash_amount) + toNumber(payload.transfer_amount);
        } else if (entry.kind === 'credit_sale') {
          amountValue = toNumber(payload.cash_amount) + toNumber(payload.transfer_amount);
          categoryValue = 'Credit sale payment';
          descriptionValue = `Payment received for ${String(payload.customer_name || 'credit sale')}`;
        } else {
          amountValue = toNumber(payload.cash_amount) + toNumber(payload.transfer_amount);
          categoryValue = 'Credit payment';
          descriptionValue = 'Credit repayment waiting to sync';
        }
        const account = accounts.find((item) => item.id === accountValue);
        return {
          id: entry.id,
          description: descriptionValue,
          category: categoryValue,
          amount: amountValue,
          amountBase: amountValue,
          exchangeRate: 1,
          hasValidConversion: true,
          type,
          date: entry.businessDate,
          createdAt: entry.recordedAt,
          accountId: accountValue,
          accountLabel: account?.name ?? (toNumber(payload.transfer_amount) > 0 ? 'Transfer waiting to sync' : 'Cash waiting to sync'),
          reference: entry.id.slice(0, 8).toUpperCase(),
          notes: payload.notes || '',
          currency: payload.currency === 'XOF' ? 'XOF' as Currency : 'NGN' as Currency,
          source: 'manual',
          syncStatus: entry.status === 'failed' ? 'failed' as const : entry.status as 'waiting' | 'syncing',
          syncError: entry.error,
        };
      });
    return [...pending, ...transactions];
  }, [accounts, offlineQueue.entries, transactions]);

  /*
  |--------------------------------------------------------------------------
  | Filtered Transactions
  |--------------------------------------------------------------------------
  */

  const filteredTransactions =
    useMemo(() => {
      const normalizedSearch =
        search
          .trim()
          .toLowerCase();

      return transactionsWithPending.filter(
        (transaction) => {
          if (
            transaction.currency !==
            selectedCurrency
          ) {
            return false;
          }

          if (
            periodRange &&
            (transaction.date < periodRange.start ||
              transaction.date > periodRange.end)
          ) {
            return false;
          }

          if (
            selectedCategory !==
              'All categories' &&
            transaction.category !==
              selectedCategory
          ) {
            return false;
          }

          if (
            selectedAccount !==
              'All accounts' &&
            transaction.accountLabel !==
              selectedAccount
          ) {
            return false;
          }

          if (
            normalizedSearch
          ) {
            const searchable =
              [
                transaction.description,
                transaction.category,
                transaction.reference,
                transaction.accountLabel,
                transaction.id,
                transaction.source,
              ]
                .join(' ')
                .toLowerCase();

            if (
              !searchable.includes(
                normalizedSearch
              )
            ) {
              return false;
            }
          }

          return true;
        }
      );
    }, [
      periodRange?.end,
      periodRange?.start,
      search,
      selectedAccount,
      selectedCategory,
      selectedCurrency,
      transactionsWithPending,
    ]);

  /*
  |--------------------------------------------------------------------------
  | Summary
  |--------------------------------------------------------------------------
  */

  const totalMoneyIn =
    useMemo(
      () =>
        filteredTransactions
          .filter(
            (transaction) =>
              transaction.type ===
              'income'
          )
          .reduce(
            (
              total,
              transaction
            ) =>
              total +
              transaction.amount,
            0
          ),
      [filteredTransactions]
    );

  const totalMoneyOut =
    useMemo(
      () =>
        filteredTransactions
          .filter(
            (transaction) =>
              transaction.type ===
              'expense'
          )
          .reduce(
            (
              total,
              transaction
            ) =>
              total +
              transaction.amount,
            0
          ),
      [filteredTransactions]
    );

  const netMovement =
    totalMoneyIn -
    totalMoneyOut;

  /*
  |--------------------------------------------------------------------------
  | Chart
  |--------------------------------------------------------------------------
  */

  const chartPoints =
    useMemo(
      () =>
        getPeriodChartPoints(
          selectedPeriod,
          filteredTransactions
        ),
      [
        filteredTransactions,
        selectedPeriod,
      ]
    );

  const chartMax =
    Math.max(
      1,
      ...chartPoints.flatMap(
        (point) => [
          point.moneyIn,
          point.moneyOut,
        ]
      )
    );

  /*
  |--------------------------------------------------------------------------
  | Insights
  |--------------------------------------------------------------------------
  */

  const largestExpenseCategory =
    useMemo(() => {
      const totals =
        new Map<
          string,
          number
        >();

      filteredTransactions
        .filter(
          (transaction) =>
            transaction.type ===
            'expense'
        )
        .forEach(
          (transaction) => {
            totals.set(
              transaction.category,
              (totals.get(
                transaction.category
              ) ?? 0) +
                transaction.amount
            );
          }
        );

      return (
        Array.from(
          totals.entries()
        ).sort(
          (a, b) =>
            b[1] - a[1]
        )[0] ?? null
      );
    }, [
      filteredTransactions,
    ]);

  const largestIncomeCategory =
    useMemo(() => {
      const totals =
        new Map<
          string,
          number
        >();

      filteredTransactions
        .filter(
          (transaction) =>
            transaction.type ===
            'income'
        )
        .forEach(
          (transaction) => {
            totals.set(
              transaction.category,
              (totals.get(
                transaction.category
              ) ?? 0) +
                transaction.amount
            );
          }
        );

      return (
        Array.from(
          totals.entries()
        ).sort(
          (a, b) =>
            b[1] - a[1]
        )[0] ?? null
      );
    }, [
      filteredTransactions,
    ]);

  let insightHeadline =
    'Start recording your business activity to see useful money insights.';

  let insightDescription =
    'As you record sales, expenses and other money movements, Monietar will help you understand what is happening with your money.';

  if (
    !loading &&
    filteredTransactions.length >
      0
  ) {
    if (
      netMovement > 0
    ) {
      insightHeadline =
        'More money came in than went out this period.';

      insightDescription =
        'You received more money than you spent during this period. Keep an eye on your spending as the period continues.';
    } else if (
      netMovement < 0
    ) {
      insightHeadline =
        'More money went out than came in this period.';

      insightDescription =
        'Take a look at your recent spending to see what is taking the most money out of your business.';
    } else {
      insightHeadline =
        'The money coming in and going out is about the same.';

      insightDescription =
        'Keep recording your business activity so Monietar can give you a clearer picture of your money.';
    }
  }

  /*
  |--------------------------------------------------------------------------
  | Manual Transaction
  |--------------------------------------------------------------------------
  */

  const openAddTransaction = useCallback(
    (type: TransactionType = 'income') => {
      setTransactionError(
        null
      );

      setTransactionType(
        type
      );

      setAmount('');
      setExchangeRate('');
      setCategory('');
      setDescription('');
      setDate(
        getTodayInputValue()
      );
      setReference('');
      setNotes('');

      const defaultAccount =
        accounts.find(
          (account) =>
            account.currency ===
            selectedCurrency
        );

      if (defaultAccount) {
        setAccountId(
          defaultAccount.id
        );
        setCurrency(
          defaultAccount.currency
        );
      } else {
        setAccountId('');
        setCurrency(
          selectedCurrency
        );
      }

      setAddTransactionOpen(
        true
      );
    },
    [accounts, selectedCurrency]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    if (params.get('addTransaction') !== '1' || loading) {
      return;
    }

    const transactionType =
      params.get('transactionType') === 'expense'
        ? 'expense'
        : 'income';

    params.delete('addTransaction');
    params.delete('transactionType');

    const query = params.toString();
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
    );

    openAddTransaction(transactionType);
  }, [loading, openAddTransaction]);

  useEffect(() => {
    const handleOpenAddTransaction = () => openAddTransaction();

    window.addEventListener(
      'monietar:open-add-transaction',
      handleOpenAddTransaction
    );

    return () => {
      window.removeEventListener(
        'monietar:open-add-transaction',
        handleOpenAddTransaction
      );
    };
  }, [openAddTransaction]);

  function closeAddTransaction() {
    if (
      savingTransaction
    ) {
      return;
    }

    setAddTransactionOpen(
      false
    );

    setTransactionError(
      null
    );
  }

  async function handleAddTransaction(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setTransactionError(
      null
    );

    const parsedAmount =
      Number(amount);
    const parsedExchangeRate = currency === 'NGN' ? 1 : Number(exchangeRate);

    const trimmedCategory =
      category.trim();

    const trimmedDescription =
      description.trim();

    if (
      !Number.isFinite(
        parsedAmount
      ) ||
      parsedAmount <= 0
    ) {
      setTransactionError(
        'Please enter a valid transaction amount.'
      );
      return;
    }

    if (
      !trimmedCategory
    ) {
      setTransactionError(
        'Please select or enter a category.'
      );
      return;
    }

    /*
    |--------------------------------------------------------------------------
    | Description is mandatory
    |--------------------------------------------------------------------------
    */

    if (
      !trimmedDescription
    ) {
      setTransactionError(
        'Please enter a description for this transaction.'
      );
      return;
    }

    if (
      !date
    ) {
      setTransactionError(
        'Please select a transaction date.'
      );
      return;
    }

    if (currency === 'XOF' && (!Number.isFinite(parsedExchangeRate) || parsedExchangeRate <= 0)) {
      setTransactionError('Enter a valid agreed exchange rate greater than zero (NGN per 1 XOF).');
      return;
    }

    if (
      !SUPPORTED_CURRENCIES.includes(
        currency
      )
    ) {
      setTransactionError(
        'Only NGN and XOF transactions are supported on Retail Starter.'
      );
      return;
    }

    const selectedAccount =
      accounts.find(
        (account) =>
          account.id ===
          accountId
      );

    if (
      selectedAccount &&
      selectedAccount.currency !==
        currency
    ) {
      setTransactionError(
        `The selected account uses ${selectedAccount.currency}. Please use the same currency for this transaction.`
      );
      return;
    }

    setSavingTransaction(
      true
    );

    const { data: { session } } = await supabase.auth.getSession();
    const user = session?.user;

    if (!user) {
      setSavingTransaction(
        false
      );

      setTransactionError(
        'Your session has expired. Please sign in again.'
      );

      return;
    }

    const activeBusinessId = businessId;
    if (!activeBusinessId) {
      setSavingTransaction(false);
      setTransactionError('We could not link this entry to your business. Ask the business owner to check your access, then try again.');
      return;
    }

    const entryId = crypto.randomUUID();
    try {
      await enqueueOfflineEntry({
        id: entryId,
        userId: user.id,
        businessId: activeBusinessId,
        kind: 'manual_transaction',
        recordedAt: new Date().toISOString(),
        businessDate: date,
        status: 'waiting',
        payload: {
          type: transactionType,
          amount: parsedAmount,
          amount_base: Number((parsedAmount * parsedExchangeRate).toFixed(2)),
          currency,
          exchange_rate: parsedExchangeRate,
          category: trimmedCategory,
          description: trimmedDescription,
          account_id: accountId || null,
          reference: reference.trim() || null,
          notes: notes.trim() || null,
        },
        syncedAt: null,
        error: null,
      });
    } catch (queueError) {
      setTransactionError(actionableError(queueError, 'We could not save this entry on this phone.'));
      setSavingTransaction(false);
      return;
    }

    setSavingTransaction(
      false
    );

    setAddTransactionOpen(
      false
    );
    await offlineQueue.refresh();
  }

  /*
  |--------------------------------------------------------------------------
  | Bank Statement Modal
  |--------------------------------------------------------------------------
  */

  function openStatementModal() {
    setStatementError(
      null
    );
    setStatementFile(
      null
    );
    setStatementPreview(null);

    setStatementPassword('');
    setStatementPasswordRequired(false);

    setStatementCurrency('NGN');
    setStatementAccountId(
      ''
    );

    setStatementModalOpen(
      true
    );
  }

  function closeStatementModal() {
    if (
      uploadingStatement
    ) {
      return;
    }

    setStatementModalOpen(
      false
    );

    setStatementFile(
      null
    );
    setStatementPreview(null);

    setStatementError(
      null
    );

    setStatementPassword('');
    setStatementPasswordRequired(false);
  }

  async function handleStatementUpload() {
    setStatementError(null);

    if (statementCurrency !== 'NGN') {
      setStatementError(
        'XOF statement imports are unavailable because each transaction needs its actual exchange rate. Add XOF transactions manually instead.'
      );
      return;
    }

    if (!statementFile) {
      setStatementError(
        'Please choose a PDF, CSV, XLS, or XLSX bank statement.'
      );
      return;
    }

    const isPdf =
      statementFile.type === 'application/pdf' ||
      statementFile.name.toLowerCase().endsWith('.pdf');

    const isCsv =
      statementFile.type === 'text/csv' ||
      statementFile.name.toLowerCase().endsWith('.csv');

    const isSpreadsheet =
      statementFile.name.toLowerCase().endsWith('.xls') ||
      statementFile.name.toLowerCase().endsWith('.xlsx') ||
      statementFile.type.includes('spreadsheet') ||
      statementFile.type.includes('excel');

    if (!isPdf && !isCsv && !isSpreadsheet) {
      setStatementError(
        'Only PDF, CSV, XLS, and XLSX bank statements are supported.'
      );
      return;
    }

    const action = statementPreview ? 'commit' : 'preview';
    setUploadingStatement(true);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        throw new Error(
          'Your session has expired. Please sign in again.'
        );
      }

      const formData = new FormData();
      formData.append('file', statementFile);
      formData.append('account_id', statementAccountId);
      formData.append('currency', statementCurrency);
      formData.append('user_id', user.id);
      formData.append('password', statementPassword);
      formData.append('source', 'statement_import');
      formData.append('action', action);

      const response = await fetch(STATEMENT_IMPORT_ENDPOINT, {
        method: 'POST',
        body: formData,
      });

      const result = await response.json().catch(() => null);

      if (!response.ok) {
        if (result?.code === 'PDF_PASSWORD_REQUIRED') {
          setStatementPasswordRequired(true);
          setStatementError(
            'This PDF is password protected. Enter its password to continue.'
          );
          return;
        }

        if (result?.code === 'PDF_PASSWORD_INCORRECT') {
          setStatementPasswordRequired(true);
          setStatementError('That PDF password is incorrect.');
          return;
        }

        throw new Error(
          result?.error || 'Unable to process this bank statement.'
        );
      }

      if (action === 'preview') {
        if (
          !result?.summary ||
          !Array.isArray(result?.transactions) ||
          result.transactions.length === 0
        ) {
          throw new Error(
            'The statement could not be previewed. No transactions were returned.'
          );
        }

        setStatementPreview({
          fileName: result.fileName || statementFile.name,
          summary: result.summary,
          transactions: result.transactions,
        });
        setStatementPasswordRequired(false);
        return;
      }

      setStatementModalOpen(false);
      setStatementFile(null);
      setStatementPreview(null);
      setStatementPassword('');
      setStatementPasswordRequired(false);

      await loadTransactions(true);
    } catch (uploadError) {
      console.error('Bank statement import failed:', uploadError);

      setStatementError(actionableError(uploadError, 'Unable to process this bank statement.'));
    } finally {
      setUploadingStatement(false);
    }
  }

  /*
  |--------------------------------------------------------------------------
  | Branded receipt export
  |--------------------------------------------------------------------------
  */

  function getReceiptAccountLabel(transaction: Transaction) {
    return accounts.find((account) => account.id === transaction.accountId)?.name
      || transaction.accountLabel;
  }

 
async function createReceiptPng(transaction: Transaction): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const width = 1080;
  const left = 88;
  const right = width - 88;
  const isIncome = transaction.type === 'income';

  const primary = '#07543f';
  const accent = isIncome ? '#087a55' : '#b94b45';
  const background = '#f8f8f2';
  const ink = '#102c2a';
  const muted = '#747b80';

  const details: Array<[string, string]> = [
    ['Description', transaction.description || '—'],
    ['Category', transaction.category || '—'],
    ['Account', getReceiptAccountLabel(transaction) || 'No account'],
    ['Date', formatTransactionDate(transaction.date)],
    ['Recorded on', formatEntryTimestamp(transaction.createdAt)],
    ['Reference', transaction.reference || transaction.id || '—'],
    [
      'Source',
      transaction.source === 'bank_sync'
        ? 'Legacy synced record'
        : transaction.source === 'statement_import'
          ? 'Statement import'
          : transaction.source === 'inventory_sale'
            ? 'Inventory sale'
            : 'Manual entry',
    ],
  ];

  if (transaction.currency === 'XOF') {
    details.push([
      'Agreed exchange rate',
      transaction.hasValidConversion &&
      transaction.exchangeRate !== null
        ? `₦${transaction.exchangeRate.toLocaleString('en-NG')} per XOF`
        : 'Not recorded',
    ]);

    details.push([
      'NGN equivalent',
      transaction.hasValidConversion &&
      transaction.amountBase !== null
        ? formatCurrency(transaction.amountBase, 'NGN')
        : 'Not available',
    ]);
  }

  if (transaction.notes) {
    details.push(['Notes', transaction.notes]);
  }

  // Load the actual Monietar logo from the public folder.
  const logo = document.createElement('img');

logo.crossOrigin = 'anonymous';
logo.src = 'https://res.cloudinary.com/dzibfknxq/image/upload/v1768783064/Artboard_23_hn5kno.png';


  try {
    await new Promise<void>((resolve) => {
      logo.onload = () => resolve();
      logo.onerror = () => resolve();
    });
  } catch {
    // Continue rendering even if the logo cannot be loaded.
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Your browser could not create the receipt image.');
  }

  // Helpers
  const roundedRect = (
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number
  ) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
  };

  const drawText = (
    text: string,
    x: number,
    y: number,
    font: string,
    color: string,
    align: CanvasTextAlign = 'left'
  ) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  };

  const wrapText = (
    text: string,
    maxWidth: number,
    font: string
  ): string[] => {
    ctx.font = font;

    const words = String(text).split(/\s+/);
    const lines: string[] = [];
    let line = '';

    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;

      if (ctx.measureText(candidate).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }

    if (line) lines.push(line);

    return lines.length ? lines : ['—'];
  };

  const amountText =
    `${isIncome ? '+' : '-'}${formatCurrency(
      transaction.amount,
      transaction.currency
    )}`;

  // Calculate height based on the actual receipt details.
  const valueFont = '600 25px Arial, sans-serif';
  const valueWidth = 520;

  let calculatedRowsHeight = 0;

  for (const [, value] of details) {
    const lines = wrapText(value, valueWidth, valueFont);
    calculatedRowsHeight += 72 + Math.max(0, lines.length - 1) * 30;
  }

  const detailsTop = 900;
  const detailsBottom = detailsTop + 150 + calculatedRowsHeight + 100;
  const footerTop = detailsBottom + 30;

  canvas.width = width;
  canvas.height = footerTop + 260;

  // Background
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Main receipt card
  ctx.save();
  roundedRect(48, 48, width - 96, canvas.height - 96, 36);
  ctx.fillStyle = '#fffef9';
  ctx.shadowColor = 'rgba(13, 55, 39, 0.08)';
  ctx.shadowBlur = 35;
  ctx.shadowOffsetY = 12;
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundedRect(48, 48, width - 96, canvas.height - 96, 36);
  ctx.clip();

  // Deep green header
  ctx.fillStyle = primary;
  ctx.fillRect(48, 48, width - 96, 300);

  // Decorative green shapes
  ctx.fillStyle = 'rgba(20, 116, 90, 0.48)';
  ctx.beginPath();
  ctx.ellipse(760, 20, 340, 250, -0.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(10, 101, 75, 0.45)';
  ctx.beginPath();
  ctx.ellipse(180, 100, 240, 220, 0.4, 0, Math.PI * 2);
  ctx.fill();

  // Logo tile
  ctx.fillStyle = '#ffffff';
  roundedRect(105, 105, 90, 90, 20);
  ctx.fill();

  if (logo.complete && logo.naturalWidth > 0) {
    const maxLogoSize = 66;
    const ratio = Math.min(
      maxLogoSize / logo.naturalWidth,
      maxLogoSize / logo.naturalHeight
    );

    const logoWidth = logo.naturalWidth * ratio;
    const logoHeight = logo.naturalHeight * ratio;

    ctx.drawImage(
      logo,
      150 - logoWidth / 2,
      150 - logoHeight / 2,
      logoWidth,
      logoHeight
    );
  }

  // Transaction date
  drawText(
    'TRANSACTION DATE',
    right - 5,
    125,
    '500 20px Arial, sans-serif',
    '#c8e8dc',
    'right'
  );

  drawText(
    formatTransactionDate(transaction.date),
    right - 5,
    165,
    '700 30px Arial, sans-serif',
    '#ffffff',
    'right'
  );

  // Curved header edge
  ctx.fillStyle = '#fffef9';
  ctx.beginPath();
  ctx.moveTo(48, 310);
  ctx.bezierCurveTo(240, 215, 390, 350, 580, 325);
  ctx.bezierCurveTo(760, 300, 890, 385, 1032, 290);
  ctx.lineTo(1032, 380);
  ctx.lineTo(48, 380);
  ctx.closePath();
  ctx.fill();

  // Transaction direction icon
  const iconY = 445;

  ctx.fillStyle = isIncome ? '#e2f7df' : '#fcebea';
  ctx.beginPath();
  ctx.arc(width / 2, iconY, 65, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();

  if (isIncome) {
    // Incoming arrow
    ctx.moveTo(515, iconY - 22);
    ctx.lineTo(565, iconY + 28);
    ctx.lineTo(565, iconY - 5);
    ctx.moveTo(565, iconY + 28);
    ctx.lineTo(532, iconY + 28);
  } else {
    // Outgoing arrow
    ctx.moveTo(565, iconY - 22);
    ctx.lineTo(515, iconY + 28);
    ctx.lineTo(548, iconY + 28);
    ctx.moveTo(515, iconY + 28);
    ctx.lineTo(515, iconY - 5);
  }

  ctx.stroke();

  // Heading and supporting text
  drawText(
    isIncome ? 'Money received.' : 'Money spent.',
    width / 2,
    570,
    '700 43px Arial, sans-serif',
    ink,
    'center'
  );

  drawText(
    isIncome
      ? 'Your income has been successfully recorded'
      : 'Your expense has been successfully recorded',
    width / 2,
    620,
    '26px Arial, sans-serif',
    muted,
    'center'
  );

  drawText(
    'in your account.',
    width / 2,
    655,
    '26px Arial, sans-serif',
    muted,
    'center'
  );

  // Amount
  let amountFontSize = 68;
  ctx.font = `800 ${amountFontSize}px Arial, sans-serif`;

  while (
    ctx.measureText(amountText).width > width - 180 &&
    amountFontSize > 38
  ) {
    amountFontSize -= 2;
    ctx.font = `800 ${amountFontSize}px Arial, sans-serif`;
  }

  drawText(
    amountText,
    width / 2,
    750,
    `800 ${amountFontSize}px Arial, sans-serif`,
    accent,
    'center'
  );

  // Recorded status pill
  const statusText = isIncome ? 'INCOME RECORDED' : 'EXPENSE RECORDED';

  ctx.font = '700 22px Arial, sans-serif';
  const statusWidth = ctx.measureText(statusText).width + 90;

  ctx.fillStyle = isIncome ? '#e1f8df' : '#fcebea';
  roundedRect(
    width / 2 - statusWidth / 2,
    790,
    statusWidth,
    54,
    27
  );
  ctx.fill();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(width / 2 - statusWidth / 2 + 29, 817, 13, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(width / 2 - statusWidth / 2 + 23, 817);
  ctx.lineTo(width / 2 - statusWidth / 2 + 28, 822);
  ctx.lineTo(width / 2 - statusWidth / 2 + 36, 812);
  ctx.stroke();

  drawText(
    statusText,
    width / 2 + 15,
    825,
    '700 22px Arial, sans-serif',
    isIncome ? '#087449' : '#a83d38',
    'center'
  );

  // Transaction breakdown panel
  const panelX = 85;
  const panelWidth = width - 170;
  const panelY = detailsTop;
  const panelHeight = detailsBottom - detailsTop;

  ctx.save();
  roundedRect(panelX, panelY, panelWidth, panelHeight, 28);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#edf0eb';
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  drawText(
    'Transaction Breakdown',
    panelX + 38,
    panelY + 58,
    '700 30px Arial, sans-serif',
    '#17213b'
  );

  // Currency badge
  ctx.fillStyle = '#f0f3f3';
  roundedRect(panelX + panelWidth - 125, panelY + 25, 90, 44, 22);
  ctx.fill();

  drawText(
    transaction.currency,
    panelX + panelWidth - 80,
    panelY + 54,
    '700 20px Arial, sans-serif',
    '#294044',
    'center'
  );

  ctx.strokeStyle = '#e8ece8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(panelX + 38, panelY + 90);
  ctx.lineTo(panelX + panelWidth - 38, panelY + 90);
  ctx.stroke();

  // Detail rows
  let y = panelY + 140;

  for (const [label, value] of details) {
    const lines = wrapText(value, valueWidth, valueFont);

    drawText(
      label,
      panelX + 38,
      y,
      '24px Arial, sans-serif',
      muted
    );

    ctx.font = valueFont;
    ctx.fillStyle = '#111a35';
    ctx.textAlign = 'right';

    lines.slice(0, 3).forEach((line, index) => {
      ctx.fillText(
        line,
        panelX + panelWidth - 38,
        y + index * 30
      );
    });

    y += 72 + Math.max(0, Math.min(lines.length, 3) - 1) * 30;
  }

  // Record status row
  ctx.strokeStyle = '#e8ece8';
  ctx.beginPath();
  ctx.moveTo(panelX + 38, y + 8);
  ctx.lineTo(panelX + panelWidth - 38, y + 8);
  ctx.stroke();

  drawText(
    'Record status',
    panelX + 38,
    y + 55,
    '24px Arial, sans-serif',
    muted
  );

  drawText(
    '✓  Successfully recorded',
    panelX + panelWidth - 38,
    y + 55,
    '700 23px Arial, sans-serif',
    '#087449',
    'right'
  );

  // Disclaimer
  const disclaimerY = detailsBottom + 85;

  drawText(
    'ⓘ',
    120,
    disclaimerY,
    '32px Arial, sans-serif',
    muted
  );

  drawText(
    'This receipt documents a transaction recorded in Monietar.',
    165,
    disclaimerY,
    '21px Arial, sans-serif',
    muted
  );

  drawText(
    'It is not independent confirmation of a bank transfer or payment.',
    165,
    disclaimerY + 34,
    '21px Arial, sans-serif',
    muted
  );

  // Footer divider
  ctx.strokeStyle = '#e0e5df';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(105, footerTop + 30);
  ctx.lineTo(width - 105, footerTop + 30);
  ctx.stroke();

  // Footer brand
  drawText(
    'monietar.com.ng',
    width / 2,
    footerTop + 90,
    '700 24px Arial, sans-serif',
    primary,
    'center'
  );

  ctx.restore();

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Could not render the receipt image.'));
        }
      },
      'image/png'
    );
  });
}

  function downloadReceiptBlob(blob: Blob, transaction: Transaction) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `monietar-receipt-${transaction.reference || transaction.id.slice(0, 8)}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => {
  URL.revokeObjectURL(url);
}, 1000);
  }

  async function handleShareReceipt() {
    if (!selectedReceipt) return;
    setReceiptBusy(true);
    setReceiptMessage('');
    try {
      const blob = await createReceiptPng(selectedReceipt);
      const file = new File([blob], `monietar-receipt-${selectedReceipt.id.slice(0, 8)}.png`, { type: 'image/png' });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Monietar transaction receipt', text: 'Transaction recorded with Monietar.' });
        setReceiptMessage('Receipt shared.');
      } else {
        downloadReceiptBlob(blob, selectedReceipt);
        setReceiptMessage('Image downloaded. You can now share it on WhatsApp or another app.');
      }
    } catch (shareError) {
      if (shareError instanceof Error && shareError.name === 'AbortError') return;
      setReceiptMessage(actionableError(shareError, 'Unable to share this receipt.'));
    } finally {
      setReceiptBusy(false);
    }
  }

  async function handleDownloadReceipt() {
    if (!selectedReceipt) return;
    setReceiptBusy(true);
    setReceiptMessage('');
    try {
      const blob = await createReceiptPng(selectedReceipt);
      downloadReceiptBlob(blob, selectedReceipt);
      setReceiptMessage('Receipt image downloaded.');
    } catch (downloadError) {
      setReceiptMessage(actionableError(downloadError, 'Unable to download this receipt.'));
    } finally {
      setReceiptBusy(false);
    }
  }

  async function handlePrintReceipt() {
    if (!selectedReceipt) return;
    const printWindow = window.open('', '_blank', 'width=700,height=900');
    if (!printWindow) {
      setReceiptMessage('Allow pop-ups to print or save this receipt as PDF.');
      return;
    }
    setReceiptBusy(true);
    try {
      const blob = await createReceiptPng(selectedReceipt);
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Could not prepare the receipt for printing.'));
        reader.readAsDataURL(blob);
      });
      printWindow.document.write(`<!doctype html><html><head><title>Monietar receipt</title><style>body{margin:0;padding:24px;background:#f1f5f3;text-align:center}img{display:block;width:min(100%,540px);height:auto;margin:0 auto}@media print{body{padding:0;background:#fff}img{width:100%;max-width:none}}</style></head><body><img src="${dataUrl}" alt="Monietar transaction receipt" /><script>window.onload=()=>window.print();</script></body></html>`);
      printWindow.document.close();
    } catch (printError) {
      printWindow.close();
      setReceiptMessage(actionableError(printError, 'Unable to print this receipt.'));
    } finally {
      setReceiptBusy(false);
    }
  }

  /*
  |--------------------------------------------------------------------------
  | Currency
  |--------------------------------------------------------------------------
  */

  function handleCurrencyChange(
    nextCurrency: Currency
  ) {
    setSelectedCurrency(
      nextCurrency
    );

    setSelectedAccount(
      'All accounts'
    );

    setSelectedCategory(
      'All categories'
    );

    setSelectedTransactions(
      []
    );
  }

  /*
  |--------------------------------------------------------------------------
  | Selection
  |--------------------------------------------------------------------------
  */

  function toggleTransaction(
    id: string
  ) {
    setSelectedTransactions(
      (current) =>
        current.includes(id)
          ? current.filter(
              (item) =>
                item !== id
            )
          : [
              ...current,
              id,
            ]
    );
  }

  function toggleSelectAll() {
    const ids =
      filteredTransactions.map(
        (transaction) =>
          transaction.id
      );

    const allSelected =
      ids.length > 0 &&
      ids.every((id) =>
        selectedTransactions.includes(
          id
        )
      );

    if (allSelected) {
      setSelectedTransactions(
        (current) =>
          current.filter(
            (id) =>
              !ids.includes(id)
          )
      );
    } else {
      setSelectedTransactions(
        (current) =>
          Array.from(
            new Set([
              ...current,
              ...ids,
            ])
          )
      );
    }
  }

  /*
  |--------------------------------------------------------------------------
  | Export
  |--------------------------------------------------------------------------
  */

  async function handleExportTransactions(
    selected: Transaction[],
  ) {
    if (
      !canExport ||
      exportQuotaReached ||
      exporting ||
      selected.length === 0
    ) {
      return;
    }

    setExporting(true);
    setError(null);

    try {
      const response = await fetch('/api/transactions/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transactions: selected }),
      });

      if (!response.ok) {
        const result = (await response.json().catch(() => ({}))) as {
          error?: string;
          upgradeRequired?: boolean;
          quotaReached?: boolean;
          resetAt?: string | null;
        };
        if (result.upgradeRequired) setExportAccessRevoked(true);
        if (result.quotaReached && result.resetAt) {
          const resetAt = Date.parse(result.resetAt);
          if (Number.isFinite(resetAt)) setExportQuotaResetAt(resetAt);
        }
        throw new Error(result.error || 'Unable to export transactions.');
      }

      const blob = await response.blob();
      const disposition = response.headers.get('content-disposition');
      const fileName =
        disposition?.match(/filename="([^"]+)"/i)?.[1] ||
        `monietar-transactions-${getLagosDateString()}.csv`;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (exportError) {
      console.error('Transaction export failed:', exportError);
      setError(
        exportError instanceof Error
          ? exportError.message
          : 'Unable to export transactions.',
      );
    } finally {
      setExporting(false);
    }
  }

  function handleExport() {
    void handleExportTransactions(filteredTransactions);
  }

  function handleExportSelected() {
    const selected = filteredTransactions.filter((transaction) =>
      selectedTransactions.includes(transaction.id),
    );
    void handleExportTransactions(selected);
  }

  const allVisibleSelected =
    filteredTransactions.length >
      0 &&
    filteredTransactions.every(
      (transaction) =>
        selectedTransactions.includes(
          transaction.id
        )
    );

  /*
  |--------------------------------------------------------------------------
  | Render
  |--------------------------------------------------------------------------
  */

  return (
    <main className="min-h-full bg-[#f1f1f1] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="w-full">

        {/* Page Header */}

        <section className="mb-7 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-gray-400">
              Money activity
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl">
                Transactions
              </h2>

              <span className="border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.08em] text-emerald-900">
                {getPlanName(plan)}
              </span>
            </div>

            <p className="mt-2 max-w-xl text-sm leading-6 text-gray-500">
              See all the money coming into and going out of your business.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">

            {/* Currency */}

            <div className="flex h-10 border border-gray-200 bg-white">
              {SUPPORTED_CURRENCIES.map(
                (item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() =>
                      handleCurrencyChange(
                        item
                      )
                    }
                    className={`px-3 text-xs font-semibold transition-colors ${
                      selectedCurrency ===
                      item
                        ? 'bg-emerald-900 text-white'
                        : 'text-gray-500 hover:bg-gray-50'
                    }`}
                  >
                    {item}
                  </button>
                )
              )}
            </div>

            {/* Bank Statement */}

            <button
              type="button"
              onClick={
                openStatementModal
              }
              className="flex h-10 items-center gap-2 border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
            >
              <Upload
                size={15}
                strokeWidth={1.7}
              />
              <span className="hidden sm:inline">
                Add bank statement
              </span>
              <span className="sm:hidden">
                Statement
              </span>
            </button>

            {/* Add Transaction */}

            <button
              type="button"
              onClick={() => openAddTransaction()}
              className="flex h-10 items-center gap-2 bg-emerald-900 px-4 text-sm font-medium text-white transition-colors hover:bg-emerald-800"
            >
              <Plus
                size={15}
                strokeWidth={1.8}
              />
              Add transaction
            </button>

            {/* Period */}

            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setPeriodOpen(
                    (open) =>
                      !open
                  )
                }
                className="flex h-10 items-center gap-2 border border-gray-200 bg-white px-3 text-sm text-gray-700 transition-colors hover:bg-gray-50"
                aria-expanded={
                  periodOpen
                }
                aria-haspopup="listbox"
              >
                <CalendarDays
                  size={15}
                  strokeWidth={1.7}
                />

                <span>
                  {period.label}
                </span>

                <ChevronDown
                  size={14}
                  strokeWidth={1.7}
                  className={`text-gray-400 transition-transform ${
                    periodOpen
                      ? 'rotate-180'
                      : ''
                  }`}
                />
              </button>

              {periodOpen && (
                <div className="absolute right-0 z-30 mt-2 w-44 border border-gray-200 bg-white py-1 shadow-sm">
                  {periods.map(
                    (item) => (
                      <button
                        key={
                          item.key
                        }
                        type="button"
                        onClick={() => {
                          setSelectedPeriod(
                            item.key
                          );
                          setPeriodOpen(
                            false
                          );
                        }}
                        className={`flex w-full px-3 py-2.5 text-left text-xs transition-colors ${
                          selectedPeriod ===
                          item.key
                            ? 'bg-emerald-50 font-medium text-emerald-900'
                            : 'text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        {
                          item.label
                        }
                      </button>
                    )
                  )}
                </div>
              )}
            </div>

            {/* Export */}

            <button
              type="button"
              onClick={
                handleExport
              }
              disabled={
                !canExport || exportQuotaReached || exporting
              }
              className="flex h-10 items-center gap-2 border border-gray-200 bg-white px-3 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
              title={exportTitle}
            >
              {canExport && !exportQuotaReached ? (
                <Download
                  size={15}
                  strokeWidth={1.7}
                />
              ) : (
                <Lock
                  size={14}
                  strokeWidth={1.7}
                />
              )}

              <span className="hidden sm:inline">
                {exporting ? 'Exporting…' : 'Export'}
              </span>
            </button>
          </div>
        </section>

        <OfflineQueueNotice
          entries={offlineQueue.entries}
          isOnline={offlineQueue.isOnline}
          syncing={offlineQueue.syncing}
          onRetry={() => { void offlineQueue.syncNow(); }}
        />

        {/* Error */}

        {error && (
          <div className="mb-6 border border-red-200 bg-red-50 px-4 py-3">
            <p className="text-xs leading-5 text-red-700">
              {error}
            </p>
          </div>
        )}

        {/* Summary */}

        <section className="mb-6 grid grid-cols-1 gap-px border border-gray-200 bg-gray-200 sm:grid-cols-2 xl:grid-cols-4">
          <TransactionMetric
            label="Money in"
            value={
              loading
                ? '—'
                : formatCurrency(
                    totalMoneyIn,
                    selectedCurrency
                  )
            }
            description={`Total money received in ${selectedCurrency} during ${period.label.toLowerCase()}.`}
            icon={
              ArrowDownRight
            }
            positive
          />

          <TransactionMetric
            label="Money out"
            value={
              loading
                ? '—'
                : formatCurrency(
                    totalMoneyOut,
                    selectedCurrency
                  )
            }
            description={`Total money spent in ${selectedCurrency} during ${period.label.toLowerCase()}.`}
            icon={
              ArrowUpRight
            }
          />

          <TransactionMetric
            label="Money left"
            value={
              loading
                ? '—'
                : formatCurrency(
                    Math.abs(
                      netMovement
                    ),
                    selectedCurrency
                  )
            }
            description={
              netMovement >=
              0
                ? 'More money came in than went out.'
                : 'More money went out than came in.'
            }
            icon={
              netMovement >=
              0
                ? TrendingUp
                : TrendingDown
            }
            positive={
              netMovement >=
              0
            }
          />

          <TransactionMetric
            label="Transactions"
            value={
              loading
                ? '—'
                : filteredTransactions.length.toLocaleString()
            }
            description={`Showing ${selectedCurrency} activity for ${period.label.toLowerCase()}.`}
            icon={
              BarChart3
            }
            neutral
          />
        </section>

        {/* Main Layout */}

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.8fr)]">

          {/* Left */}

          <div className="space-y-6">

            {/* Chart */}

            <section className="w-full max-w-none border border-gray-200 bg-white">
              <div className="flex items-center justify-between border-b border-gray-200 px-5 py-5 sm:px-6">
                <div>
                  <p className="text-sm font-semibold text-gray-900">
                    Money In &amp; Out
                  </p>

                  <p className="mt-1 text-xs text-gray-400">
                    {selectedCurrency} movement for{' '}
                    {period.label.toLowerCase()}.
                  </p>
                </div>

                <div className="flex items-center gap-3 text-[10px] text-gray-400">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 bg-emerald-900" />
                    Money in
                  </span>

                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 bg-red-600" />
                    Money out
                  </span>
                </div>
              </div>

              <div className="p-5 sm:p-6">
                {loading ? (
                  <div className="flex h-64 items-end gap-3">
                    {Array.from(
                      {
                        length: 8,
                      }
                    ).map(
                      (_, index) => (
                        <div
                          key={
                            index
                          }
                          className="flex-1 animate-pulse bg-gray-100"
                          style={{
                            height: `${30 + (index % 4) * 15}%`,
                          }}
                        />
                      )
                    )}
                  </div>
                ) : chartPoints.length ===
                  0 ? (
                  <div className="flex h-64 items-center justify-center">
                    <div className="text-center">
                      <p className="text-sm font-medium text-gray-900">
                        No activity yet
                      </p>

                      <p className="mt-1 text-xs text-gray-400">
                        Add a manual transaction or import an NGN bank statement.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={chartPoints} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                        <defs>
                          <linearGradient id="transactions-income-fill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#16A34A" stopOpacity={0.24} />
                            <stop offset="95%" stopColor="#16A34A" stopOpacity={0.02} />
                          </linearGradient>
                          <linearGradient id="transactions-expense-fill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#DC2626" stopOpacity={0.20} />
                            <stop offset="95%" stopColor="#DC2626" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid vertical={false} stroke="#E5E7EB" strokeDasharray="3 3" />
                        <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#6B7280', fontSize: 10 }} tickMargin={9} minTickGap={18} />
                        <YAxis width={54} domain={[0, 'auto']} axisLine={false} tickLine={false} tickCount={4} tick={{ fill: '#9CA3AF', fontSize: 9 }} tickFormatter={(value: number) => value >= 1000000 ? `${(value / 1000000).toFixed(1)}m` : value >= 1000 ? `${(value / 1000).toFixed(0)}k` : String(value)} />
                        <Tooltip
                          cursor={{ stroke: '#CBD5E1', strokeDasharray: '4 4' }}
                          content={({ active, payload, label }) => active && payload?.length ? (
                            <div className="border border-gray-200 bg-white px-3 py-2 shadow-lg">
                              <p className="mb-2 text-[10px] font-semibold text-gray-500">{label}</p>
                              {payload.map((item) => (
                                <p key={String(item.dataKey)} className="text-xs font-medium" style={{ color: item.color }}>
                                  {item.dataKey === 'moneyIn' ? 'Money received' : 'Money spent'}: {formatCurrency(Number(item.value || 0), selectedCurrency)}
                                </p>
                              ))}
                            </div>
                          ) : null}
                        />
                        <Area type="monotone" dataKey="moneyIn" name="Money received" stroke="#16A34A" strokeWidth={2.5} fill="url(#transactions-income-fill)" activeDot={{ r: 4 }} />
                        <Area type="monotone" dataKey="moneyOut" name="Money spent" stroke="#DC2626" strokeWidth={2.5} fill="url(#transactions-expense-fill)" activeDot={{ r: 4 }} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </section>

            {/* Transactions */}

            <section className="border border-gray-200 bg-white">

              {/* Toolbar */}

              <div className="border-b border-gray-200 px-5 py-5 sm:px-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">

                  <div>
                    <p className="text-sm font-semibold text-gray-900">
                      Transaction ledger
                    </p>

                    <p className="mt-1 text-xs text-gray-400">
                      {selectedCurrency} transactions for{' '}
                      {period.label.toLowerCase()}.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">

                    <button
                      type="button"
                      onClick={() =>
                        setFilterOpen(
                          (open) =>
                            !open
                        )
                      }
                      className={`flex h-9 items-center gap-2 border px-3 text-xs font-medium transition-colors ${
                        filterOpen
                          ? 'border-emerald-900 bg-emerald-50 text-emerald-900'
                          : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      <SlidersHorizontal
                        size={14}
                        strokeWidth={
                          1.7
                        }
                      />
                      Filters
                    </button>

                    <div className="relative">
                      <Search
                        size={14}
                        strokeWidth={
                          1.7
                        }
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                      />

                      <input
                        type="search"
                        value={
                          search
                        }
                        onChange={(
                          event
                        ) =>
                          setSearch(
                            event
                              .target
                              .value
                          )
                        }
                        placeholder="Search transactions..."
                        className="h-9 w-full border border-gray-200 bg-white pl-9 pr-3 text-xs text-gray-700 outline-none placeholder:text-gray-400 focus:border-emerald-900 sm:w-64"
                      />
                    </div>
                  </div>
                </div>

                {filterOpen && (
                  <div className="mt-5 grid grid-cols-1 gap-4 border-t border-gray-100 pt-5 sm:grid-cols-2 lg:grid-cols-3">

                    <FilterSelect
                      label="Category"
                      value={
                        selectedCategory
                      }
                      options={
                        categoryOptions
                      }
                      onChange={
                        setSelectedCategory
                      }
                    />

                    <FilterSelect
                      label="Account"
                      value={
                        selectedAccount
                      }
                      options={
                        accountOptions
                      }
                      onChange={
                        setSelectedAccount
                      }
                    />

                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={() => {
                          setSearch(
                            ''
                          );
                          setSelectedCategory(
                            'All categories'
                          );
                          setSelectedAccount(
                            'All accounts'
                          );
                        }}
                        className="h-9 w-full border border-gray-200 bg-white px-3 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-50"
                      >
                        Clear filters
                      </button>
                    </div>
                  </div>
                )}

                {selectedTransactions.length >
                  0 && (
                  <div className="mt-4 flex flex-col gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-gray-500">
                      {
                        selectedTransactions.length
                      }{' '}
                      selected
                    </p>

                    <button
                      type="button"
                      onClick={
                        handleExportSelected
                      }
                      disabled={
                        !canExport || exportQuotaReached || exporting
                      }
                      title={exportTitle}
                      className="flex h-8 items-center justify-center gap-2 border border-gray-200 bg-white px-3 text-xs font-medium text-gray-600 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {canExport && !exportQuotaReached ? (
                        <Download
                          size={
                            13
                          }
                        />
                      ) : (
                        <Lock
                          size={
                            13
                          }
                        />
                      )}
                      Export selected
                    </button>
                  </div>
                )}
              </div>

              {/* Desktop */}

              <div className="hidden max-h-[620px] w-full overflow-auto md:block">
                <table className="w-full min-w-[760px] border-collapse">
                  <thead className="sticky top-0 z-10 bg-gray-50">
                    <tr className="border-b border-gray-100 bg-gray-50/95">
                      <th className="w-12 px-5 py-3 text-left">
                        <input
                          type="checkbox"
                          checked={
                            allVisibleSelected
                          }
                          onChange={
                            toggleSelectAll
                          }
                          className="h-3.5 w-3.5 accent-emerald-900"
                          aria-label="Select all visible transactions"
                        />
                      </th>

                      <th className="px-3 py-3 text-left text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
                        Transaction
                      </th>

                      <th className="px-3 py-3 text-left text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
                        Category
                      </th>

                      <th className="px-3 py-3 text-left text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
                        Account
                      </th>

                      <th className="px-3 py-3 text-right text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
                        Amount
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-gray-100">
                    {loading ? (
                      Array.from(
                        {
                          length: 6,
                        }
                      ).map(
                        (
                          _,
                          index
                        ) => (
                          <tr
                            key={
                              index
                            }
                          >
                            <td className="px-5 py-4">
                              <div className="h-3 w-3 animate-pulse bg-gray-100" />
                            </td>

                            <td className="px-3 py-4">
                              <div className="h-4 w-40 animate-pulse bg-gray-100" />
                              <div className="mt-2 h-2.5 w-24 animate-pulse bg-gray-100" />
                            </td>

                            <td className="px-3 py-4">
                              <div className="h-4 w-20 animate-pulse bg-gray-100" />
                            </td>

                            <td className="px-3 py-4">
                              <div className="h-4 w-24 animate-pulse bg-gray-100" />
                            </td>

                            <td className="px-3 py-4 text-right">
                              <div className="ml-auto h-4 w-24 animate-pulse bg-gray-100" />
                            </td>
                          </tr>
                        )
                      )
                    ) : filteredTransactions.length ===
                      0 ? (
                      <tr>
                        <td
                          colSpan={
                            5
                          }
                        >
                          <div className="px-5 py-16 text-center">
                            <EmptyTransactions
                              onAdd={
                                openAddTransaction
                              }
                              onImport={
                                openStatementModal
                              }
                            />
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredTransactions.map(
                        (
                          transaction
                        ) => (
                          <tr
                            key={
                              transaction.id
                            }
                            className="cursor-pointer transition-colors hover:bg-gray-50/70 focus-within:bg-gray-50/70"
                            onClick={() => { setSelectedReceipt(transaction); setReceiptMessage(''); }}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedReceipt(transaction); setReceiptMessage(''); } }}
                          >
                            <td className="px-5 py-4">
                              <input
                                                              type="checkbox"
                                onClick={(event) => event.stopPropagation()}
                                checked={selectedTransactions.includes(
                                  transaction.id
                                )}
                                onChange={() =>
                                  toggleTransaction(
                                    transaction.id
                                  )
                                }
                                className="h-3.5 w-3.5 accent-emerald-900"
                                aria-label={`Select ${transaction.description}`}
                              />
                            </td>

                            <td className="px-3 py-4">
                              <div className="flex items-center gap-3">
                                <div
                                  className={`flex h-9 w-9 shrink-0 items-center justify-center ${
                                    transaction.type ===
                                    'income'
                                      ? 'bg-emerald-50 text-emerald-900'
                                      : 'bg-gray-100 text-gray-500'
                                  }`}
                                >
                                  {transaction.type ===
                                  'income' ? (
                                    <ArrowDownRight
                                      size={
                                        16
                                      }
                                      strokeWidth={
                                        1.7
                                      }
                                    />
                                  ) : (
                                    <ArrowUpRight
                                      size={
                                        16
                                      }
                                      strokeWidth={
                                        1.7
                                      }
                                    />
                                  )}
                                </div>

                                <div className="min-w-0">
                                  <p className="max-w-[260px] truncate text-sm font-medium text-gray-900">
                                    {
                                      transaction.description
                                    }
                                  </p>
                                  {transaction.correctedAmount !== undefined && (
                                    <span className="mt-1 inline-block max-w-full truncate border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-900" title={transaction.correctionReason}>
                                      Corrected to {formatCurrency(transaction.correctedAmount, transaction.currency)}
                                    </span>
                                  )}

                                  <div className="mt-1 flex flex-wrap items-center gap-2">
                                    <span className="text-[10px] text-gray-400">
                                      {
                                        transaction.reference
                                      }
                                    </span>

                                    <span className="text-[10px] text-gray-300">
                                      •
                                    </span>

                                    <span className="text-[10px] text-gray-400">
                                      {
                                        transaction.source ===
                                        'manual'
                                          ? 'Manual'
                                          : transaction.source ===
                                              'statement_import'
                                            ? 'Statement import'
                                            : transaction.source ===
                                                'bank_sync'
                                              ? 'Legacy synced record'
                                              : transaction.source ===
                                                  'inventory_sale'
                                                ? 'Inventory sale'
                                              : transaction.source
                                      }
                                    </span>

                                    <span className="text-[10px] text-gray-300">
                                      •
                                    </span>

                                    <span className="text-[10px] text-gray-400">
                                      {transaction.currency}
                                    </span>
                                    <span className="text-[10px] text-gray-300">•</span>
                                    <span className="text-[10px] text-gray-400">
                                      {formatTransactionExchangeRate(transaction)}
                                    </span>
                                    <span className="text-[10px] text-gray-300">•</span>
                                    <span className="text-[10px] text-gray-400">
                                      {formatTransactionDate(transaction.date)}
                                    </span>
                                    <span className="text-[10px] text-gray-300">•</span>
                                    <span className="text-[10px] text-gray-400">Recorded {formatEntryTimestamp(transaction.createdAt)}</span>
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="px-3 py-4">
                              <span className="inline-flex bg-gray-50 px-2 py-1 text-[10px] font-medium text-gray-600">
                                {
                                  transaction.category
                                }
                              </span>
                            </td>

                            <td className="px-3 py-4">
                              <span className="text-xs text-gray-500">
                                {
                                  transaction.accountLabel
                                }
                              </span>
                            </td>

                            <td className="px-3 py-4 text-right">
                              <p
                                className={`text-sm font-semibold ${
                                  transaction.type ===
                                  'income'
                                    ? 'text-emerald-900'
                                    : 'text-gray-900'
                                }`}
                              >
                                {transaction.type ===
                                'income'
                                  ? '+'
                                  : '-'}
                                {
                                  formatCurrency(
                                    transaction.amount,
                                    transaction.currency
                                  )
                                }
                              </p>
                              {transaction.currency === 'XOF' &&
                                transaction.hasValidConversion &&
                                transaction.amountBase !== null && (
                                  <p className="mt-1 text-[10px] text-gray-400">
                                    NGN equivalent: {formatCurrency(transaction.amountBase)}
                                  </p>
                                )}
                            </td>
                          </tr>
                        )
                      )
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile */}

              <div className="max-h-[620px] divide-y divide-gray-100 overflow-y-auto md:hidden">
                {loading ? (
                  Array.from(
                    {
                      length: 5,
                    }
                  ).map(
                    (
                      _,
                      index
                    ) => (
                      <div
                        key={
                          index
                        }
                        className="px-5 py-5"
                      >
                        <div className="h-4 w-44 animate-pulse bg-gray-100" />
                        <div className="mt-3 h-3 w-28 animate-pulse bg-gray-100" />
                      </div>
                    )
                  )
                ) : filteredTransactions.length ===
                  0 ? (
                  <div className="px-5 py-16 text-center">
                    <EmptyTransactions
                      onAdd={
                        openAddTransaction
                      }
                      onImport={
                        openStatementModal
                      }
                    />
                  </div>
                ) : (
                  filteredTransactions.map(
                    (
                      transaction
                    ) => (
                      <div
                        key={
                          transaction.id
                        }
                        className="cursor-pointer overflow-hidden px-4 py-4 transition-colors hover:bg-gray-50/70 sm:px-5"
                        role="button"
                        tabIndex={0}
                        onClick={() => { setSelectedReceipt(transaction); setReceiptMessage(''); }}
                        onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedReceipt(transaction); setReceiptMessage(''); } }}
                      >
                        <div className="flex min-w-0 items-start justify-between gap-2 sm:gap-3">
                          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
                            <input
                              type="checkbox"
                              onClick={(event) => event.stopPropagation()}
                              checked={selectedTransactions.includes(
                                transaction.id
                              )}
                              onChange={() =>
                                toggleTransaction(
                                  transaction.id
                                )
                              }
                              className="h-3.5 w-3.5 shrink-0 accent-emerald-900"
                              aria-label={`Select ${transaction.description}`}
                            />

                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center ${
                                transaction.type ===
                                'income'
                                  ? 'bg-emerald-50 text-emerald-900'
                                  : 'bg-gray-100 text-gray-500'
                              }`}
                            >
                              {transaction.type ===
                              'income' ? (
                                <ArrowDownRight
                                  size={
                                    16
                                  }
                                  strokeWidth={
                                    1.7
                                  }
                                />
                              ) : (
                                <ArrowUpRight
                                  size={
                                    16
                                  }
                                  strokeWidth={
                                    1.7
                                  }
                                />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-gray-900">
                                {
                                  transaction.description
                                }
                              </p>
                              {transaction.correctedAmount !== undefined && (
                                <span className="mt-1 inline-block max-w-full truncate border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-900" title={transaction.correctionReason}>
                                  Corrected to {formatCurrency(transaction.correctedAmount, transaction.currency)}
                                </span>
                              )}

                              <p className="mt-1 truncate text-[10px] text-gray-400" title={`${transaction.category} · ${transaction.accountLabel}`}>
                                {
                                  transaction.category
                                }{' '}
                                ·{' '}
                                {
                                  transaction.accountLabel
                                }
                              </p>
                            </div>
                          </div>

                          <div className="min-w-0 max-w-[43%] shrink text-right">
                            <p
                              className={`break-all text-xs font-semibold sm:text-sm ${
                                transaction.type ===
                                'income'
                                  ? 'text-emerald-900'
                                  : 'text-gray-900'
                              }`}
                            >
                              {transaction.type ===
                              'income'
                                ? '+'
                                : '-'}
                              {
                                formatCurrency(
                                  transaction.amount,
                                  transaction.currency
                                )
                              }
                            </p>
                            {transaction.currency === 'XOF' &&
                              transaction.hasValidConversion &&
                              transaction.amountBase !== null && (
                                <p className="mt-1 text-[10px] text-gray-400">
                                  NGN equivalent: {formatCurrency(transaction.amountBase)}
                                </p>
                              )}
                          </div>
                        </div>

                        <div className="mt-3 flex min-w-0 flex-col gap-2 pl-[58px] sm:flex-row sm:items-center sm:justify-between sm:pl-[84px]">
                          <span className="truncate text-[10px] text-gray-400">
                            {
                              transaction.reference
                            }
                          </span>

                          <span className="max-w-full break-words text-left text-[10px] text-gray-400 sm:max-w-[55%] sm:text-right">
                            <span className="block">{transaction.currency}</span>
                            <span className="block">{formatTransactionExchangeRate(transaction)}</span>
                            <span className="block">{formatTransactionDate(transaction.date)}</span>
                            <span className="block">Recorded {formatEntryTimestamp(transaction.createdAt)}</span>
                          </span>
                        </div>
                      </div>
                    )
                  )
                )}
              </div>

              {/* Footer */}

              <div className="flex flex-col gap-2 border-t border-gray-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <p className="text-[10px] text-gray-400">
                  Showing{' '}
                  {
                    filteredTransactions.length
                  }{' '}
                  of{' '}
                  {
                    transactions.filter(
                      (
                        transaction
                      ) =>
                        transaction.currency ===
                        selectedCurrency
                    ).length
                  }{' '}
                  {selectedCurrency}{' '}
                  transactions
                </p>

                <div className="flex items-center gap-4 text-[10px]">
                  <span className="text-gray-400">
                    Money left
                  </span>

                  <span
                    className={`font-semibold ${
                      netMovement >=
                      0
                        ? 'text-emerald-900'
                        : 'text-red-600'
                    }`}
                  >
                    {netMovement >=
                    0
                      ? '+'
                      : '-'}
                    {
                      formatCurrency(
                        Math.abs(
                          netMovement
                        ),
                        selectedCurrency
                      )
                    }
                  </span>
                </div>
              </div>
            </section>
          </div>

          {/* Right Column */}

          <div className="space-y-6">

            {/* Insight */}

            <section className="border border-gray-200 bg-emerald-900 text-white">
              <div className="border-b border-white/10 px-5 py-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold">
                      Monietar Insight
                    </p>

                    <p className="mt-1 text-xs text-emerald-200">
                      Based on your money activity
                    </p>
                  </div>

                  <div className="flex h-9 w-9 items-center justify-center border border-white/10 bg-white/5">
                    <Zap
                      size={17}
                      strokeWidth={
                        1.7
                      }
                    />
                  </div>
                </div>
              </div>

              <div className="p-5">
                <p className="text-lg font-medium leading-7">
                  {
                    insightHeadline
                  }
                </p>

                <p className="mt-4 text-sm leading-6 text-emerald-100">
                  {
                    insightDescription
                  }

                  {largestExpenseCategory &&
                    ` ${largestExpenseCategory[0]} is where you spent the most during this period, at ${formatCurrency(
                      largestExpenseCategory[1],
                      selectedCurrency
                    )}.`}

                  {!largestExpenseCategory &&
                    largestIncomeCategory &&
                    ` ${largestIncomeCategory[0]} brought in the most money during this period, at ${formatCurrency(
                      largestIncomeCategory[1],
                      selectedCurrency
                    )}.`}
                </p>

                <div className="mt-7 border-t border-white/10 pt-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-emerald-200">
                      Money left
                    </span>

                    <span className="text-sm font-semibold">
                      {netMovement >=
                      0
                        ? '+'
                        : '-'}
                      {
                        formatCurrency(
                          Math.abs(
                            netMovement
                          ),
                          selectedCurrency
                        )
                      }
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* Money Movement */}

            <section className="border border-gray-200 bg-white">
              <div className="border-b border-gray-200 px-5 py-5">
                <p className="text-sm font-semibold text-gray-900">
                  Money In &amp; Out
                </p>

                <p className="mt-1 text-xs text-gray-400">
                  See how much money came in and went out.
                </p>
              </div>

              <div className="p-5">
                <MovementRow
                  icon={
                    ArrowDownRight
                  }
                  label="Money in"
                  value={formatCurrency(
                    totalMoneyIn,
                    selectedCurrency
                  )}
                  percentage={
                    totalMoneyIn >
                    0
                      ? 100
                      : 0
                  }
                  positive
                />

                <MovementRow
                  icon={
                    ArrowUpRight
                  }
                  label="Money out"
                  value={formatCurrency(
                    totalMoneyOut,
                    selectedCurrency
                  )}
                  percentage={
                    totalMoneyIn >
                    0
                      ? Math.round(
                          (totalMoneyOut /
                            totalMoneyIn) *
                            100
                        )
                      : 0
                  }
                />

                <div className="mt-5 border-t border-gray-100 pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-gray-400">
                      Money left
                    </span>

                    <span
                      className={`text-sm font-semibold ${
                        netMovement >=
                        0
                          ? 'text-emerald-900'
                          : 'text-red-600'
                      }`}
                    >
                      {netMovement >=
                      0
                        ? '+'
                        : '-'}
                      {
                        formatCurrency(
                          Math.abs(
                            netMovement
                          ),
                          selectedCurrency
                        )
                      }
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* Quick Actions */}

            <section className="border border-gray-200 bg-white">
              <div className="border-b border-gray-200 px-5 py-5">
                <p className="text-sm font-semibold text-gray-900">
                  Quick actions
                </p>

                <p className="mt-1 text-xs text-gray-400">
                  Do common tasks quickly.
                </p>
              </div>

              <div className="divide-y divide-gray-100">

                <button
                  type="button"
                  onClick={() => openAddTransaction()}
                  className="flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-gray-50"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center bg-gray-50 text-gray-500">
                      <Receipt
                        size={15}
                        strokeWidth={
                          1.7
                        }
                      />
                    </div>

                    <div>
                      <p className="text-xs font-medium text-gray-900">
                        Add transaction
                      </p>

                      <p className="mt-0.5 text-[10px] text-gray-400">
                        Add money in or money out
                      </p>
                    </div>
                  </div>

                  <ArrowRight
                    size={14}
                    strokeWidth={
                      1.7
                    }
                    className="text-gray-400"
                  />
                </button>

                <button
                  type="button"
                  onClick={
                    openStatementModal
                  }
                  className="flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-gray-50"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center bg-gray-50 text-gray-500">
                      <FileText
                        size={15}
                        strokeWidth={
                          1.7
                        }
                      />
                    </div>

                    <div>
                      <p className="text-xs font-medium text-gray-900">
                        Add bank statement
                      </p>

                      <p className="mt-0.5 text-[10px] text-gray-400">
                        Import an NGN PDF or spreadsheet statement
                      </p>
                    </div>
                  </div>

                  <ArrowRight
                    size={14}
                    strokeWidth={
                      1.7
                    }
                    className="text-gray-400"
                  />
                </button>

              </div>
            </section>
          </div>
        </div>
      </div>

      {/* ================================================================== */}

      {/* ================================================================== */}

{/* ================================================================== */}
{/* Premium Monietar Transaction Receipt */}
{/* ================================================================== */}

{selectedReceipt && (
  <div
    className="fixed inset-0 z-[60] flex items-end justify-center bg-[#07130f]/65 p-0 backdrop-blur-sm sm:items-center sm:p-6"
    onMouseDown={(event) => {
      if (event.target === event.currentTarget) {
        setSelectedReceipt(null);
      }
    }}
  >
    <div className="max-h-[94vh] w-full max-w-lg overflow-y-auto rounded-t-[28px] bg-[#f8f8f2] sm:rounded-[28px]">

      {/* Modal toolbar */}
      <div className="sticky top-0 z-20 flex items-center justify-between border-b border-gray-100 bg-white/95 px-5 py-4 backdrop-blur">
        <div>
          <p className="text-sm font-semibold text-gray-900">
            Transaction receipt
          </p>
          <p className="mt-0.5 text-[11px] text-gray-400">
            Your Monietar transaction record
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSelectedReceipt(null)}
          aria-label="Close receipt"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-gray-100 text-gray-500 transition hover:bg-gray-200"
        >
          <X size={17} />
        </button>
      </div>

      <div className="px-4 py-5 sm:px-6">

        {/* Receipt card */}
        <div className="overflow-hidden rounded-[24px] border border-[#e5e9e3] bg-[#fffef9]">

          {/* Green curved brand header */}
          <div className="relative h-[154px] overflow-hidden bg-[#07543f] px-6 pt-6 text-white">
            <div className="absolute -right-12 -top-24 h-64 w-64 rounded-full bg-[#14745a]/50" />
            <div className="absolute -left-20 top-16 h-48 w-48 rounded-full bg-[#0a654b]/50" />

            <div className="relative z-10 flex items-start justify-between gap-4">
              <div className="flex ">
                <Image
              src="https://res.cloudinary.com/dzibfknxq/image/upload/v1768783064/Artboard_23_hn5kno.png"
              alt="Monietar"
              width={122}
              height={42}
              priority
              className="shrink-0"
            />
              </div>

              <div className="pt-1 text-right">
                <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-emerald-100/80">
                  Transaction date
                </p>
                <p className="mt-1 text-sm font-semibold text-white">
                  {formatTransactionDate(selectedReceipt.date)}
                </p>
              </div>
            </div>

            {/* Curved lower edge */}
            <svg
              className="absolute bottom-[-1px] left-0 h-[48px] w-full"
              viewBox="0 0 600 60"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M0 25 C115 -20 210 48 330 30 C445 12 510 65 600 12 L600 60 L0 60 Z"
                fill="#fffef9"
              />
            </svg>
          </div>

          {/* Amount and transaction status */}
          <div className="px-5 pb-7 pt-2 text-center sm:px-8">
            <div
              className={`mx-auto flex h-[68px] w-[68px] items-center justify-center rounded-full ${
                selectedReceipt.type === 'income'
                  ? 'bg-[#e2f7df] text-[#087a55]'
                  : 'bg-[#fcebea] text-[#c2413b]'
              }`}
            >
              {selectedReceipt.type === 'income' ? (
                <ArrowDownRight size={34} strokeWidth={2.2} />
              ) : (
                <ArrowUpRight size={34} strokeWidth={2.2} />
              )}
            </div>

            <h2 className="mt-5 text-[25px] font-bold tracking-tight text-[#102c2a] sm:text-[28px]">
              {selectedReceipt.type === 'income'
                ? 'Money received.'
                : 'Money spent.'}
            </h2>

            <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-gray-500">
              {selectedReceipt.type === 'income'
                ? 'Your income has been successfully recorded in your account.'
                : 'Your expense has been successfully recorded in your account.'}
            </p>

            <p
              className={`mt-5 break-words text-[clamp(28px,7vw,43px)] font-extrabold leading-tight tracking-[-0.04em] ${
                selectedReceipt.type === 'income'
                  ? 'text-[#087a55]'
                  : 'text-[#172b2a]'
              }`}
            >
              {selectedReceipt.type === 'income' ? '+' : '-'}
              {formatCurrency(
                selectedReceipt.amount,
                selectedReceipt.currency
              )}
            </p>

            <div className="mt-5 flex justify-center">
              <span
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-[11px] font-bold ${
                  selectedReceipt.type === 'income'
                    ? 'bg-[#e1f8df] text-[#087449]'
                    : 'bg-gray-100 text-gray-700'
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full ${
                    selectedReceipt.type === 'income'
                      ? 'bg-[#07865a] text-white'
                      : 'bg-gray-500 text-white'
                  }`}
                >
                  <Check size={12} strokeWidth={3} />
                </span>
                {selectedReceipt.type === 'income'
                  ? 'INCOME RECORDED'
                  : 'EXPENSE RECORDED'}
              </span>
            </div>
          </div>

          {/* Transaction breakdown */}
          <div className="mx-4 mb-4 rounded-[22px] border border-[#edf0eb] bg-white px-5 py-5 sm:mx-5 sm:px-6">

            <div className="flex items-center justify-between gap-3 border-b border-gray-100 pb-4">
              <h3 className="text-[17px] font-bold tracking-tight text-[#17213b]">
                Transaction Breakdown
              </h3>

              <span className="rounded-full bg-[#f0f3f3] px-3 py-1.5 text-[10px] font-bold text-[#294044]">
                {selectedReceipt.currency}
              </span>
            </div>

            <div className="space-y-3.5 py-5">
              {[
                ['Description', selectedReceipt.description || '—'],
                ['Category', selectedReceipt.category || '—'],
                [
                  'Account',
                  getReceiptAccountLabel(selectedReceipt) || 'No account',
                ],
                [
                  'Date',
                  formatTransactionDate(selectedReceipt.date),
                ],
                [
                  'Recorded on',
                  formatEntryTimestamp(selectedReceipt.createdAt),
                ],
                [
                  'Reference',
                  selectedReceipt.reference || selectedReceipt.id || '—',
                ],
                [
                  'Source',
                  selectedReceipt.source === 'bank_sync'
                    ? 'Legacy synced record'
                    : selectedReceipt.source === 'statement_import'
                      ? 'Statement import'
                      : selectedReceipt.source === 'inventory_sale'
                        ? 'Inventory sale'
                        : 'Manual entry',
                ],
                ...(selectedReceipt.currency === 'XOF'
                  ? [
                      [
                        'Agreed exchange rate',
                        selectedReceipt.hasValidConversion &&
                        selectedReceipt.exchangeRate !== null
                          ? `₦${selectedReceipt.exchangeRate.toLocaleString('en-NG')} per XOF`
                          : 'Not recorded',
                      ],
                      [
                        'NGN equivalent',
                        selectedReceipt.hasValidConversion &&
                        selectedReceipt.amountBase !== null
                          ? formatCurrency(selectedReceipt.amountBase, 'NGN')
                          : 'Not available',
                      ],
                    ]
                  : []),
                ...(selectedReceipt.notes
                  ? [['Notes', selectedReceipt.notes]]
                  : []),
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex items-start justify-between gap-4"
                >
                  <span className="shrink-0 text-xs text-[#747b80]">
                    {label}
                  </span>

                  <span className="max-w-[62%] break-words text-right text-xs font-semibold leading-5 text-[#111a35]">
                    {value}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-start justify-between gap-3 border-t border-gray-100 pt-4">
              <span className="text-xs text-[#747b80]">
                Record status
              </span>

              <span className="inline-flex items-center gap-2 text-right text-xs font-semibold text-[#087449]">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#07865a] text-white">
                  <Check size={12} strokeWidth={3} />
                </span>
                Successfully recorded
              </span>
            </div>
            {selectedReceipt.correctedAmount !== undefined && (
              <div className="mt-4 border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs font-semibold text-amber-950">Correction history</p>
                <p className="mt-1 text-xs leading-5 text-amber-900">
                  Original: {formatCurrency(selectedReceipt.amount, selectedReceipt.currency)}. Corrected to {formatCurrency(selectedReceipt.correctedAmount, selectedReceipt.currency)}.
                </p>
                {selectedReceipt.correctionReason && <p className="mt-1 break-words text-xs leading-5 text-amber-900">Reason: {selectedReceipt.correctionReason}</p>}
              </div>
            )}
          </div>

          {/* Receipt disclaimer */}
          <div className="px-6 pb-5 pt-1">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-gray-400 text-gray-500">
                <span className="text-sm font-semibold">i</span>
              </div>

              <p className="text-[11px] leading-[1.65] text-gray-500">
                This receipt documents a transaction recorded in Monietar.
                It is not independent confirmation of a bank transfer or
                payment.
              </p>
            </div>
          </div>

          {/* Receipt bottom brand line */}
          <div className="mx-5 border-t border-gray-200" />

          <div className="px-6 py-5 text-center">
            <p className="text-[11px] font-semibold tracking-wide text-[#07543f]">
              monietar.com.ng
            </p>
          </div>
        </div>

        {/* Receipt actions */}
        {receiptMessage && (
          <p className="mt-3 text-center text-xs text-gray-500">
            {receiptMessage}
          </p>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleShareReceipt}
            disabled={receiptBusy}
            className="flex h-12 items-center justify-center gap-2 rounded-xl bg-[#07543f] text-xs font-semibold text-white transition hover:bg-[#064331] disabled:opacity-60"
          >
            <Upload size={15} />
            Share receipt
          </button>

          <button
            type="button"
            onClick={handleDownloadReceipt}
            disabled={receiptBusy}
            className="flex h-12 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-60"
          >
            <Download size={15} />
            Download PNG
          </button>

          <button
            type="button"
            onClick={handlePrintReceipt}
            disabled={receiptBusy}
            className="col-span-2 flex h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-600 transition hover:bg-gray-50 disabled:opacity-60"
          >
            <FileText size={15} />
            Print / Save as PDF
          </button>

          {(!selectedReceipt.reference.startsWith('CSP-') || selectedReceipt.correctedAmount === undefined) && !/^(REV-|CSREV-|REVSALE-|CORR-|ADJ-)/i.test(selectedReceipt.reference) && (
            <button
              type="button"
              onClick={() => {
                setReversalTarget(selectedReceipt);
                setReversalCorrectAmount(String(selectedReceipt.correctedAmount ?? selectedReceipt.amount));
                setReversalReason('');
                setReversalError('');
                setReversalIdempotencyKey(crypto.randomUUID());
                setSelectedReceipt(null);
              }}
              className="col-span-2 flex h-11 items-center justify-center gap-2 border border-red-200 bg-red-50 text-xs font-semibold text-red-800 transition hover:bg-red-100"
            >
              Correct this entry
            </button>
          )}
        </div>
      </div>
    </div>
  </div>
)}

{reversalTarget && (
  <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="transaction-reversal-title">
    <div className="w-full max-w-md border border-gray-200 bg-white p-5 shadow-xl">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 id="transaction-reversal-title" className="text-lg font-semibold text-gray-950">Correct this entry</h2>
          <p className="mt-1 text-sm text-gray-600">The first entry stays in your history. Monietar will use the corrected amount in your figures.</p>
        </div>
        <button type="button" onClick={() => setReversalTarget(null)} disabled={reversalBusy} aria-label="Close" className="p-1 text-gray-500 hover:bg-gray-100"><X size={18} /></button>
      </div>
      <div className="mb-4 border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700">
        <p className="font-medium">{reversalTarget.description}</p>
        <p className="mt-1">{formatCurrency(reversalTarget.amount, reversalTarget.currency)} · {formatTransactionDate(reversalTarget.date)}</p>
      </div>
      {reversalError && <p role="alert" className="mb-3 border border-red-200 bg-red-50 p-3 text-sm text-red-700">{reversalError}</p>}
      <label htmlFor="transaction-correct-amount" className="mb-2 block text-xs font-medium text-gray-700">What is the correct amount?</label>
      <div className="relative mb-4">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">{reversalTarget.currency === 'XOF' ? 'CFA' : '₦'}</span>
        <input id="transaction-correct-amount" type="number" min="0" step="0.01" inputMode="decimal" value={reversalCorrectAmount} onChange={(event) => setReversalCorrectAmount(event.target.value)} disabled={reversalBusy} className="h-11 w-full border border-gray-200 pl-12 pr-3 text-sm outline-none focus:border-emerald-900 disabled:bg-gray-50" />
      </div>
      <label htmlFor="transaction-reversal-reason" className="mb-2 block text-xs font-medium text-gray-700">Why are you correcting it?</label>
      <textarea id="transaction-reversal-reason" value={reversalReason} onChange={(event) => setReversalReason(event.target.value)} disabled={reversalBusy} rows={3} maxLength={500} placeholder="For example: wrong amount entered" className="w-full resize-none border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-900 disabled:bg-gray-50" />
      <p className="mt-2 text-xs leading-5 text-gray-500">Enter 0 to remove it from the figures. The original and correction both stay in the history.</p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={() => setReversalTarget(null)} disabled={reversalBusy} className="border border-gray-200 px-4 py-2 text-sm text-gray-700">Cancel</button>
        <button type="button" onClick={submitTransactionReversal} disabled={reversalBusy || reversalCorrectAmount.trim() === '' || !reversalReason.trim()} className="bg-red-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{reversalBusy ? 'Saving correction...' : 'Save correction'}</button>
      </div>
    </div>
  </div>
)}


      {/* ================================================================== */}
      {/* Add Transaction Modal */}
      {/* ================================================================== */}

      {addTransactionOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-6"
          onMouseDown={(
            event
          ) => {
            if (
              event.target ===
                event.currentTarget &&
              !savingTransaction
            ) {
              closeAddTransaction();
            }
          }}
        >
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto border border-gray-200 bg-white shadow-xl">

            {/* Header */}

            <div className="flex items-start justify-between border-b border-gray-200 px-5 py-5 sm:px-6">
              <div>
                <p className="text-sm font-semibold text-gray-900">
                  Add transaction
                </p>

                <p className="mt-1 text-xs leading-5 text-gray-400">
                  Record money coming in or going out of your business.
                </p>
              </div>

              <button
                type="button"
                onClick={
                  closeAddTransaction
                }
                disabled={
                  savingTransaction
                }
                className="flex h-8 w-8 items-center justify-center text-gray-400 transition-colors hover:bg-gray-50 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
                aria-label="Close"
              >
                <X
                  size={17}
                  strokeWidth={
                    1.7
                  }
                />
              </button>
            </div>

            <form
              onSubmit={
                handleAddTransaction
              }
            >
              <div className="space-y-5 px-5 py-6 sm:px-6">

                {/* Type */}

                <div>
                  <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
                    Transaction type
                  </p>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setTransactionType(
                          'income'
                        )
                      }
                      className={`flex h-11 items-center justify-center gap-2 border text-sm font-medium transition-colors ${
                        transactionType ===
                        'income'
                          ? 'border-emerald-900 bg-emerald-50 text-emerald-900'
                          : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-50'
                      }`}
                    >
                      <ArrowDownRight
                        size={16}
                        strokeWidth={
                          1.7
                        }
                      />
                      Money in
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setTransactionType(
                          'expense'
                        )
                      }
                      className={`flex h-11 items-center justify-center gap-2 border text-sm font-medium transition-colors ${
                        transactionType ===
                        'expense'
                          ? 'border-gray-800 bg-gray-100 text-gray-900'
                          : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-50'
                      }`}
                    >
                      <ArrowUpRight
                        size={16}
                        strokeWidth={
                          1.7
                        }
                      />
                      Money out
                    </button>
                  </div>
                </div>

                {/* Amount */}

                <div>
                  <label className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
                    Amount
                  </label>

                  <div className="flex border border-gray-200 bg-white focus-within:border-emerald-900">
                    <div className="flex w-16 items-center justify-center border-r border-gray-200 text-sm text-gray-500">
                      {currency ===
                      'NGN'
                        ? '₦'
                        : 'CFA'}
                    </div>

                    <input
                      type="number"
                      min="0"
                      step={
                        currency ===
                        'XOF'
                          ? '1'
                          : '0.01'
                      }
                      inputMode="decimal"
                      value={
                        amount
                      }
                      onChange={(
                        event
                      ) =>
                        setAmount(
                          event
                            .target
                            .value
                        )
                      }
                      placeholder="0.00"
                      required
                      className="h-12 min-w-0 flex-1 bg-transparent px-3 text-lg font-semibold text-gray-900 outline-none placeholder:text-gray-300"
                    />
                  </div>
                </div>

                {currency === 'XOF' && (
                  <div className="space-y-2 border border-amber-200 bg-amber-50/60 p-3">
                    <label className="block">
                      <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.1em] text-gray-500">Agreed exchange rate</span>
                      <div className="flex items-center border border-gray-200 bg-white">
                        <span className="border-r border-gray-200 px-3 py-2 text-xs text-gray-500">₦ per 1 XOF</span>
                        <input type="number" min="0.000001" step="any" inputMode="decimal" value={exchangeRate} onChange={(event) => setExchangeRate(event.target.value)} placeholder="Enter agreed rate" required className="h-10 min-w-0 flex-1 px-3 text-sm text-gray-900 outline-none focus:border-emerald-900" />
                      </div>
                    </label>
                    <p className="text-[11px] leading-5 text-gray-600">Enter the actual rate agreed for this transaction, not an automatically assumed market rate.</p>
                    {Number(amount) > 0 && Number(exchangeRate) > 0 && Number.isFinite(Number(exchangeRate)) && (
                      <p className="text-xs font-medium text-gray-800">Base-currency value: {formatCurrency(Number(amount) * Number(exchangeRate), 'NGN')}</p>
                    )}
                  </div>
                )}

                {/* Category + Date */}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
                      Category
                      <span className="ml-1 text-red-500">
                        *
                      </span>
                    </span>

                    <input
                      list="transaction-categories"
                      value={
                        category
                      }
                      onChange={(
                        event
                      ) =>
                        setCategory(
                          event
                            .target
                            .value
                        )
                      }
                      placeholder={
                        transactionType ===
                        'income'
                          ? 'e.g. Sales'
                          : 'e.g. Inventory'
                      }
                      required
                      className="h-10 w-full border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-emerald-900"
                    />

                    <datalist id="transaction-categories">
                      {DEFAULT_CATEGORIES.map(
                        (
                          item
                        ) => (
                          <option
                            key={
                              item
                            }
                            value={
                              item
                            }
                          />
                        )
                      )}
                    </datalist>
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
                      Date
                      <span className="ml-1 text-red-500">
                        *
                      </span>
                    </span>

                    <input
                      type="date"
                      value={
                        date
                      }
                      onChange={(
                        event
                      ) =>
                        setDate(
                          event
                            .target
                            .value
                        )
                      }
                      required
                      className="h-10 w-full border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none focus:border-emerald-900"
                    />
                  </label>
                </div>

                {/* Currency + Account */}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
                      Currency
                    </span>

                    <div className="relative">
                      <select
                        value={
                          currency
                        }
                        onChange={(
                          event
                        ) => {
                          const nextCurrency =
                            event
                              .target
                              .value as Currency;

                          setCurrency(
                            nextCurrency
                          );
                          if (nextCurrency === 'XOF') setExchangeRate('');

                          const matchingAccount =
                            accounts.find(
                              (
                                account
                              ) =>
                                account.currency ===
                                nextCurrency
                            );

                          if (
                            matchingAccount
                                                      ) {
                            setAccountId(
                              matchingAccount.id
                            );
                          } else {
                            setAccountId(
                              ''
                            );
                          }
                        }}
                        className="h-10 w-full appearance-none border border-gray-200 bg-white px-3 pr-8 text-sm text-gray-900 outline-none focus:border-emerald-900"
                      >
                        <option value="NGN">
                          NGN — Nigerian Naira
                        </option>

                        <option value="XOF">
                          XOF — CFA Franc (actual rate required)
                        </option>
                      </select>

                      <ChevronDown
                        size={13}
                        strokeWidth={
                          1.7
                        }
                        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
                      />
                    </div>
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
                      Account
                    </span>

                    <div className="relative">
                      <select
                        value={
                          accountId
                        }
                        onChange={(
                          event
                        ) => {
                          const nextId =
                            event
                              .target
                              .value;

                          setAccountId(
                            nextId
                          );

                          const selected =
                            accounts.find(
                              (
                                account
                              ) =>
                                account.id ===
                                nextId
                            );

                          if (
                            selected?.currency
                          ) {
                            setCurrency(
                              selected.currency
                            );
                            if (selected.currency === 'XOF') setExchangeRate('');
                          }
                        }}
                        className="h-10 w-full appearance-none border border-gray-200 bg-white px-3 pr-8 text-sm text-gray-900 outline-none focus:border-emerald-900"
                      >
                        <option value="">
                          No account
                        </option>

                        {accounts
                          .filter(
                            (
                              account
                            ) =>
                              account.currency ===
                              currency
                          )
                          .map(
                            (
                              account
                            ) => (
                              <option
                                key={
                                  account.id
                                }
                                value={
                                  account.id
                                }
                              >
                                {
                                  account.name
                                }
                              </option>
                            )
                          )}
                      </select>

                      <ChevronDown
                        size={13}
                        strokeWidth={
                          1.7
                        }
                        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
                      />
                    </div>
                  </label>
                </div>
                <p className="text-[11px] leading-5 text-gray-500">
                  XOF statements cannot be imported yet because each transaction needs its own actual exchange rate. Add XOF transactions manually to record the rate.
                </p>

                {/* Description - REQUIRED */}

                <label className="block">
                  <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
                    Description
                    <span className="ml-1 text-red-500">
                      *
                    </span>
                  </span>

                  <input
                    type="text"
                    value={
                      description
                    }
                    onChange={(
                      event
                    ) =>
                      setDescription(
                        event
                          .target
                          .value
                      )
                    }
                    placeholder={
                      transactionType ===
                      'income'
                        ? 'e.g. Customer payment'
                        : 'e.g. Stock purchase'
                    }
                    required
                    className="h-10 w-full border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-emerald-900"
                  />

                  <p className="mt-1.5 text-[10px] text-gray-400">
                    A clear description helps you understand this transaction later.
                  </p>
                </label>

                {/* Reference */}

                <label className="block">
                  <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
                    Reference
                    <span className="ml-1 normal-case tracking-normal text-gray-300">
                      (optional)
                    </span>
                  </span>

                  <input
                    type="text"
                    value={
                      reference
                    }
                    onChange={(
                      event
                    ) =>
                      setReference(
                        event
                          .target
                          .value
                      )
                    }
                    placeholder="e.g. INV-1024"
                    className="h-10 w-full border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-emerald-900"
                  />
                </label>

                {/* Notes */}

                <label className="block">
                  <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
                    Notes
                    <span className="ml-1 normal-case tracking-normal text-gray-300">
                      (optional)
                    </span>
                  </span>

                  <textarea
                    value={
                      notes
                    }
                    onChange={(
                      event
                    ) =>
                      setNotes(
                        event
                          .target
                          .value
                      )
                    }
                    placeholder="Add any extra details..."
                    rows={
                      3
                    }
                    className="w-full resize-none border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-emerald-900"
                  />
                </label>

                {transactionError && (
                  <div className="border border-red-200 bg-red-50 px-4 py-3">
                    <p className="text-xs leading-5 text-red-700">
                      {
                        transactionError
                      }
                    </p>
                  </div>
                )}
              </div>

              {/* Footer */}

              <div className="flex flex-col-reverse gap-2 border-t border-gray-200 bg-[#fafafa] px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
                <button
                  type="button"
                  onClick={
                    closeAddTransaction
                  }
                  disabled={
                    savingTransaction
                  }
                  className="h-10 border border-gray-200 bg-white px-4 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={
                    savingTransaction
                  }
                  className="flex h-10 items-center justify-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {savingTransaction ? (
                    <>
                      <Loader2
                        size={
                          15
                        }
                        className="animate-spin"
                      />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Plus
                        size={
                          15
                        }
                        strokeWidth={
                          1.8
                        }
                      />
                      Add transaction
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* Bank Statement Modal */}
      {/* ================================================================== */}

      {statementModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-6"
          onMouseDown={(
            event
          ) => {
            if (
              event.target ===
                event.currentTarget &&
              !uploadingStatement
            ) {
              closeStatementModal();
            }
          }}
        >
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto border border-gray-200 bg-white shadow-xl">

            {/* Header */}

            <div className="flex items-start justify-between border-b border-gray-200 px-5 py-5 sm:px-6">
              <div>
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center bg-emerald-50 text-emerald-900">
                    <FileText
                      size={16}
                      strokeWidth={
                        1.7
                      }
                    />
                  </div>

                  <p className="text-sm font-semibold text-gray-900">
                    Add bank statement
                  </p>
                </div>

                <p className="mt-2 max-w-md text-xs leading-5 text-gray-400">
                  Preview the extracted transactions first. Nothing is saved until you review the totals and confirm the import.
                </p>
              </div>

              <button
                type="button"
                onClick={
                  closeStatementModal
                }
                disabled={
                  uploadingStatement
                }
                className="flex h-8 w-8 items-center justify-center text-gray-400 transition-colors hover:bg-gray-50 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
                aria-label="Close"
              >
                <X
                  size={17}
                  strokeWidth={
                    1.7
                  }
                />
              </button>
            </div>

            <div className="space-y-5 px-5 py-6 sm:px-6">

              {/* File Upload */}

              <div>
                <label
                  htmlFor="bank-statement-file"
                  className={`flex cursor-pointer flex-col items-center justify-center border-2 border-dashed px-6 py-10 text-center transition-colors ${
                    statementFile
                      ? 'border-emerald-300 bg-emerald-50/50'
                      : 'border-gray-200 bg-gray-50 hover:border-emerald-300 hover:bg-emerald-50/30'
                  }`}
                >
                  <div className="flex h-11 w-11 items-center justify-center bg-white text-emerald-900 shadow-sm">
                    <Upload
                      size={19}
                      strokeWidth={
                        1.7
                      }
                    />
                  </div>

                  {statementFile ? (
                    <>
                      <p className="mt-4 max-w-full truncate text-sm font-medium text-gray-900">
                        {
                          statementFile.name
                        }
                      </p>

                      <p className="mt-1 text-xs text-gray-400">
                        {(
                          statementFile.size /
                          1024 /
                          1024
                        ).toFixed(
                          2
                        )}{' '}
                        MB
                      </p>

                      <span className="mt-3 text-xs font-medium text-emerald-900">
                        Choose another file
                      </span>
                    </>
                  ) : (
                    <>
                      <p className="mt-4 text-sm font-medium text-gray-900">
                        Upload your bank statement
                      </p>

                      <p className="mt-1 max-w-sm text-xs leading-5 text-gray-400">
                        Select a PDF, CSV, XLS, or XLSX statement from your bank.
                      </p>

                      <span className="mt-4 bg-emerald-900 px-4 py-2 text-xs font-medium text-white">
                        Choose file
                      </span>
                    </>
                  )}
                </label>

                <input
                  id="bank-statement-file"
                  type="file"
                  accept=".pdf,.csv,.xls,.xlsx,application/pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="sr-only"
                  onChange={(
                    event
                  ) => {
                    const file =
                      event
                        .target
                        .files?.[0] ??
                      null;

                    setStatementError(
                      null
                    );
                    setStatementPreview(null);

                    setStatementPassword('');
                    setStatementPasswordRequired(false);

                    if (
                      !file
                    ) {
                      setStatementFile(
                        null
                      );
                      return;
                    }

                    const isPdf =
                      file.type ===
                        'application/pdf' ||
                      file.name
                        .toLowerCase()
                        .endsWith(
                          '.pdf'
                        );

                    const isCsv =
                      file.type ===
                        'text/csv' ||
                      file.name
                        .toLowerCase()
                        .endsWith(
                          '.csv'
                        );

                    const isSpreadsheet =
                      file.name
                        .toLowerCase()
                        .endsWith('.xls') ||
                      file.name
                        .toLowerCase()
                        .endsWith('.xlsx') ||
                      file.type.includes('spreadsheet') ||
                      file.type.includes('excel');

                    if (
                      !isPdf &&
                      !isCsv &&
                      !isSpreadsheet
                    ) {
                      setStatementFile(
                        null
                      );

                      setStatementError(
                        'Please upload a PDF, CSV, XLS, or XLSX bank statement.'
                      );

                      return;
                    }

                    setStatementFile(
                      file
                    );
                  }}
                />

                <p className="mt-2 text-[10px] text-gray-400">
                  Supported formats: PDF, CSV, XLS, and XLSX.
                </p>
              </div>

              {statementFile &&
                (statementFile.type === 'application/pdf' ||
                  statementFile.name.toLowerCase().endsWith('.pdf')) && (
                  <label className="block">
                    <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
                      PDF password (if required)
                    </span>

                    <input
                      type="password"
                      value={statementPassword}
                      onChange={(event) => {
                        setStatementPassword(event.target.value);
                        if (statementError) setStatementError(null);
                      }}
                      placeholder="Enter password if this PDF is protected"
                      autoComplete="off"
                      className="h-10 w-full border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-emerald-900"
                    />

                    <p className="mt-1 text-[10px] text-gray-400">
                      Leave this empty if your statement does not require a password.
                    </p>
                  </label>
                )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-1">
                <label className="block">
                  <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
                    Statement currency
                  </span>

                  <div className="relative">
                    <select
                      value={
                        statementCurrency
                      }
                      onChange={(
                        event
                      ) => {
                        const nextCurrency =
                          event
                            .target
                            .value as Currency;

                        setStatementCurrency(
                          nextCurrency
                        );
                        setStatementAccountId(
                          ''
                        );
                        setStatementPreview(null);
                      }}
                      className="h-10 w-full appearance-none border border-gray-200 bg-white px-3 pr-8 text-sm text-gray-900 outline-none focus:border-emerald-900"
                    >
                      <option value="NGN">
                        NGN — Nigerian Naira
                      </option>

                    </select>

                    <ChevronDown
                      size={13}
                      strokeWidth={
                        1.7
                      }
                      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
                    />
                  </div>
                </label>
              </div>

              {statementPreview && (
                <div className="space-y-4 border border-gray-200 bg-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-gray-900">
                        Import preview
                      </p>
                      <p className="mt-1 break-all text-[11px] text-gray-400">
                        {statementPreview.fileName}
                      </p>
                    </div>
                    <span className="shrink-0 border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-medium text-emerald-800">
                      Ready for review
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="bg-gray-50 p-3">
                      <p className="text-[10px] uppercase tracking-wide text-gray-400">Transactions</p>
                      <p className="mt-1 text-lg font-semibold text-gray-900">
                        {statementPreview.summary.totalTransactions.toLocaleString('en-NG')}
                      </p>
                    </div>
                    <div className="bg-gray-50 p-3">
                      <p className="text-[10px] uppercase tracking-wide text-gray-400">Income</p>
                      <p className="mt-1 text-sm font-semibold text-emerald-800">
                        {formatCurrency(statementPreview.summary.totalIncome, 'NGN')}
                      </p>
                      <p className="mt-1 text-[10px] text-gray-400">
                        {statementPreview.summary.incomeTransactions.toLocaleString('en-NG')} entries
                      </p>
                    </div>
                    <div className="bg-gray-50 p-3">
                      <p className="text-[10px] uppercase tracking-wide text-gray-400">Expenses</p>
                      <p className="mt-1 text-sm font-semibold text-gray-900">
                        {formatCurrency(statementPreview.summary.totalExpenses, 'NGN')}
                      </p>
                      <p className="mt-1 text-[10px] text-gray-400">
                        {statementPreview.summary.expenseTransactions.toLocaleString('en-NG')} entries
                      </p>
                    </div>
                    <div className="bg-gray-50 p-3">
                      <p className="text-[10px] uppercase tracking-wide text-gray-400">Net movement</p>
                      <p className={`mt-1 text-sm font-semibold ${statementPreview.summary.netMovement >= 0 ? 'text-emerald-800' : 'text-red-700'}`}>
                        {formatCurrency(statementPreview.summary.netMovement, 'NGN')}
                      </p>
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-xs font-semibold text-gray-700">Extracted transactions</p>
                      <p className="text-[10px] text-gray-400">Showing up to 8 entries</p>
                    </div>
                    <div className="max-h-64 overflow-auto border border-gray-100">
                      <table className="w-full min-w-[460px] text-left">
                        <thead className="sticky top-0 bg-gray-50">
                          <tr className="text-[10px] uppercase tracking-wide text-gray-400">
                            <th className="px-3 py-2 font-medium">Date</th>
                            <th className="px-3 py-2 font-medium">Description</th>
                            <th className="px-3 py-2 text-right font-medium">Type</th>
                            <th className="px-3 py-2 text-right font-medium">Amount</th>
                          </tr>
                        </thead>
                        <tbody>
                          {statementPreview.transactions.slice(0, 8).map((transaction, index) => (
                            <tr key={`${transaction.date}-${transaction.reference || index}`} className="border-t border-gray-100 text-[11px]">
                              <td className="whitespace-nowrap px-3 py-2 text-gray-500">
                                {formatTransactionDate(transaction.date)}
                              </td>
                              <td className="max-w-[180px] truncate px-3 py-2 text-gray-700" title={transaction.description}>
                                {transaction.description}
                              </td>
                              <td className={`whitespace-nowrap px-3 py-2 text-right capitalize ${transaction.type === 'income' ? 'text-emerald-800' : 'text-gray-600'}`}>
                                {transaction.type}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-right font-medium text-gray-900">
                                {formatCurrency(transaction.amount, 'NGN')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="border border-amber-200 bg-amber-50 px-3 py-2">
                    <p className="text-[11px] leading-5 text-amber-900">
                      Review these totals and sample entries against your original statement. Nothing has been saved yet. Confirm only if the figures are correct.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setStatementPreview(null)}
                    disabled={uploadingStatement}
                    className="text-xs font-medium text-gray-500 underline underline-offset-2 hover:text-gray-900 disabled:opacity-50"
                  >
                    Discard preview and choose another file
                  </button>
                </div>
              )}

              <div className="border border-emerald-100 bg-emerald-50 px-4 py-3">
                <p className="text-xs font-medium text-emerald-900">Statement import guidance</p>
                <p className="mt-1 text-[11px] leading-5 text-emerald-800">
                  Imported entries are added to your transaction ledger for review. XOF transactions should be entered manually so you can record the actual agreed exchange rate for each transaction.
                </p>
              </div>

              {statementError && (
                <div className="border border-red-200 bg-red-50 px-4 py-3">
                  <p className="text-xs leading-5 text-red-700">
                    {
                      statementError
                    }
                  </p>
                </div>
              )}
            </div>

            {/* Footer */}

            <div className="flex flex-col-reverse gap-2 border-t border-gray-200 bg-[#fafafa] px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
              <button
                type="button"
                onClick={
                  closeStatementModal
                }
                disabled={
                  uploadingStatement
                }
                className="h-10 border border-gray-200 bg-white px-4 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={
                  handleStatementUpload
                }
                disabled={
                  uploadingStatement ||
                  !canSubmitStatement ||
                  (statementPasswordRequired && !statementPassword.trim())
                }
                className="flex h-10 items-center justify-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {uploadingStatement ? (
                  <>
                    <Loader2
                      size={
                        15
                      }
                      className="animate-spin"
                    />
                    {statementPreview ? 'Importing transactions...' : 'Preparing preview...'}
                  </>
                ) : (
                  <>
                    {statementPreview ? (
                      <Check size={15} strokeWidth={1.8} />
                    ) : (
                      <Upload size={15} strokeWidth={1.8} />
                    )}
                    {statementPasswordRequired ? 'Unlock & preview statement' : statementPreview ? 'Confirm & import transactions' : 'Preview statement'}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

/*
|--------------------------------------------------------------------------
| Empty Transactions
|--------------------------------------------------------------------------
*/

function EmptyTransactions({
  onAdd,
  onImport,
}: {
  onAdd: () => void;
  onImport: () => void;
}) {
  return (
    <>
      <div className="mx-auto flex h-10 w-10 items-center justify-center bg-gray-50 text-gray-400">
        <Search
          size={17}
          strokeWidth={1.7}
        />
      </div>

      <p className="mt-3 text-sm font-medium text-gray-900">
        No transactions found
      </p>

      <p className="mt-1 text-xs text-gray-400">
        Try changing your search, period, currency, or filters.
      </p>

      <div className="mt-4 flex flex-col justify-center gap-2 sm:flex-row">
        <button
          type="button"
          onClick={
            onAdd
          }
          className="mx-auto flex h-9 items-center gap-2 bg-emerald-900 px-3 text-xs font-medium text-white transition-colors hover:bg-emerald-800"
        >
          <Plus
            size={13}
            strokeWidth={
              1.8
            }
          />
          Add transaction
        </button>

        <button
          type="button"
          onClick={
            onImport
          }
          className="mx-auto flex h-9 items-center gap-2 border border-gray-200 bg-white px-3 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-50"
        >
          <Upload
            size={13}
            strokeWidth={
              1.8
            }
          />
          Add bank statement
        </button>
      </div>
    </>
  );
}

/*
|--------------------------------------------------------------------------
| Transaction Metric
|--------------------------------------------------------------------------
*/

function TransactionMetric({
  label,
  value,
  description,
  icon: Icon,
  positive = false,
  neutral = false,
}: {
  label: string;
  value: string;
  description: string;
  icon: LucideIcon;
  positive?: boolean;
  neutral?: boolean;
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

        <div
          className={`flex h-9 w-9 items-center justify-center ${
            positive
              ? 'bg-emerald-50 text-emerald-900'
              : neutral
                ? 'bg-gray-50 text-gray-500'
                : 'bg-gray-100 text-gray-500'
          }`}
        >
          <Icon
            size={17}
            strokeWidth={
              1.7
            }
          />
        </div>
      </div>

      <p className="text-xs text-gray-400">
        {description}
      </p>
    </div>
  );
}

/*
|--------------------------------------------------------------------------
| Filter Select
|--------------------------------------------------------------------------
*/

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (
    value: string
  ) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
        {label}
      </span>

      <div className="relative">
        <select
          value={
            value
          }
          onChange={(
            event
          ) =>
            onChange(
              event.target.value
            )
          }
          className="h-9 w-full appearance-none border border-gray-200 bg-white px-3 pr-8 text-xs text-gray-700 outline-none focus:border-emerald-900"
        >
          {options.map(
            (
              option
            ) => (
              <option
                key={
                  option
                }
                value={
                  option
                }
              >
                {
                  option
                }
              </option>
            )
          )}
        </select>

        <ChevronDown
          size={13}
          strokeWidth={
            1.7
          }
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
        />
      </div>
    </label>
  );
}

/*
|--------------------------------------------------------------------------
| Movement Row
|--------------------------------------------------------------------------
*/

function MovementRow({
  icon: Icon,
  label,
  value,
  percentage,
  positive = false,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  percentage: number;
  positive?: boolean;
}) {
  return (
    <div className="mb-5 last:mb-0">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icon     
            size={14}
            strokeWidth={
              1.7
            }
            className={
              positive
                ? 'text-emerald-900'
                : 'text-gray-500'
            }
          />

          <span className="text-xs text-gray-500">
            {label}
          </span>
        </div>

        <span className="text-xs font-semibold text-gray-900">
          {value}
        </span>
      </div>

      <div className="h-1.5 w-full bg-gray-100">
        <div
          className={
            positive
              ? 'h-full bg-emerald-900'
              : 'h-full bg-gray-300'
          }
          style={{
            width: `${Math.min(
              100,
              Math.max(
                0,
                percentage
              )
            )}%`,
          }}
        />
      </div>
    </div>
  );
}
