
'use client';

import {
  ArrowDownRight,
  ArrowUpRight,
  ArrowRight,
  CalendarDays,
  ChevronDown,
  Download,
  Search,
  SlidersHorizontal,
  Wallet,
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

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import type { LucideIcon } from 'lucide-react';

import { createClient } from '@/lib/supabase/client';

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
  currency: Currency;
  source: TransactionSource;
  notes: string;
};

type AccountOption = {
  id: string;
  name: string;
  currency: Currency;
};

type ChartPoint = {
  key: string;
  label: string;
  moneyIn: number;
  moneyOut: number;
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
  { key: 'today', label: 'Today' },
  { key: 'this-week', label: 'This week' },
  { key: 'this-month', label: 'This month' },
  { key: 'last-month', label: 'Last month' },
  { key: 'this-year', label: 'This year' },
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

  return { year, month, day };
}

function getLagosHour(date = new Date()) {
  return Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: BUSINESS_TIME_ZONE,
      hour: 'numeric',
      hour12: false,
    }).format(date)
  );
}

function getLagosDateString(date = new Date()) {
  const { year, month, day } = getLagosDateParts(date);

  return `${year}-${String(month).padStart(2, '0')}-${String(
    day
  ).padStart(2, '0')}`;
}

function parseDateOnly(value: string) {
  const [year, month, day] = value.split('-').map(Number);

  return new Date(Date.UTC(year, month - 1, day));
}

