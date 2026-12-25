
'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  Activity,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Download,
  Loader2,
  Package,
  RefreshCw,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';

type Sale = {
  id: string;
  product_id: string | null;
  transaction_id: string | null;
  quantity: number;
  unit_price: number;
  total_amount: number;
  currency: string;
  status: string;
  sale_date: string;
  customer_name: string | null;
  customer_reference: string | null;
  notes: string | null;
  created_at: string;
  user_id: string;
  product?: {
    id: string;
    name: string;
  } | null;
};

type ApiResponse = {
  success: boolean;
  message?: string;
  data?: {
    sales: Sale[];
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

export default function AssistantSalesPage() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);

  const loadSales = useCallback(async (silent = false) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError('');

    try {
      const response = await fetch('/api/assistant/sales', {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      const result = (await response.json()) as ApiResponse;

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Unable to load sales.'
        );
      }

      setSales(result.data?.sales ?? []);
    } catch (err) {
      console.error('Assistant sales error:', err);

      setError(
        err instanceof Error
          ? err.message
          : 'Something went wrong while loading sales.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  const filteredSales = useMemo(() => {
    let result = [...sales];

    if (statusFilter !== 'all') {
      result = result.filter(
        (sale) =>
          sale.status?.toLowerCase() === statusFilter
      );
    }

    if (dateFilter !== 'all') {
      const range = getDateRange(dateFilter);

      if (range) {
        result = result.filter((sale) => {
          const date = new Date(sale.sale_date);

          return (
            date >= range.start &&
            date <= range.end
          );
        });
      }
    }

    const query = search.trim().toLowerCase();

    if (query) {
      result = result.filter((sale) => {
        const searchable = [
          sale.product?.name,
          sale.customer_name,
          sale.customer_reference,
          sale.transaction_id,
          sale.notes,
          sale.status,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        return searchable.includes(query);
      });
    }

    return result.sort(
      (a, b) =>
        new Date(b.sale_date).getTime() -
        new Date(a.sale_date).getTime()
    );
  }, [sales, statusFilter, dateFilter, search]);

  const totals = useMemo(() => {
    const completed = filteredSales.filter(
      (sale) => sale.status?.toLowerCase() === 'completed'
    );

    return {
      revenue: completed.reduce(
        (sum, sale) =>
          sum + (Number(sale.total_amount) || 0),
        0
      ),
      units: completed.reduce(
        (sum, sale) =>
          sum + (Number(sale.quantity) || 0),
        0
      ),
      count: filteredSales.length,
      completedCount: completed.length,
    };
  }, [filteredSales]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredSales.length / PAGE_SIZE)
  );

  const paginatedSales = filteredSales.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, dateFilter]);

  const clearFilters = () => {
    setSearch('');
    setDateFilter('all');
    setStatusFilter('all');
    setPage(1);
  };

  const exportSales = () => {
    const headers = [
      'Date',
      'Product',
      'Quantity',
      'Unit Price',
      'Total Amount',
      'Currency',
      'Customer',
      'Customer Reference',
      'Status',
      'Transaction ID',
      'Notes',
    ];

    const rows = filteredSales.map((sale) => [
      sale.sale_date,
      sale.product?.name || 'Deleted product',
      sale.quantity,
      sale.unit_price,
      sale.total_amount,
      sale.currency,
      sale.customer_name || '',
      sale.customer_reference || '',
      sale.status,
      sale.transaction_id || '',
      sale.notes || '',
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
    link.download = `monietar-sales-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);
  };

  const hasFilters =
    search !== '' ||
    dateFilter !== 'all' ||
    statusFilter !== 'all';

  if (loading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <div className="text-center">
          <Loader2
            size={30}
            className="mx-auto animate-spin text-emerald-800"
          />

          <p className="mt-3 text-sm text-gray-500">
            Loading sales...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center bg-emerald-50 text-emerald-800">
            <ShoppingBag size={20} />
          </div>

          <div>
            <h1 className="text-xl font-semibold tracking-tight text-gray-900">
              Sales
            </h1>

            <p className="mt-0.5 text-xs text-gray-500">
              View sales recorded across your business.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadSales(true)}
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
            onClick={exportSales}
            disabled={!filteredSales.length}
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
              Unable to load sales
            </p>

            <p className="mt-1 text-xs leading-5 text-red-700">
              {error}
            </p>

            <button
              type="button"
              onClick={() => loadSales()}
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
              Sales revenue
            </p>

            <div className="flex h-8 w-8 items-center justify-center bg-emerald-50 text-emerald-700">
              <Activity size={17} />
            </div>
          </div>

          <p className="mt-3 text-xl font-semibold tracking-tight text-gray-900">
            {formatMoney(
              totals.revenue,
              filteredSales[0]?.currency || 'NGN'
            )}
          </p>

          <p className="mt-1 text-[10px] text-gray-400">
            Completed sales matching filters
          </p>
        </div>

        <div className="border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-gray-500">
              Units sold
            </p>

            <div className="flex h-8 w-8 items-center justify-center bg-blue-50 text-blue-700">
              <Package size={17} />
            </div>
          </div>

          <p className="mt-3 text-xl font-semibold tracking-tight text-gray-900">
            {totals.units.toLocaleString()}
          </p>

          <p className="mt-1 text-[10px] text-gray-400">
            Units from completed sales
          </p>
        </div>

        <div className="border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-gray-500">
              Sales records
            </p>

            <div className="flex h-8 w-8 items-center justify-center bg-purple-50 text-purple-700">
              <ShoppingBag size={17} />
            </div>
          </div>

          <p className="mt-3 text-xl font-semibold tracking-tight text-gray-900">
            {totals.count.toLocaleString()}
          </p>

          <p className="mt-1 text-[10px] text-gray-400">
            {totals.completedCount.toLocaleString()} completed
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
              placeholder="Search product, customer or reference..."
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

            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="h-10 w-full border border-gray-200 bg-white px-3 text-xs text-gray-600 outline-none focus:border-emerald-700 sm:w-[150px]"
            >
              <option value="all">All statuses</option>
              <option value="completed">Completed</option>
              <option value="pending">Pending</option>
              <option value="cancelled">Cancelled</option>
            </select>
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

      {/* Sales table */}
      <div className="mt-5 overflow-hidden border border-gray-200 bg-white">
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-4">
          <div>
            <h2 className="text-sm font-semibold text-gray-900">
              Sales history
            </h2>

            <p className="mt-1 text-[10px] text-gray-400">
              {filteredSales.length.toLocaleString()} records found
            </p>
          </div>

          <span className="text-[10px] text-gray-400">
            Page {page} of {totalPages}
          </span>
        </div>

        {paginatedSales.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-5 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center bg-gray-50 text-gray-400">
              <ShoppingBag size={22} />
            </div>

            <h3 className="mt-4 text-sm font-semibold text-gray-800">
              {hasFilters ? 'No matching sales' : 'No sales yet'}
            </h3>

            <p className="mt-1 max-w-sm text-xs leading-5 text-gray-400">
              {hasFilters
                ? 'Try changing your search or filters.'
                : 'Sales recorded by your business will appear here.'}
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
              <table className="w-full min-w-[900px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/70">
                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Product
                    </th>

                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Customer
                    </th>

                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Date
                    </th>

                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Quantity
                    </th>

                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Status
                    </th>

                    <th className="px-5 py-3 text-right text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Total
                    </th>

                    <th className="px-5 py-3 text-right text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Details
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {paginatedSales.map((sale) => (
                    <tr
                      key={sale.id}
                      className="transition hover:bg-gray-50/70"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center bg-emerald-50 text-emerald-800">
                            <Package size={17} />
                          </div>

                          <div className="min-w-0">
                            <p className="max-w-[220px] truncate text-xs font-semibold text-gray-800">
                              {sale.product?.name || 'Deleted product'}
                            </p>

                            <p className="mt-1 text-[10px] text-gray-400">
                              {formatMoney(
                                Number(sale.unit_price) || 0,
                                sale.currency || 'NGN'
                              )}{' '}
                              per unit
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        <p className="text-xs text-gray-700">
                          {sale.customer_name || 'Walk-in customer'}
                        </p>

                        {sale.customer_reference && (
                          <p className="mt-1 text-[10px] text-gray-400">
                            {sale.customer_reference}
                          </p>
                        )}
                      </td>

                      <td className="px-5 py-4">
                        <span className="text-xs text-gray-600">
                          {formatDate(sale.sale_date)}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <span className="text-xs font-medium text-gray-700">
                          {Number(sale.quantity).toLocaleString()}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex items-center px-2 py-1 text-[10px] font-medium ${
                            sale.status?.toLowerCase() === 'completed'
                              ? 'bg-emerald-50 text-emerald-700'
                              : sale.status?.toLowerCase() === 'pending'
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {sale.status || 'Unknown'}
                        </span>
                      </td>

                      <td className="px-5 py-4 text-right text-xs font-semibold tabular-nums text-gray-900">
                        {formatMoney(
                          Number(sale.total_amount) || 0,
                          sale.currency || 'NGN'
                        )}
                      </td>

                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedSale(sale)}
                          className="text-xs font-medium text-emerald-800 hover:text-emerald-950"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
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
                  filteredSales.length
                )}{' '}
                of {filteredSales.length}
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

      {/* Sale details */}
      {selectedSale && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 px-4 py-6"
          onClick={() => setSelectedSale(null)}
        >
          <div
            className="w-full max-w-md border border-gray-200 bg-white shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-gray-900">
                  Sale details
                </h3>

                <p className="mt-1 text-[10px] text-gray-400">
                  Full sales record
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedSale(null)}
                className="text-gray-400 transition hover:text-gray-700"
                aria-label="Close sale details"
              >
                <X size={18} />
              </button>
            </div>

            <div className="px-5 py-5">
              <div className="border border-gray-100 bg-gray-50 px-4 py-5 text-center">
                <div className="mx-auto flex h-10 w-10 items-center justify-center bg-emerald-50 text-emerald-800">
                  <ShoppingBag size={19} />
                </div>

                <p className="mt-3 text-[10px] font-medium uppercase tracking-wider text-gray-400">
                  Sale total
                </p>

                <p className="mt-1 text-2xl font-semibold tracking-tight text-gray-900">
                  {formatMoney(
                    Number(selectedSale.total_amount) || 0,
                    selectedSale.currency || 'NGN'
                  )}
                </p>
              </div>

              <div className="mt-5 space-y-4">
                {[
                  {
                    label: 'Product',
                    value: selectedSale.product?.name || 'Deleted product',
                  },
                  {
                    label: 'Customer',
                    value: selectedSale.customer_name || 'Walk-in customer',
                  },
                  {
                    label: 'Customer reference',
                    value: selectedSale.customer_reference || '—',
                  },
                  {
                    label: 'Quantity',
                    value: Number(selectedSale.quantity).toLocaleString(),
                  },
                  {
                    label: 'Unit price',
                    value: formatMoney(
                      Number(selectedSale.unit_price) || 0,
                      selectedSale.currency || 'NGN'
                    ),
                  },
                  {
                    label: 'Sale date',
                    value: formatDate(selectedSale.sale_date),
                  },
                  {
                    label: 'Status',
                    value: selectedSale.status || '—',
                  },
                  {
                    label: 'Transaction ID',
                    value: selectedSale.transaction_id || '—',
                  },
                  {
                    label: 'Recorded',
                    value: formatDateTime(selectedSale.created_at),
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

                {selectedSale.notes && (
                  <div className="border-t border-gray-100 pt-4">
                    <p className="text-xs text-gray-400">
                      Notes
                    </p>

                    <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-gray-700">
                      {selectedSale.notes}
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-gray-100 px-5 py-4">
              <button
                type="button"
                onClick={() => setSelectedSale(null)}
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
