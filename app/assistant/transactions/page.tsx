
'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Download,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';

type Transaction = {
  id: string;
  user_id: string;
  type: string;
  amount: number;
  currency: string;
  category: string | null;
  description: string | null;
  date: string;
  created_at: string;
  status: string;
  reference: string | null;
  notes: string | null;
  source: string | null;
};

type ApiResponse = {
  success: boolean;
  message?: string;
  data?: {
    transactions: Transaction[];
  };
};

type DateFilter =
  | 'all'
  | 'today'
  | 'this-week'
  | 'this-month'
  | 'last-month';

const PAGE_SIZE = 15;

const formatMoney = (
  amount: number,
  currency: string
) => {
  try {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: currency || 'NGN',
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency || 'NGN'} ${amount.toLocaleString()}`;
  }
};

const formatDate = (value: string) => {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
};

const formatDateTime = (value: string) => {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
};

const normalizeType = (type: string) =>
  type?.toLowerCase() || '';

const isIncome = (type: string) =>
  ['income', 'credit', 'deposit', 'sale'].includes(
    normalizeType(type)
  );

const getTypeLabel = (type: string) => {
  const normalized = normalizeType(type);

  if (isIncome(normalized)) return 'Money in';

  if (
    ['expense', 'debit', 'withdrawal', 'payment'].includes(
      normalized
    )
  ) {
    return 'Money out';
  }

  return type
    ? type.charAt(0).toUpperCase() + type.slice(1)
    : 'Transaction';
};

const getDateRange = (filter: DateFilter) => {
  const now = new Date();

  const start = new Date(now);
  const end = new Date(now);

  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);

  if (filter === 'today') {
    return { start, end };
  }

  if (filter === 'this-week') {
    const day = start.getDay();
    const difference = day === 0 ? 6 : day - 1;

    start.setDate(start.getDate() - difference);
    return { start, end };
  }

  if (filter === 'this-month') {
    start.setDate(1);
    return { start, end };
  }

  if (filter === 'last-month') {
    start.setDate(1);
    start.setMonth(start.getMonth() - 1);

    end.setDate(0);
    end.setHours(23, 59, 59, 999);

    return { start, end };
  }

  return null;
};

export default function AssistantTransactionsPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [page, setPage] = useState(1);

  const [selectedTransaction, setSelectedTransaction] =
    useState<Transaction | null>(null);

  const loadTransactions = useCallback(async (silent = false) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError('');

    try {
      const response = await fetch('/api/assistant/transactions', {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      const result = (await response.json()) as ApiResponse;

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Unable to load transactions.'
        );
      }

      setTransactions(result.data?.transactions ?? []);
    } catch (err) {
      console.error('Assistant transactions error:', err);

      setError(
        err instanceof Error
          ? err.message
          : 'Something went wrong while loading transactions.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  const filteredTransactions = useMemo(() => {
    let result = [...transactions];

    if (typeFilter !== 'all') {
      result = result.filter((transaction) => {
        const income = isIncome(transaction.type);

        return typeFilter === 'income'
          ? income
          : !income;
      });
    }

    if (dateFilter !== 'all') {
      const range = getDateRange(dateFilter);

      if (range) {
        result = result.filter((transaction) => {
          const date = new Date(transaction.date);

          return (
            date >= range.start &&
            date <= range.end
          );
        });
      }
    }

    const query = search.trim().toLowerCase();

    if (query) {
      result = result.filter((transaction) => {
        const searchable = [
          transaction.description,
          transaction.category,
          transaction.reference,
          transaction.type,
          transaction.source,
          transaction.notes,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        return searchable.includes(query);
      });
    }

    return result.sort(
      (a, b) =>
        new Date(b.date).getTime() -
        new Date(a.date).getTime()
    );
  }, [transactions, typeFilter, dateFilter, search]);

  const totals = useMemo(() => {
    let income = 0;
    let expenses = 0;

    filteredTransactions.forEach((transaction) => {
      const amount = Number(transaction.amount) || 0;

      if (isIncome(transaction.type)) {
        income += amount;
      } else {
        expenses += amount;
      }
    });

    return {
      income,
      expenses,
      count: filteredTransactions.length,
    };
  }, [filteredTransactions]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredTransactions.length / PAGE_SIZE)
  );

  const paginatedTransactions = filteredTransactions.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

  useEffect(() => {
    setPage(1);
  }, [search, typeFilter, dateFilter]);

  const clearFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setDateFilter('all');
    setPage(1);
  };

  const exportTransactions = () => {
    const headers = [
      'Date',
      'Type',
      'Category',
      'Description',
      'Amount',
      'Currency',
      'Status',
      'Reference',
      'Source',
    ];

    const rows = filteredTransactions.map((transaction) => [
      transaction.date,
      transaction.type,
      transaction.category || '',
      transaction.description || '',
      transaction.amount,
      transaction.currency,
      transaction.status,
      transaction.reference || '',
      transaction.source || '',
    ]);

    const escapeCsv = (value: unknown) =>
      `"${String(value ?? '').replace(/"/g, '""')}"`;

    const csv = [
      headers.map(escapeCsv).join(','),
      ...rows.map((row) =>
        row.map(escapeCsv).join(',')
      ),
    ].join('\n');

    const blob = new Blob([csv], {
      type: 'text/csv;charset=utf-8;',
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = `monietar-transactions-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);
  };

  const hasFilters =
    search !== '' ||
    typeFilter !== 'all' ||
    dateFilter !== 'all';

  if (loading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <div className="text-center">
          <Loader2
            size={30}
            className="mx-auto animate-spin text-emerald-800"
          />
          <p className="mt-3 text-sm text-gray-500">
            Loading transactions...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center bg-emerald-50 text-emerald-800">
              <Activity size={19} />
            </div>

            <div>
              <h1 className="text-xl font-semibold tracking-tight text-gray-900">
                Transactions
              </h1>

              <p className="mt-0.5 text-xs text-gray-500">
                View your business financial activity.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadTransactions(true)}
            disabled={refreshing}
            className="inline-flex items-center justify-center gap-2 border border-gray-200 bg-white px-3 py-2.5 text-xs font-medium text-gray-600 transition hover:bg-gray-50 disabled:opacity-50"
          >
            <RefreshCw
              size={14}
              className={refreshing ? 'animate-spin' : ''}
            />
            Refresh
          </button>

          <button
            type="button"
            onClick={exportTransactions}
            disabled={!filteredTransactions.length}
            className="inline-flex items-center justify-center gap-2 bg-emerald-900 px-3 py-2.5 text-xs font-medium text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download size={14} />
            Export CSV
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="mt-6 flex items-start gap-3 border border-red-200 bg-red-50 p-4">
          <CircleAlert
            size={18}
            className="mt-0.5 shrink-0 text-red-600"
          />

          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-red-800">
              Unable to load transactions
            </p>

            <p className="mt-1 text-xs leading-5 text-red-700">
              {error}
            </p>

            <button
              type="button"
              onClick={() => loadTransactions()}
              className="mt-2 text-xs font-semibold text-red-800 underline"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {/* Summary */}
      <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-gray-500">
              Money in
            </p>

            <div className="flex h-8 w-8 items-center justify-center bg-emerald-50 text-emerald-700">
              <ArrowDownLeft size={17} />
            </div>
          </div>

          <p className="mt-3 text-xl font-semibold tracking-tight text-gray-900">
            {formatMoney(totals.income, transactions[0]?.currency || 'NGN')}
          </p>

          <p className="mt-1 text-[10px] text-gray-400">
            Based on current filters
          </p>
        </div>

        <div className="border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-gray-500">
              Money out
            </p>

            <div className="flex h-8 w-8 items-center justify-center bg-red-50 text-red-700">
              <ArrowUpRight size={17} />
            </div>
          </div>

          <p className="mt-3 text-xl font-semibold tracking-tight text-gray-900">
            {formatMoney(totals.expenses, transactions[0]?.currency || 'NGN')}
          </p>

          <p className="mt-1 text-[10px] text-gray-400">
            Based on current filters
          </p>
        </div>

        <div className="border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-gray-500">
              Transactions
            </p>

            <div className="flex h-8 w-8 items-center justify-center bg-blue-50 text-blue-700">
              <Activity size={17} />
            </div>
          </div>

          <p className="mt-3 text-xl font-semibold tracking-tight text-gray-900">
            {totals.count.toLocaleString()}
          </p>

          <p className="mt-1 text-[10px] text-gray-400">
            Matching records
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="mt-7 border border-gray-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />

            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search description, category or reference..."
              className="h-10 w-full border border-gray-200 bg-white pl-9 pr-9 text-xs text-gray-700 outline-none transition placeholder:text-gray-400 focus:border-emerald-700"
            />

            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative">
              <Filter
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              />

              <select
                value={typeFilter}
                onChange={(event) => setTypeFilter(event.target.value)}
                className="h-10 w-full appearance-none border border-gray-200 bg-white pl-9 pr-8 text-xs text-gray-600 outline-none focus:border-emerald-700 sm:w-[150px]"
              >
                <option value="all">All types</option>
                <option value="income">Money in</option>
                <option value="expense">Money out</option>
              </select>
            </div>

            <div className="relative">
              <CalendarDays
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              />

              <select
                value={dateFilter}
                onChange={(event) =>
                  setDateFilter(event.target.value as DateFilter)
                }
                className="h-10 w-full appearance-none border border-gray-200 bg-white pl-9 pr-8 text-xs text-gray-600 outline-none focus:border-emerald-700 sm:w-[160px]"
              >
                <option value="all">All dates</option>
                <option value="today">Today</option>
                <option value="this-week">This week</option>
                <option value="this-month">This month</option>
                <option value="last-month">Last month</option>
              </select>
            </div>
          </div>
        </div>

        {hasFilters && (
          <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-3">
            <p className="text-[11px] text-gray-400">
              Showing filtered results
            </p>

            <button
              type="button"
              onClick={clearFilters}
              className="text-[11px] font-medium text-emerald-800 hover:text-emerald-950"
            >
              Clear filters
            </button>
          </div>
        )}
      </div>

      {/* Transaction table */}
      <div className="mt-5 overflow-hidden border border-gray-200 bg-white">
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-4">
          <div>
            <h2 className="text-sm font-semibold text-gray-900">
              Transaction history
            </h2>

            <p className="mt-1 text-[10px] text-gray-400">
              {filteredTransactions.length.toLocaleString()} records found
            </p>
          </div>

          <span className="text-[10px] text-gray-400">
            Page {page} of {totalPages}
          </span>
        </div>

        {paginatedTransactions.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-5 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center bg-gray-50 text-gray-400">
              <Activity size={22} />
            </div>

            <h3 className="mt-4 text-sm font-semibold text-gray-800">
              {hasFilters
                ? 'No matching transactions'
                : 'No transactions yet'}
            </h3>

            <p className="mt-1 max-w-sm text-xs leading-5 text-gray-400">
              {hasFilters
                ? 'Try changing your search or filters to find what you are looking for.'
                : 'Business transactions will appear here as financial activity is recorded.'}
            </p>

            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/70">
                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Transaction
                    </th>

                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Category
                    </th>

                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Date
                    </th>

                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Status
                    </th>

                    <th className="px-5 py-3 text-right text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Amount
                    </th>

                    <th className="px-5 py-3 text-right text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Details
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {paginatedTransactions.map((transaction) => {
                    const income = isIncome(transaction.type);

                    return (
                      <tr
                        key={transaction.id}
                        className="transition hover:bg-gray-50/70"
                      >
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center ${
                                income
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-red-50 text-red-600'
                              }`}
                            >
                              {income ? (
                                <ArrowDownLeft size={17} />
                              ) : (
                                <ArrowUpRight size={17} />
                              )}
                            </div>

                            <div className="min-w-0">
                              <p className="max-w-[260px] truncate text-xs font-semibold text-gray-800">
                                {transaction.description ||
                                  getTypeLabel(transaction.type)}
                              </p>

                              <p className="mt-1 text-[10px] text-gray-400">
                                {getTypeLabel(transaction.type)}
                                {transaction.reference
                                  ? ` · ${transaction.reference}`
                                  : ''}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="px-5 py-4">
                          <span className="text-xs text-gray-600">
                            {transaction.category || 'Uncategorised'}
                          </span>
                        </td>

                        <td className="px-5 py-4">
                          <span className="text-xs text-gray-600">
                            {formatDate(transaction.date)}
                          </span>
                        </td>

                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex items-center px-2 py-1 text-[10px] font-medium ${
                              transaction.status?.toLowerCase() === 'completed'
                                ? 'bg-emerald-50 text-emerald-700'
                                : transaction.status?.toLowerCase() === 'pending'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-gray-100 text-gray-600'
                            }`}
                          >
                            {transaction.status || 'Unknown'}
                          </span>
                        </td>

                        <td
                          className={`px-5 py-4 text-right text-xs font-semibold tabular-nums ${
                            income
                              ? 'text-emerald-700'
                              : 'text-gray-800'
                          }`}
                        >
                          {income ? '+' : '−'}
                          {formatMoney(
                            Number(transaction.amount) || 0,
                            transaction.currency || 'NGN'
                          )}
                        </td>

                        <td className="px-5 py-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedTransaction(transaction)
                            }
                            className="text-xs font-medium text-emerald-800 hover:text-emerald-950"
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="flex flex-col gap-3 border-t border-gray-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] text-gray-400">
                Showing{' '}
                {(page - 1) * PAGE_SIZE + 1}–{' '}
                {Math.min(
                  page * PAGE_SIZE,
                  filteredTransactions.length
                )}{' '}
                of {filteredTransactions.length}
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPage((current) => Math.max(1, current - 1))
                  }
                  disabled={page <= 1}
                  className="flex h-8 w-8 items-center justify-center border border-gray-200 text-gray-500 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-30"
                  aria-label="Previous page"
                >
                  <ChevronLeft size={15} />
                </button>

                <span className="min-w-[70px] text-center text-xs text-gray-500">
                  {page} / {totalPages}
                </span>

                <button
                  type="button"
                  onClick={() =>
                    setPage((current) =>
                      Math.min(totalPages, current + 1)
                    )
                  }
                  disabled={page >= totalPages}
                  className="flex h-8 w-8 items-center justify-center border border-gray-200 text-gray-500 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-30"
                  aria-label="Next page"
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Transaction details modal */}
      {selectedTransaction && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 px-4 py-6"
          onClick={() => setSelectedTransaction(null)}
        >
          <div
            className="w-full max-w-md border border-gray-200 bg-white shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-gray-900">
                  Transaction details
                </h3>

                <p className="mt-1 text-[10px] text-gray-400">
                  Full transaction record
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedTransaction(null)}
                className="text-gray-400 transition hover:text-gray-700"
                aria-label="Close transaction details"
              >
                <X size={18} />
              </button>
            </div>

            <div className="px-5 py-5">
              <div className="border border-gray-100 bg-gray-50 px-4 py-5 text-center">
                <div
                  className={`mx-auto flex h-10 w-10 items-center justify-center ${
                    isIncome(selectedTransaction.type)
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-red-50 text-red-600'
                  }`}
                >
                  {isIncome(selectedTransaction.type) ? (
                    <ArrowDownLeft size={19} />
                  ) : (
                    <ArrowUpRight size={19} />
                  )}
                </div>

                <p className="mt-3 text-[10px] font-medium uppercase tracking-wider text-gray-400">
                  {getTypeLabel(selectedTransaction.type)}
                </p>

                <p className="mt-1 text-2xl font-semibold tracking-tight text-gray-900">
                  {isIncome(selectedTransaction.type) ? '+' : '−'}
                  {formatMoney(
                    Number(selectedTransaction.amount) || 0,
                    selectedTransaction.currency || 'NGN'
                  )}
                </p>
              </div>

              <div className="mt-5 space-y-4">
                {[
                  {
                    label: 'Description',
                    value: selectedTransaction.description || '—',
                  },
                  {
                    label: 'Category',
                    value: selectedTransaction.category || '—',
                  },
                  {
                    label: 'Date',
                    value: formatDateTime(selectedTransaction.date),
                  },
                  {
                    label: 'Status',
                    value: selectedTransaction.status || '—',
                  },
                  {
                    label: 'Reference',
                    value: selectedTransaction.reference || '—',
                  },
                  {
                    label: 'Source',
                    value: selectedTransaction.source || '—',
                  },
                  {
                    label: 'Recorded',
                    value: formatDateTime(selectedTransaction.created_at),
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-start justify-between gap-4"
                  >
                    <p className="text-xs text-gray-400">
                      {item.label}
                    </p>

                    <p className="max-w-[65%] break-words text-right text-xs font-medium text-gray-700">
                      {item.value}
                    </p>
                  </div>
                ))}

                {selectedTransaction.notes && (
                  <div className="border-t border-gray-100 pt-4">
                    <p className="text-xs text-gray-400">
                      Notes
                    </p>

                    <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-gray-700">
                      {selectedTransaction.notes}
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-gray-100 px-5 py-4">
              <button
                type="button"
                onClick={() => setSelectedTransaction(null)}
                className="w-full bg-emerald-900 px-4 py-3 text-xs font-medium text-white transition hover:bg-emerald-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