function formatDateOnly(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function getTodayInputValue() {
  return getLagosDateString();
}

function getPeriodRange(period: PeriodKey) {
  const today = parseDateOnly(getLagosDateString());
  const dayOfWeek = today.getUTCDay();

  switch (period) {
    case 'today':
      return {
        start: formatDateOnly(today),
        end: formatDateOnly(today),
      };

    case 'this-week': {
      const mondayOffset =
        dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

      const start = addDays(today, mondayOffset);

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
        Date.UTC(today.getUTCFullYear(), 0, 1)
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

function formatTransactionDate(value: string) {
  const date = parseDateOnly(value);

  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function formatEntryTimestamp(value: string | null) {
  if (!value) return 'Entry time unavailable';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Entry time unavailable';
  }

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

function formatShortDate(value: string) {
  const date = parseDateOnly(value);

  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

/*
|--------------------------------------------------------------------------
| General Helpers
|--------------------------------------------------------------------------
*/

function normalizePlan(value: unknown): Plan {
  if (
    value === 'growing-merchant' ||
    value === 'borderless-pro' ||
    value === 'retail-starter'
  ) {
    return value;
  }

  return 'retail-starter';
}

function getPlanName(plan: Plan) {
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
    return `CFA ${amount.toLocaleString('fr-FR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })}`;
  }

  return `₦${amount.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function toNumber(value: unknown) {
  const number = Number(value);

  return Number.isFinite(number) ? number : 0;
}

function normalizeCurrency(value: unknown): Currency | null {
  const currency = String(value ?? '').toUpperCase();

  if (currency === 'NGN' || currency === 'XOF') {
    return currency;
  }

  return null;
}

function getTransactionAmount(transaction: TransactionRow) {
  return toNumber(transaction.amount);
}

function getAccountLabel(accountId: string | null) {
  if (!accountId) {
    return 'No account';
  }

  return `Account ${accountId.slice(0, 8)}`;
}

function getTransactionReference(transaction: TransactionRow) {
  return (
    transaction.reference ||
    transaction.id.slice(0, 8)
  );
}
function normalizeTransaction(
  transaction: TransactionRow
): Transaction | null {
  const currency = normalizeCurrency(transaction.currency);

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
      !(
        transaction.source === 'statement_import' &&
        exchangeRate === 1
      ) &&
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
    category: transaction.category || 'Other',
    amount: getTransactionAmount(transaction),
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
    createdAt: transaction.created_at,
    accountId: transaction.account_id,
    accountLabel: getAccountLabel(transaction.account_id),
    reference: getTransactionReference(transaction),
    currency,
    source: transaction.source || 'manual',
    notes: transaction.notes?.trim() || '',
  };
}

function formatTransactionExchangeRate(
  transaction: Transaction
) {
  if (transaction.currency === 'NGN') {
    return 'Rate: 1 NGN / NGN';
  }

  if (
    !transaction.hasValidConversion ||
    transaction.exchangeRate === null
  ) {
    return 'Conversion not recorded';
  }

  return `Rate: ₦${transaction.exchangeRate.toLocaleString(
    'en-NG'
  )} / XOF`;
}

function getDateValue(transaction: Transaction) {
  return transaction.date;
}

function getPeriodChartPoints(
  period: PeriodKey,
  transactions: Transaction[]
): ChartPoint[] {
  const range = getPeriodRange(period);
  const start = parseDateOnly(range.start);
  const end = parseDateOnly(range.end);

  const points: ChartPoint[] = [];

  if (period === 'today') {
    for (let hour = 0; hour < 24; hour += 4) {
      const key = `${hour}`;

      points.push({
        key,
        label: `${
          hour === 0
            ? '12'
            : hour > 12
              ? hour - 12
              : hour
        }${hour < 12 ? 'am' : 'pm'}`,
        moneyIn: 0,
        moneyOut: 0,
      });
    }

    transactions.forEach((transaction) => {
      const createdDate = transaction.createdAt
        ? new Date(transaction.createdAt)
        : parseDateOnly(transaction.date);

      const hour = getLagosHour(createdDate);

      const bucket = Math.min(
        20,
        Math.floor(hour / 4) * 4
      );

      const point = points.find(
        (item) => item.key === String(bucket)
      );

      if (!point) return;

      if (transaction.type === 'income') {
        point.moneyIn += transaction.amount;
      } else {
        point.moneyOut += transaction.amount;
      }
    });

    return points;
  }

  if (period === 'this-year') {
    const currentMonth = getLagosDateParts().month;

    for (
      let month = 0;
      month < currentMonth;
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
        label: new Intl.DateTimeFormat('en-NG', {
          month: 'short',
          timeZone: 'UTC',
        }).format(date),
        moneyIn: 0,
        moneyOut: 0,
      });
    }

    transactions.forEach((transaction) => {
      const date = parseDateOnly(transaction.date);

      const key = `${date.getUTCFullYear()}-${date.getUTCMonth()}`;

      const point = points.find(
        (item) => item.key === key
      );

      if (!point) return;

      if (transaction.type === 'income') {
        point.moneyIn += transaction.amount;
      } else {
        point.moneyOut += transaction.amount;
      }
    });

    return points;
  }

  const totalDays =
    Math.floor(
      (end.getTime() - start.getTime()) / 86400000
    ) + 1;

  for (let index = 0; index < totalDays; index += 1) {
    const date = addDays(start, index);
    const value = formatDateOnly(date);

    points.push({
      key: value,
      label: formatShortDate(value),
      moneyIn: 0,
      moneyOut: 0,
    });
  }

  transactions.forEach((transaction) => {
    const point = points.find(
      (item) => item.key === transaction.date
    );

    if (!point) return;

    if (transaction.type === 'income') {
      point.moneyIn += transaction.amount;
    } else {
      point.moneyOut += transaction.amount;
    }
  });

  return points;
}

function downloadCsv(transactions: Transaction[]) {
  const headers = [
    'Transaction ID',
    'Description',
    'Category',
    'Type',
    'Amount',
    'Currency',
    'Exchange Rate (NGN per unit)',
    'Base Amount (NGN)',
    'Conversion Status',
    'Transaction Date',
    'Recorded At (Africa/Lagos)',
    'Account',
    'Reference',
    'Source',
    'Notes',
  ];

  const rows = transactions.map((transaction) => [
    transaction.id,
    transaction.description,
    transaction.category,
    transaction.type,
    transaction.amount,
    transaction.currency,
    transaction.exchangeRate ?? '',
    transaction.hasValidConversion &&
    transaction.amountBase !== null
      ? transaction.amountBase
      : '',
    transaction.hasValidConversion
      ? 'Converted'
      : 'Conversion not recorded',
    transaction.date,
    transaction.createdAt
      ? formatEntryTimestamp(transaction.createdAt)
      : '',
    transaction.accountLabel,
    transaction.reference,
    transaction.source,
    transaction.notes,
  ]);

  const csv = [headers, ...rows]
    .map((row) =>
      row
        .map(
          (value) =>
            `"${String(value ?? '').replace(/"/g, '""')}"`
        )
        .join(',')
    )
    .join('\n');

  const blob = new Blob([csv], {
    type: 'text/csv;charset=utf-8;',
  });

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = `monietar-transactions-${getLagosDateString()}.csv`;

  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  URL.revokeObjectURL(url);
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

  /*
  |--------------------------------------------------------------------------
  | Main State
  |--------------------------------------------------------------------------
  */

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] =
    useState('All categories');
  const [selectedAccount, setSelectedAccount] =
    useState('All accounts');

  const [selectedPeriod, setSelectedPeriod] =
    useState<PeriodKey>('this-month');

  const [selectedCurrency, setSelectedCurrency] =
    useState<Currency>('NGN');

  const [filterOpen, setFilterOpen] = useState(false);
  const [periodOpen, setPeriodOpen] = useState(false);

  const [selectedTransactions, setSelectedTransactions] =
    useState<string[]>([]);

  /*
  |--------------------------------------------------------------------------
  | Receipt
  |--------------------------------------------------------------------------
  */

  const [selectedReceipt, setSelectedReceipt] =
    useState<Transaction | null>(null);

  const [receiptNotice, setReceiptNotice] =
    useState<string | null>(null);

  /*
  |--------------------------------------------------------------------------
  | Plan
  |--------------------------------------------------------------------------
  */

  const [plan, setPlan] = useState<Plan>('retail-starter');
  const [canExport, setCanExport] = useState(false);

  /*
  |--------------------------------------------------------------------------
  | Manual Transaction Modal
  |--------------------------------------------------------------------------
  */

  const [addTransactionOpen, setAddTransactionOpen] =
    useState(false);

  const [savingTransaction, setSavingTransaction] =
    useState(false);

  const [transactionError, setTransactionError] =
    useState<string | null>(null);

  const [transactionType, setTransactionType] =
    useState<TransactionType>('income');

  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(getTodayInputValue());
  const [currency, setCurrency] = useState<Currency>('NGN');
  const [exchangeRate, setExchangeRate] = useState('');
  const [accountId, setAccountId] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');

  /*
  |--------------------------------------------------------------------------
  | Bank Statement Modal
  |--------------------------------------------------------------------------
  */

  const [statementModalOpen, setStatementModalOpen] =
    useState(false);

  const [statementFile, setStatementFile] =
    useState<File | null>(null);

  const [statementCurrency, setStatementCurrency] =
    useState<Currency>('NGN');

  const [statementAccountId, setStatementAccountId] =
    useState('');

  const [statementError, setStatementError] =
    useState<string | null>(null);

  const [statementPassword, setStatementPassword] =
    useState('');

  const [statementPasswordRequired, setStatementPasswordRequired] =
    useState(false);

  const [uploadingStatement, setUploadingStatement] =
    useState(false);

  const canSubmitStatement = Boolean(statementFile);

  /*
  |--------------------------------------------------------------------------
  | Load Accounts
  |--------------------------------------------------------------------------
  */

  const loadAccounts = useCallback(
    async (userId: string) => {
      const {
        data,
        error: accountError,
      } = await supabase
        .from('accounts')
        .select(`
          id,
          name,
          currency
        `)
        .eq('user_id', userId)
        .eq('is_active', true)
        .in('currency', SUPPORTED_CURRENCIES)
        .order('is_default', {
          ascending: false,
        })
        .order('name', {
          ascending: true,
        });

      if (accountError) {
        console.error(
          'Failed to load accounts:',
          accountError
        );

        return;
      }

      const normalized = (data ?? [])
        .map((account) => {
          const accountCurrency =
            normalizeCurrency(account.currency);

          if (!accountCurrency) return null;

          return {
            id: account.id,
            name: account.name,
            currency: accountCurrency,
          };
        })
        .filter(
          (account): account is AccountOption =>
            account !== null
        );

      setAccounts(normalized);
    },
    [supabase]
  );

  /*
  |--------------------------------------------------------------------------
  | Load Transactions
  |--------------------------------------------------------------------------
  */

  const loadTransactions = useCallback(
    async () => {
      setLoading(true);
      setError(null);

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setError(
          'Your session has expired. Please sign in again.'
        );

        setLoading(false);
        return;
      }

      await loadAccounts(user.id);

      const {
        data,
        error: transactionError,
      } = await supabase
        .from('transactions')
        .select(`
          id,
          user_id,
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
        `)
        .eq('user_id', user.id)
        .eq('is_deleted', false)
        .eq('status', 'completed')
        .order('date', {
          ascending: false,
        })
        .order('created_at', {
          ascending: false,
        });

      if (transactionError) {
        console.error(
          'Failed to load transactions:',
          transactionError
        );

        setError(
          transactionError.message ||
          'Unable to load transactions.'
        );

        setTransactions([]);
        setLoading(false);
        return;
      }

      const normalized = (data ?? [])
        .map((transaction) =>
          normalizeTransaction(
            transaction as TransactionRow
          )
        )
        .filter(
          (transaction): transaction is Transaction =>
            transaction !== null
        );

      setTransactions(normalized);
      setLoading(false);
    },
    [loadAccounts, supabase]
  );

  /*
  |--------------------------------------------------------------------------
  | Load Plan
  |--------------------------------------------------------------------------
  |
  | Automatic bank-sync usage tracking has been removed.
  | Historical bank_sync transactions remain untouched.
  |
  */

  useEffect(() => {
    let mounted = true;

    async function loadPlan() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!mounted) return;

      const nextPlan = normalizePlan(
        user?.user_metadata?.subscription_plan ??
        user?.user_metadata?.plan
      );

      setPlan(nextPlan);
      setCanExport(nextPlan === 'borderless-pro');
    }

    loadPlan();

    return () => {
      mounted = false;
    };
  }, [supabase]);

  /*
  |--------------------------------------------------------------------------
  | Initial Transactions
  |--------------------------------------------------------------------------
  */

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  /*
  |--------------------------------------------------------------------------
  | Current Period
  |--------------------------------------------------------------------------
  */

  const period =
    periods.find(
      (item) => item.key === selectedPeriod
    ) ?? periods[2];

  const periodRange = useMemo(
    () => getPeriodRange(selectedPeriod),
    [selectedPeriod]
  );

  /*
  |--------------------------------------------------------------------------
  | Categories
  |--------------------------------------------------------------------------
  */

  const categoryOptions = useMemo(() => {
    const values = transactions
      .filter(
        (transaction) =>
          transaction.currency === selectedCurrency
      )
      .map((transaction) => transaction.category)
      .filter(Boolean);

    return [
      'All categories',
      ...Array.from(new Set(values)).sort(),
    ];
  }, [selectedCurrency, transactions]);

  /*
  |--------------------------------------------------------------------------
  | Accounts
  |--------------------------------------------------------------------------
  */

  const accountOptions = useMemo(() => {
    return [
      'All accounts',
      ...accounts
        .filter(
          (account) =>
            account.currency === selectedCurrency
        )
        .map((account) => account.name),
    ];
  }, [accounts, selectedCurrency]);

  /*
  |--------------------------------------------------------------------------
  | Filtered Transactions
  |--------------------------------------------------------------------------
  */

  const filteredTransactions = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return transactions.filter((transaction) => {
      if (transaction.currency !== selectedCurrency) {
        return false;
      }

      if (
        transaction.date < periodRange.start ||
        transaction.date > periodRange.end
      ) {
        return false;
      }

      if (
        selectedCategory !== 'All categories' &&
        transaction.category !== selectedCategory
      ) {
        return false;
      }

      if (
        selectedAccount !== 'All accounts' &&
        transaction.accountLabel !== selectedAccount
      ) {
        return false;
      }

      if (normalizedSearch) {
        const searchable = [
          transaction.description,
          transaction.category,
          transaction.reference,
          transaction.accountLabel,
          transaction.id,
          transaction.source,
        ]
          .join(' ')
          .toLowerCase();

        if (!searchable.includes(normalizedSearch)) {
          return false;
        }
      }

      return true;
    });
  }, [
    periodRange.end,
    periodRange.start,
    search,
    selectedAccount,
    selectedCategory,
    selectedCurrency,
    transactions,
  ]);

  /*
  |--------------------------------------------------------------------------
  | Summary
  |--------------------------------------------------------------------------
  */

  const totalMoneyIn = useMemo(
    () =>
      filteredTransactions
        .filter(
          (transaction) =>
            transaction.type === 'income'
        )
        .reduce(
          (total, transaction) =>
            total + transaction.amount,
          0
        ),
    [filteredTransactions]
  );

  const totalMoneyOut = useMemo(
    () =>
      filteredTransactions
        .filter(
          (transaction) =>
            transaction.type === 'expense'
        )
        .reduce(
          (total, transaction) =>
            total + transaction.amount,
          0
        ),
    [filteredTransactions]
  );

  const netMovement = totalMoneyIn - totalMoneyOut;

  /*
  |--------------------------------------------------------------------------
  | Chart
  |--------------------------------------------------------------------------
  */

  const chartPoints = useMemo(
    () =>
      getPeriodChartPoints(
        selectedPeriod,
        filteredTransactions
      ),
    [filteredTransactions, selectedPeriod]
  );

  /*
  |--------------------------------------------------------------------------
  | Insights
  |--------------------------------------------------------------------------
  */

  const largestExpenseCategory = useMemo(() => {
    const totals = new Map<string, number>();

    filteredTransactions
      .filter(
        (transaction) =>
          transaction.type === 'expense'
      )
      .forEach((transaction) => {
        totals.set(
          transaction.category,
          (totals.get(transaction.category) ?? 0) +
          transaction.amount
        );
      });

    return (
      Array.from(totals.entries()).sort(
        (a, b) => b[1] - a[1]
      )[0] ?? null
    );
  }, [filteredTransactions]);

  const largestIncomeCategory = useMemo(() => {
    const totals = new Map<string, number>();

    filteredTransactions
      .filter(
        (transaction) =>
          transaction.type === 'income'
      )
      .forEach((transaction) => {
        totals.set(
          transaction.category,
          (totals.get(transaction.category) ?? 0) +
          transaction.amount
        );
      });

    return (
      Array.from(totals.entries()).sort(
        (a, b) => b[1] - a[1]
      )[0] ?? null
    );
  }, [filteredTransactions]);

  let insightHeadline =
    'Start recording your business activity to see useful money insights.';

  let insightDescription =
    'As you record sales, expenses and other money movements, Monietar will help you understand what is happening with your money.';

  if (
    !loading &&
    filteredTransactions.length > 0
  ) {
    if (netMovement > 0) {
      insightHeadline =
        'More money came in than went out this period.';

      insightDescription =
        'You received more money than you spent during this period. Keep an eye on your spending as the period continues.';
    } else if (netMovement < 0) {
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
      setTransactionError(null);
      setTransactionType(type);

      setAmount('');
      setExchangeRate('');
      setCategory('');
      setDescription('');
      setDate(getTodayInputValue());
      setReference('');
      setNotes('');

      const defaultAccount = accounts.find(
        (account) =>
          account.currency === selectedCurrency
      );

      if (defaultAccount) {
        setAccountId(defaultAccount.id);
        setCurrency(defaultAccount.currency);
      } else {
        setAccountId('');
        setCurrency(selectedCurrency);
      }

      setAddTransactionOpen(true);
    },
    [accounts, selectedCurrency]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    if (
      params.get('addTransaction') !== '1' ||
      loading
    ) {
      return;
    }

    const nextTransactionType =
      params.get('transactionType') === 'expense'
        ? 'expense'
        : 'income';

    params.delete('addTransaction');
    params.delete('transactionType');

    const query = params.toString();

    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${
        query ? `?${query}` : ''
      }${window.location.hash}`
    );

    openAddTransaction(nextTransactionType);
  }, [loading, openAddTransaction]);

  useEffect(() => {
    const handleOpenAddTransaction = () =>
      openAddTransaction();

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
    if (savingTransaction) {
      return;
    }

    setAddTransactionOpen(false);
    setTransactionError(null);
  }

  async function handleAddTransaction(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setTransactionError(null);

    const parsedAmount = Number(amount);

    const parsedExchangeRate =
      currency === 'NGN'
        ? 1
        : Number(exchangeRate);

    const trimmedCategory = category.trim();
    const trimmedDescription = description.trim();

    if (
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0
    ) {
      setTransactionError(
        'Please enter a valid transaction amount.'
      );
      return;
    }

    if (!trimmedCategory) {
      setTransactionError(
        'Please select or enter a category.'
      );
      return;
    }

    if (!trimmedDescription) {
      setTransactionError(
        'Please enter a description for this transaction.'
      );
      return;
    }

    if (!date) {
      setTransactionError(
        'Please select a transaction date.'
      );
      return;
    }

    if (
      currency === 'XOF' &&
      (
        !Number.isFinite(parsedExchangeRate) ||
        parsedExchangeRate <= 0
      )
    ) {
      setTransactionError(
        'Enter a valid agreed exchange rate greater than zero (NGN per 1 XOF).'
      );
      return;
    }

    if (!SUPPORTED_CURRENCIES.includes(currency)) {
      setTransactionError(
        'Only NGN and XOF transactions are supported.'
      );
      return;
    }

    const selectedAccount = accounts.find(
      (account) => account.id === accountId
    );

    if (
      selectedAccount &&
      selectedAccount.currency !== currency
    ) {
      setTransactionError(
        `The selected account uses ${selectedAccount.currency}. Please use the same currency for this transaction.`
      );
      return;
    }

    setSavingTransaction(true);

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setSavingTransaction(false);

      setTransactionError(
        'Your session has expired. Please sign in again.'
      );

      return;
    }

    const { error: insertError } = await supabase
      .from('transactions')
      .insert({
        user_id: user.id,
        type: transactionType,
        amount: parsedAmount,
        amount_base: Number(
          (parsedAmount * parsedExchangeRate).toFixed(2)
        ),
        currency,
        exchange_rate: parsedExchangeRate,
        category: trimmedCategory,
        description: trimmedDescription,
        date,
        account_id: accountId || null,
        status: 'completed',
        reference: reference.trim() || null,
        notes: notes.trim() || null,
        is_deleted: false,
        source: 'manual',
      });

    if (insertError) {
      console.error(
        'Failed to add transaction:',
        insertError
      );

      setSavingTransaction(false);

      setTransactionError(
        insertError.message ||
        'Unable to add this transaction.'
      );

      return;
    }

    setSavingTransaction(false);
    setAddTransactionOpen(false);

    await loadTransactions();
  }

  /*
  |--------------------------------------------------------------------------
  | Bank Statement Modal
  |--------------------------------------------------------------------------
  */

  function openStatementModal() {
    setStatementError(null);
    setStatementFile(null);

    setStatementPassword('');
    setStatementPasswordRequired(false);

    setStatementCurrency('NGN');
    setStatementAccountId('');

    setStatementModalOpen(true);
  }

  function closeStatementModal() {
    if (uploadingStatement) {
      return;
    }

    setStatementModalOpen(false);
    setStatementFile(null);
    setStatementError(null);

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

    const fileName = statementFile.name.toLowerCase();

    const isPdf =
      statementFile.type === 'application/pdf' ||
      fileName.endsWith('.pdf');

    const isCsv =
      statementFile.type === 'text/csv' ||
      fileName.endsWith('.csv');

    const isSpreadsheet =
      fileName.endsWith('.xls') ||
      fileName.endsWith('.xlsx') ||
      statementFile.type.includes('spreadsheet') ||
      statementFile.type.includes('excel');

    if (!isPdf && !isCsv && !isSpreadsheet) {
      setStatementError(
        'Only PDF, CSV, XLS, and XLSX bank statements are supported.'
      );
      return;
    }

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

      const response = await fetch(
        STATEMENT_IMPORT_ENDPOINT,
        {
          method: 'POST',
          body: formData,
        }
      );

      const result = await response
        .json()
        .catch(() => null);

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

          setStatementError(
            'That PDF password is incorrect.'
          );

          return;
        }

        throw new Error(
          result?.error ||
          'Unable to import this bank statement.'
        );
      }

      setStatementModalOpen(false);
      setStatementFile(null);

      setStatementPassword('');
      setStatementPasswordRequired(false);

      await loadTransactions();
    } catch (uploadError) {
      console.error(
        'Bank statement import failed:',
        uploadError
      );

      setStatementError(
        uploadError instanceof Error
          ? uploadError.message
          : 'Unable to import this bank statement.'
      );
    } finally {
      setUploadingStatement(false);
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
    setSelectedCurrency(nextCurrency);
    setSelectedAccount('All accounts');
    setSelectedCategory('All categories');
    setSelectedTransactions([]);
  }

  /*
  |--------------------------------------------------------------------------
  | Selection
  |--------------------------------------------------------------------------
  */

  function toggleTransaction(id: string) {
    setSelectedTransactions((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id]
    );
  }

  function toggleSelectAll() {
    const ids = filteredTransactions.map(
      (transaction) => transaction.id
    );

    const allSelected =
      ids.length > 0 &&
      ids.every((id) =>
        selectedTransactions.includes(id)
      );

    if (allSelected) {
      setSelectedTransactions((current) =>
        current.filter((id) => !ids.includes(id))
      );
    } else {
      setSelectedTransactions((current) =>
        Array.from(
          new Set([...current, ...ids])
        )
      );
    }
  }

  /*
  |--------------------------------------------------------------------------
  | Export
  |--------------------------------------------------------------------------
  */

  function handleExport() {
    if (!canExport) {
      return;
    }

    downloadCsv(filteredTransactions);
  }

  function handleExportSelected() {
    if (!canExport) {
      return;
    }

    const selected = filteredTransactions.filter(
      (transaction) =>
        selectedTransactions.includes(transaction.id)
    );

    if (selected.length === 0) {
      return;
    }

    downloadCsv(selected);
  }

  const allVisibleSelected =
    filteredTransactions.length > 0 &&
    filteredTransactions.every(
      (transaction) =>
        selectedTransactions.includes(transaction.id)
    );

  /*
  |--------------------------------------------------------------------------
  | Receipt
  |--------------------------------------------------------------------------
  */

  function openReceipt(transaction: Transaction) {
    setReceiptNotice(null);
    setSelectedReceipt(transaction);
  }

  function closeReceipt() {
    setSelectedReceipt(null);
    setReceiptNotice(null);
  }

  async function handleShareReceipt() {
    if (!selectedReceipt) {
      return;
    }

    const transaction = selectedReceipt;

    const receiptText = [
      'MONIETAR — TRANSACTION RECORD',
      '',
      `Description: ${transaction.description}`,
      `Type: ${transaction.type === 'income' ? 'Money received' : 'Money spent'}`,
      `Amount: ${formatCurrency(transaction.amount, transaction.currency)}`,
      `Category: ${transaction.category}`,
      `Date: ${formatTransactionDate(transaction.date)}`,
      `Reference: ${transaction.reference}`,
      `Account: ${transaction.accountLabel}`,
      `Currency: ${transaction.currency}`,
      transaction.currency === 'XOF'
        ? `Exchange rate: ${formatTransactionExchangeRate(transaction)}`
        : '',
      transaction.currency === 'XOF' &&
      transaction.hasValidConversion &&
      transaction.amountBase !== null
        ? `NGN equivalent: ${formatCurrency(transaction.amountBase, 'NGN')}`
        : '',
      transaction.notes
        ? `Notes: ${transaction.notes}`
        : '',
      '',
      'Recorded in Monietar.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      if (navigator.share) {
        await navigator.share({
          title: 'Monietar transaction record',
          text: receiptText,
        });

        setReceiptNotice('Receipt shared.');
        return;
      }

      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(receiptText);
        setReceiptNotice(
          'Receipt details copied to your clipboard.'
        );
        return;
      }

      setReceiptNotice(
        'Sharing is not available in this browser.'
      );
    } catch (shareError) {
      if (
        shareError instanceof Error &&
        shareError.name === 'AbortError'
      ) {
        return;
      }

      setReceiptNotice(
        'Unable to share this receipt. You can print or save it as a PDF instead.'
      );
    }
  }

  function handlePrintReceipt() {
    if (!selectedReceipt) {
      return;
    }

    window.print();
  }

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
              {SUPPORTED_CURRENCIES.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => handleCurrencyChange(item)}
                  className={`px-3 text-xs font-semibold transition-colors ${
                    selectedCurrency === item
                      ? 'bg-emerald-900 text-white'
                      : 'text-gray-500 hover:bg-gray-50'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>

            {/* Statement Import */}

            <button
              type="button"
              onClick={openStatementModal}
              className="flex h-10 items-center gap-2 border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
            >
              <Upload size={15} strokeWidth={1.7} />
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
              <Plus size={15} strokeWidth={1.8} />
              Add transaction
            </button>

            {/* Period Selector */}

            <div className="relative">
              <button
                type="button"
                onClick={() => setPeriodOpen((open) => !open)}
                className="flex h-10 items-center gap-2 border border-gray-200 bg-white px-3 text-sm text-gray-700 transition-colors hover:bg-gray-50"
                aria-expanded={periodOpen}
                aria-haspopup="listbox"
              >
                <CalendarDays size={15} strokeWidth={1.7} />

                <span>{period.label}</span>

                <ChevronDown
                  size={14}
                  strokeWidth={1.7}
                  className={`text-gray-400 transition-transform ${
                    periodOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {periodOpen && (
                <div className="absolute right-0 z-30 mt-2 w-44 border border-gray-200 bg-white py-1 shadow-sm">
                  {periods.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setSelectedPeriod(item.key);
                        setPeriodOpen(false);
                      }}
                      className={`flex w-full px-3 py-2.5 text-left text-xs transition-colors ${
                        selectedPeriod === item.key
                          ? 'bg-emerald-50 font-medium text-emerald-900'
                          : 'text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Export */}

            <button
              type="button"
              onClick={handleExport}
              disabled={!canExport}
              className="flex h-10 items-center gap-2 border border-gray-200 bg-white px-3 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
              title={
                canExport
                  ? 'Export transactions'
                  : 'Available on Borderless Pro'
              }
            >
              {canExport ? (
                <Download size={15} strokeWidth={1.7} />
              ) : (
                <Lock size={14} strokeWidth={1.7} />
              )}

              <span className="hidden sm:inline">Export</span>
            </button>
          </div>
        </section>

        {/* Error */}

        {error && (
          <div className="mb-6 border border-red-200 bg-red-50 px-4 py-3">
            <p className="text-xs leading-5 text-red-700">
              {error}
            </p>
          </div>
        )}

        {/* Statement Import Guidance */}

        {plan === 'retail-starter' && (
          <section className="mb-6 border border-gray-200 bg-white">
            <div className="flex flex-col gap-3 px-5 py-5 sm:flex-row sm:items-center sm:px-6">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center bg-emerald-50 text-emerald-900">
                <FileText size={17} strokeWidth={1.7} />
              </div>

              <div>
                <p className="text-sm font-semibold text-gray-900">
                  Keep your records together
                </p>

                <p className="mt-1 text-xs leading-5 text-gray-500">
                  Add transactions manually or import an NGN bank statement
                  in PDF, CSV, XLS or XLSX format. XOF transactions can be
                  recorded manually with their actual exchange rate.
                </p>
              </div>

              <button
                type="button"
                onClick={openStatementModal}
                className="flex h-9 shrink-0 items-center justify-center gap-2 border border-gray-200 px-3 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 sm:ml-auto"
              >
                <Upload size={13} />
                Import statement
              </button>
            </div>
          </section>
        )}

        {/* Summary */}

        <section className="mb-6 grid grid-cols-1 gap-px border border-gray-200 bg-gray-200 sm:grid-cols-2 xl:grid-cols-4">
          <TransactionMetric
            label="Money in"
            value={
              loading
                ? '—'
                : formatCurrency(totalMoneyIn, selectedCurrency)
            }
            description={`Total money received in ${selectedCurrency} during ${period.label.toLowerCase()}.`}
            icon={ArrowDownRight}
            positive
          />

          <TransactionMetric
            label="Money out"
            value={
              loading
                ? '—'
                : formatCurrency(totalMoneyOut, selectedCurrency)
            }
            description={`Total money spent in ${selectedCurrency} during ${period.label.toLowerCase()}.`}
            icon={ArrowUpRight}
          />

          <TransactionMetric
            label="Money left"
            value={
              loading
                ? '—'
                : formatCurrency(
                    Math.abs(netMovement),
                    selectedCurrency
                  )
            }
            description={
              netMovement >= 0
                ? 'More money came in than went out.'
                : 'More money went out than came in.'
            }
            icon={netMovement >= 0 ? TrendingUp : TrendingDown}
            positive={netMovement >= 0}
          />

          <TransactionMetric
            label="Transactions"
            value={
              loading
                ? '—'
                : filteredTransactions.length.toLocaleString()
            }
            description={`Showing ${selectedCurrency} activity for ${period.label.toLowerCase()}.`}
            icon={BarChart3}
            neutral
          />
        </section>

        {/* Main Layout */}

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.8fr)]">

          {/* Left Column */}

          <div className="min-w-0 space-y-6">

            {/* Money Movement Chart */}

            <section className="w-full border border-gray-200 bg-white">
              <div className="flex flex-col gap-3 border-b border-gray-200 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div>
                  <p className="text-sm font-semibold text-gray-900">
                    Money In &amp; Out
                  </p>

                  <p className="mt-1 text-xs text-gray-400">
                    {selectedCurrency} movement for {period.label.toLowerCase()}.
                  </p>
                </div>

                <div className="flex items-center gap-4 text-[10px] text-gray-500">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#16A34A]" />
                    Money received
                  </span>

                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#DC2626]" />
                    Money spent
                  </span>
                </div>
              </div>

              <div className="p-4 sm:p-6">
                {loading ? (
                  <div className="flex h-64 items-end gap-3">
                    {Array.from({ length: 8 }).map((_, index) => (
                      <div
                        key={index}
                        className="flex-1 animate-pulse bg-gray-100"
                        style={{
                          height: `${30 + (index % 4) * 15}%`,
                        }}
                      />
                    ))}
                  </div>
                ) : chartPoints.every(
                    (point) =>
                      point.moneyIn === 0 &&
                      point.moneyOut === 0
                  ) ? (
                  <div className="flex h-64 items-center justify-center">
                    <div className="text-center">
                      <p className="text-sm font-medium text-gray-900">
                        No activity yet
                      </p>

                      <p className="mt-1 text-xs text-gray-400">
                        Add a transaction or import a bank statement.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={chartPoints}
                        margin={{
                          top: 8,
                          right: 12,
                          left: 0,
                          bottom: 0,
                        }}
                      >
                        <defs>
                          <linearGradient
                            id="transactions-income-fill"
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
                            id="transactions-expenses-fill"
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
                          interval="preserveStartEnd"
                          axisLine={false}
                          tickLine={false}
                          tick={{
                            fill: '#6B7280',
                            fontSize: 10,
                          }}
                          tickMargin={10}
                        />

                        <YAxis
                          width={55}
                          domain={[0, 'auto']}
                          axisLine={false}
                          tickLine={false}
                          tickCount={4}
                          tick={{
                            fill: '#9CA3AF',
                            fontSize: 9,
                          }}
                          tickFormatter={(value: number) => {
                            if (value >= 1000000) {
                              return `${(value / 1000000).toFixed(1)}m`;
                            }

                            if (value >= 1000) {
                              return `${(value / 1000).toFixed(0)}k`;
                            }

                            return value.toLocaleString();
                          }}
                        />

                        <Tooltip
                          cursor={{
                            stroke: '#CBD5E1',
                            strokeDasharray: '4 4',
                          }}
                          content={({ active, label }) => {
                            if (!active) return null;

                            const point = chartPoints.find(
                              (item) =>
                                item.label === String(label)
                            );

                            if (!point) return null;

                            return (
                              <div className="min-w-[170px] border border-gray-200 bg-white p-3 shadow-lg">
                                <p className="mb-2 text-xs font-semibold text-gray-900">
                                  {point.label}
                                </p>

                                <div className="flex items-center justify-between gap-4 text-xs">
                                  <span className="text-gray-500">
                                    Money received
                                  </span>

                                  <span className="font-semibold text-[#16A34A]">
                                    {formatCurrency(
                                      point.moneyIn,
                                      selectedCurrency
                                    )}
                                  </span>
                                </div>

                                <div className="mt-2 flex items-center justify-between gap-4 text-xs">
                                  <span className="text-gray-500">
                                    Money spent
                                  </span>

                                  <span className="font-semibold text-[#DC2626]">
                                    {formatCurrency(
                                      point.moneyOut,
                                      selectedCurrency
                                    )}
                                  </span>
                                </div>
                              </div>
                            );
                          }}
                        />

                        <Area
                          type="monotone"
                          dataKey="moneyIn"
                          name="Money received"
                          stroke="#16A34A"
                          strokeWidth={2}
                          fill="url(#transactions-income-fill)"
                          activeDot={{
                            r: 4,
                            strokeWidth: 0,
                          }}
                        />

                        <Area
                          type="monotone"
                          dataKey="moneyOut"
                          name="Money spent"
                          stroke="#DC2626"
                          strokeWidth={2}
                          fill="url(#transactions-expenses-fill)"
                          activeDot={{
                            r: 4,
                            strokeWidth: 0,
                          }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </section>

            {/* Transaction Ledger */}

            <section className="min-w-0 border border-gray-200 bg-white">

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
                      onClick={() => setFilterOpen((open) => !open)}
                      className={`flex h-9 items-center gap-2 border px-3 text-xs font-medium transition-colors ${
                        filterOpen
                          ? 'border-emerald-900 bg-emerald-50 text-emerald-900'
                          : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      <SlidersHorizontal size={14} strokeWidth={1.7} />
                      Filters
                    </button>

                    <div className="relative min-w-0 flex-1 sm:flex-none">
                      <Search
                        size={14}
                        strokeWidth={1.7}
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                      />

                      <input
                        type="search"
                        value={search}
                        onChange={(event) =>
                          setSearch(event.target.value)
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
                      value={selectedCategory}
                      options={categoryOptions}
                      onChange={setSelectedCategory}
                    />

                    <FilterSelect
                      label="Account"
                      value={selectedAccount}
                      options={accountOptions}
                      onChange={setSelectedAccount}
                    />

                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('');
                          setSelectedCategory('All categories');
                          setSelectedAccount('All accounts');
                        }}
                        className="h-9 w-full border border-gray-200 bg-white px-3 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-50"
                      >
                        Clear filters
                      </button>
                    </div>
                  </div>
                )}

                {selectedTransactions.length > 0 && (
                  <div className="mt-4 flex flex-col gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-gray-500">
                      {selectedTransactions.length} selected
                    </p>

                    <button
                      type="button"
                      onClick={handleExportSelected}
                      disabled={!canExport}
                      className="flex h-8 items-center justify-center gap-2 border border-gray-200 bg-white px-3 text-xs font-medium text-gray-600 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {canExport ? (
                        <Download size={13} />
                      ) : (
                        <Lock size={13} />
                      )}
                      Export selected
                    </button>
                  </div>
                )}
              </div>

              {/* Desktop Ledger */}

              <div className="hidden max-h-[620px] w-full overflow-auto md:block">
                <table className="w-full min-w-[760px] border-collapse">
                  <thead className="sticky top-0 z-10 bg-gray-50">
                    <tr className="border-b border-gray-100">
                      <th className="w-12 px-5 py-3 text-left">
                        <input
                          type="checkbox"
                          checked={allVisibleSelected}
                          onChange={toggleSelectAll}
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
                      Array.from({ length: 6 }).map((_, index) => (
                        <tr key={index}>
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
                      ))
                    ) : filteredTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={5}>
                          <div className="px-5 py-16 text-center">
                            <EmptyTransactions
                              onAdd={openAddTransaction}
                              onImport={openStatementModal}
                            />
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredTransactions.map((transaction) => (
                        <tr
                          key={transaction.id}
                          role="button"
                          tabIndex={0}
                          aria-label={`View receipt for ${transaction.description}`}
                          onClick={() => openReceipt(transaction)}
                          onKeyDown={(event) => {
                            if (
                              event.key === 'Enter' ||
                              event.key === ' '
                            ) {
                              event.preventDefault();
                              openReceipt(transaction);
                            }
                          }}
                          className="cursor-pointer transition-colors hover:bg-gray-50/70 focus:bg-emerald-50/50 focus:outline-none"
                        >
                          <td
                            className="px-5 py-4"
                            onClick={(event) => event.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={selectedTransactions.includes(
                                transaction.id
                              )}
                              onChange={() =>
                                toggleTransaction(transaction.id)
                              }
                              className="h-3.5 w-3.5 accent-emerald-900"
                              aria-label={`Select ${transaction.description}`}
                            />
                          </td>

                          <td className="px-3 py-4">
                            <div className="flex items-center gap-3">
                              <div
                                className={`flex h-9 w-9 shrink-0 items-center justify-center ${
                                  transaction.type === 'income'
                                    ? 'bg-emerald-50 text-emerald-900'
                                    : 'bg-gray-100 text-gray-500'
                                }`}
                              >
                                {transaction.type === 'income' ? (
                                  <ArrowDownRight size={16} strokeWidth={1.7} />
                                ) : (
                                  <ArrowUpRight size={16} strokeWidth={1.7} />
                                )}
                              </div>

                              <div className="min-w-0">
                                <p className="max-w-[260px] truncate text-sm font-medium text-gray-900">
                                  {transaction.description}
                                </p>

                                <div className="mt-1 flex flex-wrap items-center gap-2">
                                  <span className="text-[10px] text-gray-400">
                                    {transaction.reference}
                                  </span>

                                  <span className="text-[10px] text-gray-300">
                                    •
                                  </span>

                                  <span className="text-[10px] text-gray-400">
                                    {transaction.source === 'manual'
                                      ? 'Manual'
                                      : transaction.source === 'statement_import'
                                        ? 'Statement import'
                                        : transaction.source === 'bank_sync'
                                          ? 'Legacy synced record'
                                          : transaction.source === 'inventory_sale'
                                            ? 'Inventory sale'
                                            : transaction.source}
                                  </span>

                                  <span className="text-[10px] text-gray-300">
                                    •
                                  </span>

                                  <span className="text-[10px] text-gray-400">
                                    {transaction.currency}
                                  </span>

                                  <span className="text-[10px] text-gray-300">
                                    •
                                  </span>

                                  <span className="text-[10px] text-gray-400">
                                    {formatTransactionDate(transaction.date)}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="px-3 py-4">
                            <span className="inline-flex bg-gray-50 px-2 py-1 text-[10px] font-medium text-gray-600">
                              {transaction.category}
                            </span>
                          </td>

                          <td className="px-3 py-4">
                            <span className="text-xs text-gray-500">
                              {transaction.accountLabel}
                            </span>
                          </td>

                          <td className="px-3 py-4 text-right">
                            <p
                              className={`text-sm font-semibold ${
                                transaction.type === 'income'
                                  ? 'text-emerald-900'
                                  : 'text-gray-900'
                              }`}
                            >
                              {transaction.type === 'income' ? '+' : '-'}
                              {formatCurrency(
                                transaction.amount,
                                transaction.currency
                              )}
                            </p>

                            {transaction.currency === 'XOF' &&
                              transaction.hasValidConversion &&
                              transaction.amountBase !== null && (
                                <p className="mt-1 text-[10px] text-gray-400">
                                  NGN equivalent:{' '}
                                  {formatCurrency(transaction.amountBase)}
                                </p>
                              )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile Ledger */}

              <div className="max-h-[620px] divide-y divide-gray-100 overflow-y-auto md:hidden">
                {loading ? (
                  Array.from({ length: 5 }).map((_, index) => (
                    <div key={index} className="px-5 py-5">
                      <div className="h-4 w-44 animate-pulse bg-gray-100" />
                      <div className="mt-3 h-3 w-28 animate-pulse bg-gray-100" />
                    </div>
                  ))
                ) : filteredTransactions.length === 0 ? (
                  <div className="px-5 py-16 text-center">
                    <EmptyTransactions
                      onAdd={openAddTransaction}
                      onImport={openStatementModal}
                    />
                  </div>
                ) : (
                  filteredTransactions.map((transaction) => (
                    <div
                      key={transaction.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`View receipt for ${transaction.description}`}
                      onClick={() => openReceipt(transaction)}
                      onKeyDown={(event) => {
                        if (
                          event.key === 'Enter' ||
                          event.key === ' '
                        ) {
                          event.preventDefault();
                          openReceipt(transaction);
                        }
                      }}
                      className="cursor-pointer px-5 py-4 transition-colors hover:bg-gray-50 focus:bg-emerald-50/50 focus:outline-none"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <input
                            type="checkbox"
                            checked={selectedTransactions.includes(
                              transaction.id
                            )}
                            onClick={(event) => event.stopPropagation()}
                            onChange={() =>
                              toggleTransaction(transaction.id)
                            }
                            className="h-3.5 w-3.5 shrink-0 accent-emerald-900"
                            aria-label={`Select ${transaction.description}`}
                          />

                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center ${
                              transaction.type === 'income'
                                ? 'bg-emerald-50 text-emerald-900'
                                : 'bg-gray-100 text-gray-500'
                            }`}
                          >
                            {transaction.type === 'income' ? (
                              <ArrowDownRight size={16} strokeWidth={1.7} />
                            ) : (
                              <ArrowUpRight size={16} strokeWidth={1.7} />
                            )}
                          </div>

                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-gray-900">
                              {transaction.description}
                            </p>

                            <p className="mt-1 text-[10px] text-gray-400">
                              {transaction.category} · {transaction.accountLabel}
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <p
                            className={`text-sm font-semibold ${
                              transaction.type === 'income'
                                ? 'text-emerald-900'
                                : 'text-gray-900'
                            }`}
                          >
                            {transaction.type === 'income' ? '+' : '-'}
                            {formatCurrency(
                              transaction.amount,
                              transaction.currency
                            )}
                          </p>

                          {transaction.currency === 'XOF' &&
                            transaction.hasValidConversion &&
                            transaction.amountBase !== null && (
                              <p className="mt-1 text-[10px] text-gray-400">
                                NGN equivalent:{' '}
                                {formatCurrency(transaction.amountBase)}
                              </p>
                            )}
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-3 pl-[84px]">
                        <span className="truncate text-[10px] text-gray-400">
                          {transaction.reference}
                        </span>

                        <span className="shrink-0 text-right text-[10px] text-gray-400">
                          {formatTransactionDate(transaction.date)}
                        </span>
                      </div>

                      <div className="mt-2 flex items-center justify-between pl-[84px]">
                        <span className="text-[10px] text-gray-400">
                          {transaction.source === 'bank_sync'
                            ? 'Legacy synced record'
                            : transaction.source === 'statement_import'
                              ? 'Statement import'
                              : transaction.source === 'manual'
                                ? 'Manual'
                                : transaction.source}
                        </span>

                        <span className="text-[10px] text-gray-400">
                          {transaction.currency}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Ledger Footer */}

              <div className="flex flex-col gap-2 border-t border-gray-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <p className="text-[10px] text-gray-400">
                  Showing {filteredTransactions.length} of{' '}
                  {
                    transactions.filter(
                      (transaction) =>
                        transaction.currency === selectedCurrency
                    ).length
                  }{' '}
                  {selectedCurrency} transactions
                </p>

                <div className="flex items-center gap-4 text-[10px]">
                  <span className="text-gray-400">
                    Money left
                  </span>

                  <span
                    className={`font-semibold ${
                      netMovement >= 0
                        ? 'text-emerald-900'
                        : 'text-red-600'
                    }`}
                  >
                    {netMovement >= 0 ? '+' : '-'}
                    {formatCurrency(
                      Math.abs(netMovement),
                      selectedCurrency
                    )}
                  </span>
                </div>
              </div>
            </section>
          </div>

          {/* Right Column */}

          <div className="min-w-0 space-y-6">

            {/* Monietar Insight */}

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
                    <Zap size={17} strokeWidth={1.7} />
                  </div>
                </div>
              </div>

              <div className="p-5">
                <p className="text-lg font-medium leading-7">
                  {insightHeadline}
                </p>

                <p className="mt-4 text-sm leading-6 text-emerald-100">
                  {insightDescription}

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
                      {netMovement >= 0 ? '+' : '-'}
                      {formatCurrency(
                        Math.abs(netMovement),
                        selectedCurrency
                      )}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* Money In & Out */}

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
                  icon={ArrowDownRight}
                  label="Money in"
                  value={formatCurrency(
                    totalMoneyIn,
                    selectedCurrency
                  )}
                  percentage={totalMoneyIn > 0 ? 100 : 0}
                  positive
                />

                <MovementRow
                  icon={ArrowUpRight}
                  label="Money out"
                  value={formatCurrency(
                    totalMoneyOut,
                    selectedCurrency
                  )}
                  percentage={
                    totalMoneyIn > 0
                      ? Math.round(
                          (totalMoneyOut / totalMoneyIn) * 100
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
                        netMovement >= 0
                          ? 'text-emerald-900'
                          : 'text-red-600'
                      }`}
                    >
                      {netMovement >= 0 ? '+' : '-'}
                      {formatCurrency(
                        Math.abs(netMovement),
                        selectedCurrency
                      )}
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
                      <Receipt size={15} strokeWidth={1.7} />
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

                  <ArrowRight size={14} className="text-gray-400" />
                </button>

                <button
                  type="button"
                  onClick={openStatementModal}
                  className="flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-gray-50"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center bg-gray-50 text-gray-500">
                      <FileText size={15} strokeWidth={1.7} />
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

                  <ArrowRight size={14} className="text-gray-400" />
                </button>

                <button
                  type="button"
                  onClick={handleExport}
                  disabled={!canExport}
                  className="flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center bg-gray-50 text-gray-500">
                      {canExport ? (
                        <Download size={15} strokeWidth={1.7} />
                      ) : (
                        <Lock size={15} strokeWidth={1.7} />
                      )}
                    </div>

                    <div>
                      <p className="text-xs font-medium text-gray-900">
                        Export transactions
                      </p>

                      <p className="mt-0.5 text-[10px] text-gray-400">
                        {canExport
                          ? 'Download your transaction records'
                          : 'Available on Borderless Pro'}
                      </p>
                    </div>
                  </div>

                  <ArrowRight size={14} className="text-gray-400" />
                </button>
              </div>
            </section>

          </div>
        </div>
      </div>
            {/* =========================================================
          TRANSACTION RECEIPT
      ========================================================= */}

      {selectedReceipt && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeReceipt();
            }
          }}
        >
          <section
            id="monietar-transaction-receipt"
            role="dialog"
            aria-modal="true"
            aria-labelledby="receipt-title"
            className="my-auto w-full max-w-lg border border-gray-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4 sm:px-6">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-800">
                  Monietar
                </p>

                <h3
                  id="receipt-title"
                  className="mt-1 text-lg font-semibold text-gray-900"
                >
                  Transaction record
                </h3>
              </div>

              <button
                type="button"
                onClick={closeReceipt}
                className="flex h-9 w-9 items-center justify-center text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-900"
                aria-label="Close receipt"
              >
                <X size={18} />
              </button>
            </div>

            <div className="px-5 py-6 sm:px-6">
              <div className="text-center">
                <div
                  className={`mx-auto flex h-12 w-12 items-center justify-center ${
                    selectedReceipt.type === 'income'
                      ? 'bg-emerald-50 text-emerald-900'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  {selectedReceipt.type === 'income' ? (
                    <ArrowDownRight size={22} />
                  ) : (
                    <ArrowUpRight size={22} />
                  )}
                </div>

                <p className="mt-4 text-xs text-gray-400">
                  {selectedReceipt.type === 'income'
                    ? 'Money received'
                    : 'Money spent'}
                </p>

                <p
                  className={`mt-1 text-3xl font-semibold tracking-tight ${
                    selectedReceipt.type === 'income'
                      ? 'text-emerald-900'
                      : 'text-gray-900'
                  }`}
                >
                  {selectedReceipt.type === 'income' ? '+' : '-'}
                  {formatCurrency(
                    selectedReceipt.amount,
                    selectedReceipt.currency
                  )}
                </p>

                <span className="mt-3 inline-flex bg-gray-100 px-2.5 py-1 text-[10px] font-medium text-gray-600">
                  {selectedReceipt.category}
                </span>
              </div>

              <div className="my-6 border-t border-dashed border-gray-200" />

              <div className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <span className="text-xs text-gray-400">
                    Description
                  </span>

                  <span className="max-w-[65%] text-right text-xs font-medium text-gray-800">
                    {selectedReceipt.description}
                  </span>
                </div>

                <div className="flex items-start justify-between gap-4">
                  <span className="text-xs text-gray-400">
                    Transaction date
                  </span>

                  <span className="text-right text-xs font-medium text-gray-800">
                    {formatTransactionDate(selectedReceipt.date)}
                  </span>
                </div>

                {selectedReceipt.createdAt && (
                  <div className="flex items-start justify-between gap-4">
                    <span className="text-xs text-gray-400">
                      Recorded on
                    </span>

                    <span className="text-right text-xs font-medium text-gray-800">
                      {formatEntryTimestamp(
                        selectedReceipt.createdAt
                      )}
                    </span>
                  </div>
                )}

                <div className="flex items-start justify-between gap-4">
                  <span className="text-xs text-gray-400">
                    Reference
                  </span>

                  <span className="max-w-[65%] break-all text-right text-xs font-medium text-gray-800">
                    {selectedReceipt.reference || 'Not provided'}
                  </span>
                </div>

                <div className="flex items-start justify-between gap-4">
                  <span className="text-xs text-gray-400">
                    Account
                  </span>

                  <span className="text-right text-xs font-medium text-gray-800">
                    {selectedReceipt.accountLabel}
                  </span>
                </div>

                <div className="flex items-start justify-between gap-4">
                  <span className="text-xs text-gray-400">
                    Currency
                  </span>

                  <span className="text-right text-xs font-medium text-gray-800">
                    {selectedReceipt.currency}
                  </span>
                </div>

                {selectedReceipt.currency === 'XOF' && (
                  <>
                    <div className="flex items-start justify-between gap-4">
                      <span className="text-xs text-gray-400">
                        Agreed exchange rate
                      </span>

                      <span className="text-right text-xs font-medium text-gray-800">
                        {formatTransactionExchangeRate(
                          selectedReceipt
                        )}
                      </span>
                    </div>

                    {selectedReceipt.hasValidConversion &&
                      selectedReceipt.amountBase !== null && (
                        <div className="flex items-start justify-between gap-4">
                          <span className="text-xs text-gray-400">
                            NGN equivalent
                          </span>

                          <span className="text-right text-xs font-semibold text-gray-900">
                            {formatCurrency(
                              selectedReceipt.amountBase,
                              'NGN'
                            )}
                          </span>
                        </div>
                      )}
                  </>
                )}

                {selectedReceipt.notes && (
                  <div className="border-t border-gray-100 pt-4">
                    <p className="text-xs text-gray-400">
                      Notes
                    </p>

                    <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-gray-700">
                      {selectedReceipt.notes}
                    </p>
                  </div>
                )}
              </div>

              <div className="my-6 border-t border-dashed border-gray-200" />

              <p className="text-center text-[10px] leading-5 text-gray-400">
                This is a transaction record saved in Monietar.
                It is not a bank-issued payment confirmation.
              </p>

              {receiptNotice && (
                <p
                  role="status"
                  className="mt-4 text-center text-xs text-emerald-800"
                >
                  {receiptNotice}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-gray-100 bg-gray-50 px-5 py-4 sm:px-6">
              <button
                type="button"
                onClick={handleShareReceipt}
                className="flex h-10 items-center justify-center gap-2 border border-gray-200 bg-white text-xs font-medium text-gray-700 transition-colors hover:bg-gray-100"
              >
                <ArrowRight size={14} />
                Share receipt
              </button>

              <button
                type="button"
                onClick={handlePrintReceipt}
                className="flex h-10 items-center justify-center gap-2 bg-emerald-900 text-xs font-medium text-white transition-colors hover:bg-emerald-800"
              >
                <Download size={14} />
                Print / Save PDF
              </button>
            </div>
          </section>
        </div>
      )}

      {/* =========================================================
          ADD TRANSACTION MODAL
      ========================================================= */}

      {addTransactionOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-black/50 p-4"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !savingTransaction
            ) {
              closeAddTransaction();
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-transaction-title"
            className="my-auto w-full max-w-xl border border-gray-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4 sm:px-6">
              <div>
                <h3
                  id="add-transaction-title"
                  className="text-lg font-semibold text-gray-900"
                >
                  Add transaction
                </h3>

                <p className="mt-1 text-xs text-gray-400">
                  Record money received or money spent.
                </p>
              </div>

              <button
                type="button"
                onClick={closeAddTransaction}
                disabled={savingTransaction}
                className="flex h-9 w-9 items-center justify-center text-gray-400 hover:bg-gray-100 hover:text-gray-900 disabled:opacity-50"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form
              onSubmit={handleAddTransaction}
              className="max-h-[calc(100vh-130px)] space-y-5 overflow-y-auto px-5 py-5 sm:px-6"
            >
              {/* Transaction Type */}

              <div>
                <label className="mb-2 block text-xs font-medium text-gray-700">
                  Transaction type
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTransactionType('income')}
                    className={`flex h-11 items-center justify-center gap-2 border text-xs font-medium transition-colors ${
                      transactionType === 'income'
                        ? 'border-emerald-900 bg-emerald-50 text-emerald-900'
                        : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                    }`}
                  >
                    <ArrowDownRight size={15} />
                    Money received
                  </button>

                  <button
                    type="button"
                    onClick={() => setTransactionType('expense')}
                    className={`flex h-11 items-center justify-center gap-2 border text-xs font-medium transition-colors ${
                      transactionType === 'expense'
                        ? 'border-emerald-900 bg-emerald-50 text-emerald-900'
                        : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                    }`}
                  >
                    <ArrowUpRight size={15} />
                    Money spent
                  </button>
                </div>
              </div>

              {/* Amount and Currency */}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="transaction-amount"
                    className="mb-2 block text-xs font-medium text-gray-700"
                  >
                    Amount
                  </label>

                  <input
                    id="transaction-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={amount}
                    onChange={(event) =>
                      setAmount(event.target.value)
                    }
                    placeholder="0.00"
                    className="h-11 w-full border border-gray-200 px-3 text-sm outline-none focus:border-emerald-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="transaction-currency"
                    className="mb-2 block text-xs font-medium text-gray-700"
                  >
                    Currency
                  </label>

                  <select
                    id="transaction-currency"
                    value={currency}
                    onChange={(event) => {
                      const nextCurrency =
                        event.target.value as Currency;

                      setCurrency(nextCurrency);

                      const matchingAccount = accounts.find(
                        (account) =>
                          account.currency === nextCurrency
                      );

                      setAccountId(
                        matchingAccount?.id || ''
                      );

                      if (nextCurrency === 'NGN') {
                        setExchangeRate('');
                      }
                    }}
                    className="h-11 w-full border border-gray-200 bg-white px-3 text-sm outline-none focus:border-emerald-900"
                  >
                    <option value="NGN">
                      NGN — Nigerian Naira
                    </option>

                    <option value="XOF">
                      XOF — CFA Franc (manual rate required)
                    </option>
                  </select>
                </div>
              </div>

              {/* XOF Exchange Rate */}

              {currency === 'XOF' && (
                <div className="border border-amber-200 bg-amber-50 p-4">
                  <label
                    htmlFor="transaction-exchange-rate"
                    className="mb-2 block text-xs font-medium text-gray-800"
                  >
                    Actual agreed exchange rate
                  </label>

                  <input
                    id="transaction-exchange-rate"
                    type="number"
                    min="0.000001"
                    step="any"
                    required
                    value={exchangeRate}
                    onChange={(event) =>
                      setExchangeRate(event.target.value)
                    }
                    placeholder="NGN per 1 XOF"
                    className="h-11 w-full border border-gray-200 bg-white px-3 text-sm outline-none focus:border-emerald-900"
                  />

                  <p className="mt-2 text-[11px] leading-5 text-gray-600">
                    Enter the actual rate agreed for this transaction,
                    expressed as NGN per 1 XOF. Monietar will use this
                    rate to calculate its NGN equivalent.
                  </p>
                </div>
              )}

              {/* Category and Date */}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="transaction-category"
                    className="mb-2 block text-xs font-medium text-gray-700"
                  >
                    Category
                  </label>

                  <input
                    id="transaction-category"
                    type="text"
                    required
                    value={category}
                    onChange={(event) =>
                      setCategory(event.target.value)
                    }
                    placeholder="e.g. Sales, Supplies, Rent"
                    className="h-11 w-full border border-gray-200 px-3 text-sm outline-none focus:border-emerald-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="transaction-date"
                    className="mb-2 block text-xs font-medium text-gray-700"
                  >
                    Transaction date
                  </label>

                  <input
                    id="transaction-date"
                    type="date"
                    required
                    value={date}
                    onChange={(event) =>
                      setDate(event.target.value)
                    }
                    className="h-11 w-full border border-gray-200 px-3 text-sm outline-none focus:border-emerald-900"
                  />
                </div>
              </div>

              {/* Account */}

              <div>
                <label
                  htmlFor="transaction-account"
                  className="mb-2 block text-xs font-medium text-gray-700"
                >
                  Account
                </label>

                <select
                  id="transaction-account"
                  value={accountId}
                  onChange={(event) =>
                    setAccountId(event.target.value)
                  }
                  className="h-11 w-full border border-gray-200 bg-white px-3 text-sm outline-none focus:border-emerald-900"
                >
                  <option value="">
                    No account selected
                  </option>

                  {accounts
                    .filter(
                      (account) =>
                        account.currency === currency
                    )
                    .map((account) => (
                      <option
                        key={account.id}
                        value={account.id}
                      >
                        {account.name}
                      </option>
                    ))}
                </select>

                {accounts.filter(
                  (account) =>
                    account.currency === currency
                ).length === 0 && (
                  <p className="mt-2 text-[11px] text-gray-400">
                    No {currency} account is available. You can still
                    record this transaction without selecting an account.
                  </p>
                )}
              </div>

              {/* Description */}

              <div>
                <label
                  htmlFor="transaction-description"
                  className="mb-2 block text-xs font-medium text-gray-700"
                >
                  Description
                </label>

                <input
                  id="transaction-description"
                  type="text"
                  required
                  value={description}
                  onChange={(event) =>
                    setDescription(event.target.value)
                  }
                  placeholder="What was this transaction for?"
                  className="h-11 w-full border border-gray-200 px-3 text-sm outline-none focus:border-emerald-900"
                />
              </div>

              {/* Reference and Notes */}

              <div>
                <label
                  htmlFor="transaction-reference"
                  className="mb-2 block text-xs font-medium text-gray-700"
                >
                  Reference
                  <span className="ml-1 font-normal text-gray-400">
                    (optional)
                  </span>
                </label>

                <input
                  id="transaction-reference"
                  type="text"
                  value={reference}
                  onChange={(event) =>
                    setReference(event.target.value)
                  }
                  placeholder="Transaction reference"
                  className="h-11 w-full border border-gray-200 px-3 text-sm outline-none focus:border-emerald-900"
                />
              </div>

              <div>
                <label
                  htmlFor="transaction-notes"
                  className="mb-2 block text-xs font-medium text-gray-700"
                >
                  Notes
                  <span className="ml-1 font-normal text-gray-400">
                    (optional)
                  </span>
                </label>

                <textarea
                  id="transaction-notes"
                  rows={3}
                  value={notes}
                  onChange={(event) =>
                    setNotes(event.target.value)
                  }
                  placeholder="Add any additional details..."
                  className="w-full resize-y border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-900"
                />
              </div>

              {transactionError && (
                <div
                  role="alert"
                  className="border border-red-200 bg-red-50 px-3 py-3 text-xs leading-5 text-red-700"
                >
                  {transactionError}
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeAddTransaction}
                  disabled={savingTransaction}
                  className="h-11 border border-gray-200 px-5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={savingTransaction}
                  className="flex h-11 items-center justify-center gap-2 bg-emerald-900 px-6 text-xs font-medium text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {savingTransaction ? (
                    <>
                      <Loader2
                        size={14}
                        className="animate-spin"
                      />
                      Saving...
                    </>
                  ) : (
                    'Save transaction'
                  )}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* =========================================================
          STATEMENT IMPORT MODAL
      ========================================================= */}

      {statementModalOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-black/50 p-4"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !uploadingStatement
            ) {
              closeStatementModal();
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="statement-modal-title"
            className="my-auto w-full max-w-lg border border-gray-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4 sm:px-6">
              <div>
                <h3
                  id="statement-modal-title"
                  className="text-lg font-semibold text-gray-900"
                >
                  Add bank statement
                </h3>

                <p className="mt-1 text-xs text-gray-400">
                  Import transactions from your statement.
                </p>
              </div>

              <button
                type="button"
                onClick={closeStatementModal}
                disabled={uploadingStatement}
                className="flex h-9 w-9 items-center justify-center text-gray-400 hover:bg-gray-100 hover:text-gray-900 disabled:opacity-50"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-5 px-5 py-5 sm:px-6">

              <div className="border border-emerald-100 bg-emerald-50 p-4">
                <div className="flex items-start gap-3">
                  <FileText
                    size={18}
                    className="mt-0.5 shrink-0 text-emerald-900"
                  />

                  <div>
                    <p className="text-xs font-semibold text-emerald-950">
                      Statement import
                    </p>

                    <p className="mt-1 text-[11px] leading-5 text-emerald-900/80">
                      Import an NGN bank statement in PDF, CSV, XLS or
                      XLSX format. Review imported records in your
                      transaction ledger.
                    </p>
                  </div>
                </div>
              </div>

              {/* Currency */}

              <div>
                <label className="mb-2 block text-xs font-medium text-gray-700">
                  Statement currency
                </label>

                <div className="flex h-11 items-center justify-between border border-gray-200 bg-gray-50 px-3">
                  <span className="text-sm font-medium text-gray-800">
                    NGN — Nigerian Naira
                  </span>

                  <span className="text-[10px] text-gray-400">
                    Supported
                  </span>
                </div>

                <p className="mt-2 text-[11px] leading-5 text-gray-400">
                  XOF statements are not supported for import because
                  each transaction requires its own actual exchange
                  rate. Record XOF transactions manually instead.
                </p>
              </div>

              {/* Account */}

              <div>
                <label
                  htmlFor="statement-account"
                  className="mb-2 block text-xs font-medium text-gray-700"
                >
                  Account
                </label>

                <select
                  id="statement-account"
                  value={statementAccountId}
                  onChange={(event) =>
                    setStatementAccountId(event.target.value)
                  }
                  className="h-11 w-full border border-gray-200 bg-white px-3 text-sm outline-none focus:border-emerald-900"
                >
                  <option value="">
                    Select an NGN account
                  </option>

                  {accounts
                    .filter(
                      (account) =>
                        account.currency === 'NGN'
                    )
                    .map((account) => (
                      <option
                        key={account.id}
                        value={account.id}
                      >
                        {account.name}
                      </option>
                    ))}
                </select>
              </div>

              {/* File */}

              <div>
                <label
                  htmlFor="statement-file"
                  className="mb-2 block text-xs font-medium text-gray-700"
                >
                  Bank statement file
                </label>

                <label
                  htmlFor="statement-file"
                  className="flex cursor-pointer flex-col items-center justify-center border border-dashed border-gray-300 bg-gray-50 px-5 py-8 text-center transition-colors hover:border-emerald-700 hover:bg-emerald-50/30"
                >
                  <Upload
                    size={21}
                    className="text-gray-400"
                  />

                  <span className="mt-3 text-xs font-medium text-gray-700">
                    {statementFile
                      ? statementFile.name
                      : 'Choose a statement file'}
                  </span>

                  <span className="mt-1 text-[10px] text-gray-400">
                    PDF, CSV, XLS or XLSX
                  </span>

                  <input
                    id="statement-file"
                    type="file"
                    accept=".pdf,.csv,.xls,.xlsx,application/pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    className="sr-only"
                    onChange={(event) => {
                      setStatementFile(
                        event.target.files?.[0] || null
                      );

                      setStatementError(null);
                      setStatementPassword('');
                      setStatementPasswordRequired(false);
                    }}
                  />
                </label>

                {statementFile && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatementFile(null);
                      setStatementPassword('');
                      setStatementPasswordRequired(false);
                    }}
                    className="mt-2 text-[11px] font-medium text-red-600 hover:text-red-700"
                  >
                    Remove selected file
                  </button>
                )}
              </div>

              {/* PDF Password */}

              {statementPasswordRequired && (
                <div>
                  <label
                    htmlFor="statement-password"
                    className="mb-2 block text-xs font-medium text-gray-700"
                  >
                    PDF password
                  </label>

                  <input
                    id="statement-password"
                    type="password"
                    autoComplete="off"
                    value={statementPassword}
                    onChange={(event) =>
                      setStatementPassword(event.target.value)
                    }
                    placeholder="Enter the PDF password"
                    className="h-11 w-full border border-gray-200 px-3 text-sm outline-none focus:border-emerald-900"
                  />

                  <p className="mt-2 text-[10px] text-gray-400">
                    The password is submitted only with this import
                    request to process the protected statement.
                  </p>
                </div>
              )}

              {statementError && (
                <div
                  role="alert"
                  className="border border-red-200 bg-red-50 px-3 py-3 text-xs leading-5 text-red-700"
                >
                  {statementError}
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeStatementModal}
                  disabled={uploadingStatement}
                  className="h-11 border border-gray-200 px-5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={handleStatementUpload}
                  disabled={
                    uploadingStatement ||
                    !statementFile
                  }
                  className="flex h-11 items-center justify-center gap-2 bg-emerald-900 px-6 text-xs font-medium text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {uploadingStatement ? (
                    <>
                      <Loader2
                        size={14}
                        className="animate-spin"
                      />
                      Importing...
                    </>
                  ) : (
                    <>
                      <Upload size={14} />
                      Import statement
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

/*
|--------------------------------------------------------------------------
| PRINT STYLES
|--------------------------------------------------------------------------
*/

<style jsx global>{`
  @media print {
    body * {
      visibility: hidden !important;
    }

    #monietar-transaction-receipt,
    #monietar-transaction-receipt * {
      visibility: visible !important;
    }

    #monietar-transaction-receipt {
      position: absolute !important;
      inset: 0 auto auto 0 !important;
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 !important;
      border: 0 !important;
      box-shadow: none !important;
    }

    #monietar-transaction-receipt button {
      display: none !important;
    }

    @page {
      size: auto;
      margin: 12mm;
    }
  }
`}</style>

/*
|--------------------------------------------------------------------------
| HELPER COMPONENTS
|--------------------------------------------------------------------------
*/

function EmptyTransactions({
  onAdd,
  onImport,
}: {
  onAdd: (type?: TransactionType) => void;
  onImport: () => void;
}) {
  return (
    <div className="mx-auto max-w-sm">
      <div className="mx-auto flex h-12 w-12 items-center justify-center bg-gray-50 text-gray-400">
        <Receipt size={21} strokeWidth={1.5} />
      </div>

      <h3 className="mt-4 text-sm font-semibold text-gray-900">
        No transactions found
      </h3>

      <p className="mt-2 text-xs leading-5 text-gray-400">
        Your transactions will appear here when you add a record
        or import a bank statement.
      </p>

      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={() => onAdd()}
          className="flex h-9 items-center gap-2 bg-emerald-900 px-3 text-xs font-medium text-white hover:bg-emerald-800"
        >
          <Plus size={13} />
          Add transaction
        </button>

        <button
          type="button"
          onClick={onImport}
          className="flex h-9 items-center gap-2 border border-gray-200 px-3 text-xs font-medium text-gray-600 hover:bg-gray-50"
        >
          <Upload size={13} />
          Import statement
        </button>
      </div>
    </div>
  );
}

function TransactionMetric({
  label,
  value,
  description,
  icon: Icon,
  positive,
  neutral,
}: {
  label: string;
  value: string;
  description: string;
  icon: LucideIcon;
  positive?: boolean;
  neutral?: boolean;
}) {
  return (
    <div className="min-w-0 bg-white px-5 py-5 sm:px-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-gray-500">
          {label}
        </p>

        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center ${
            positive
              ? 'bg-emerald-50 text-emerald-800'
              : neutral
                ? 'bg-gray-50 text-gray-500'
                : 'bg-red-50 text-red-700'
          }`}
        >
          <Icon size={16} strokeWidth={1.7} />
        </div>
      </div>

      <p className="mt-4 break-words text-xl font-semibold tracking-tight text-gray-900 sm:text-2xl">
        {value}
      </p>

      <p className="mt-2 text-[10px] leading-4 text-gray-400">
        {description}
      </p>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label className="mb-2 block text-[10px] font-medium uppercase tracking-[0.1em] text-gray-400">
        {label}
      </label>

      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full border border-gray-200 bg-white px-3 text-xs text-gray-700 outline-none focus:border-emerald-900"
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );
}

function MovementRow({
  icon: Icon,
  label,
  value,
  percentage,
  positive,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  percentage: number;
  positive?: boolean;
}) {
  return (
    <div className="mb-5 last:mb-0">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Icon
            size={14}
            className={
              positive ? 'text-emerald-700' : 'text-red-600'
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

      <div className="h-1.5 overflow-hidden bg-gray-100">
        <div
          className={`h-full ${
            positive ? 'bg-emerald-700' : 'bg-red-500'
          }`}
          style={{
            width: `${Math.max(0, Math.min(100, percentage))}%`,
          }}
        />
      </div>
    </div>
  );
}