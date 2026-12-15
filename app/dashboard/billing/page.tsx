
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  Clock3,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';

type PaymentStatus =
  | 'pending'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'refunded'
  | string;

type Payment = {
  id: string;
  reference: string;
  product_type: string;
  product_code: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  provider: string;
  paid_at: string | null;
  fulfilled_at: string | null;
  created_at: string;
};

type HistoryResponse = {
  success?: boolean;
  message?: string;
  payments?: Payment[];
};

type VerifyResponse = {
  success?: boolean;
  verified?: boolean;
  message?: string;
  payment?: {
    reference?: string;
    status?: string;
  };
  fulfilment?: {
    status?: string;
  } | 'pending';
};

const FILTERS = [
  'All',
  'Successful',
  'Pending',
  'Failed',
  'Refunded',
] as const;

type Filter = (typeof FILTERS)[number];

function formatMoney(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString()}`;
  }
}

function formatDate(value: string | null) {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function getProductName(payment: Payment) {
  const code = payment.product_code?.replace(/_/g, ' ') || '';

  if (code) {
    return code.replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  const type = payment.product_type?.replace(/_/g, ' ') || 'Payment';

  return type.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function getStatusLabel(status: string) {
  switch (status) {
    case 'succeeded':
      return 'Successful';
    case 'pending':
      return 'Pending';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
    case 'refunded':
      return 'Refunded';
    default:
      return status.replace(/_/g, ' ');
  }
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    succeeded: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    pending: 'bg-amber-50 text-amber-700 border-amber-100',
    failed: 'bg-red-50 text-red-700 border-red-100',
    cancelled: 'bg-gray-100 text-gray-600 border-gray-200',
    refunded: 'bg-blue-50 text-blue-700 border-blue-100',
  };

  const icons: Record<string, React.ReactNode> = {
    succeeded: <CheckCircle2 size={13} />,
    pending: <Clock3 size={13} />,
    failed: <XCircle size={13} />,
    cancelled: <XCircle size={13} />,
    refunded: <ArrowDownLeft size={13} />,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5  border px-2.5 py-1 text-[11px] font-semibold ${
        styles[status] ||
        'border-gray-200 bg-gray-50 text-gray-600'
      }`}
    >
      {icons[status]}
      {getStatusLabel(status)}
    </span>
  );
}

export default function BillingPage() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [verifyingAll, setVerifyingAll] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('All');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadPayments = useCallback(async (silent = false) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError('');

    try {
      const response = await fetch('/api/payments/history', {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache',
        },
      });

      const result = (await response.json()) as HistoryResponse;

      if (response.status === 401) {
        throw new Error('Your session has expired. Please sign in again.');
      }

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Unable to load payment history.'
        );
      }

      setPayments(result.payments || []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load payment history.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  const pendingPayments = useMemo(
    () => payments.filter((payment) => payment.status === 'pending'),
    [payments]
  );

  const successfulPayments = useMemo(
    () => payments.filter((payment) => payment.status === 'succeeded'),
    [payments]
  );

  const totalPaid = useMemo(
    () =>
      successfulPayments.reduce(
        (total, payment) => total + Number(payment.amount || 0),
        0
      ),
    [successfulPayments]
  );

  const currency = successfulPayments[0]?.currency || 'NGN';

  const filteredPayments = useMemo(() => {
    return payments.filter((payment) => {
      const matchesFilter =
        filter === 'All' ||
        (filter === 'Successful' && payment.status === 'succeeded') ||
        (filter === 'Pending' && payment.status === 'pending') ||
        (filter === 'Failed' &&
          ['failed', 'cancelled'].includes(payment.status)) ||
        (filter === 'Refunded' && payment.status === 'refunded');

      const query = search.trim().toLowerCase();

      const matchesSearch =
        !query ||
        payment.reference.toLowerCase().includes(query) ||
        getProductName(payment).toLowerCase().includes(query);

      return matchesFilter && matchesSearch;
    });
  }, [payments, filter, search]);

  const verifyPayment = useCallback(
    async (payment: Payment) => {
      setVerifyingId(payment.id);
      setNotice('');
      setError('');

      try {
        const response = await fetch('/api/payments/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            reference: payment.reference,
          }),
          cache: 'no-store',
        });

        const result = (await response.json()) as VerifyResponse;

        if (response.status === 401) {
          throw new Error('Your session has expired. Please sign in again.');
        }

        if (!response.ok && response.status !== 409) {
          throw new Error(result.message || 'Payment verification failed.');
        }

        if (
          result.payment?.status === 'succeeded' &&
          result.fulfilment &&
          typeof result.fulfilment === 'object' &&
          result.fulfilment.status === 'completed'
        ) {
          setNotice(
            `Payment ${payment.reference} is confirmed and your purchase is activated.`
          );
        } else if (result.payment?.status === 'succeeded') {
          setNotice(
            `Payment ${payment.reference} is confirmed. Purchase activation is still being processed.`
          );
        } else {
          setNotice(
            result.message || `Payment ${payment.reference} is still being checked.`
          );
        }

        await loadPayments(true);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to verify this payment.'
        );
      } finally {
        setVerifyingId(null);
      }
    },
    [loadPayments]
  );

  const verifyAllPending = useCallback(async () => {
    if (!pendingPayments.length || verifyingAll) return;

    setVerifyingAll(true);
    setNotice('');
    setError('');

    let confirmed = 0;
    let stillPending = 0;
    let failedChecks = 0;

    try {
      // Verify sequentially to avoid overwhelming the provider API.
      for (const payment of pendingPayments) {
        try {
          const response = await fetch('/api/payments/verify', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              reference: payment.reference,
            }),
            cache: 'no-store',
          });

          const result = (await response.json()) as VerifyResponse;

          if (!response.ok && response.status !== 409) {
            failedChecks += 1;
            continue;
          }

          if (result.payment?.status === 'succeeded') {
            confirmed += 1;
          } else {
            stillPending += 1;
          }
        } catch {
          failedChecks += 1;
        }
      }

      await loadPayments(true);

      setNotice(
        `Verification finished: ${confirmed} confirmed, ${stillPending} still processing, ${failedChecks} could not be checked.`
      );
    } finally {
      setVerifyingAll(false);
    }
  }, [pendingPayments, verifyingAll, loadPayments]);

  const exportHistory = useCallback(() => {
    if (!payments.length) return;

    const headers = [
      'Reference',
      'Product',
      'Amount',
      'Currency',
      'Status',
      'Date',
      'Paid At',
    ];

    const rows = payments.map((payment) => [
      payment.reference,
      getProductName(payment),
      payment.amount,
      payment.currency,
      payment.status,
      payment.created_at,
      payment.paid_at || '',
    ]);

    const csv = [headers, ...rows]
      .map((row) =>
        row
          .map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');

    const blob = new Blob([csv], {
      type: 'text/csv;charset=utf-8;',
    });

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');

    anchor.href = url;
    anchor.download = `monietar-payment-history-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;

    anchor.click();
    URL.revokeObjectURL(url);
  }, [payments]);

  return (
    <main className="min-h-screen bg-[#f1f1f1] px-4 py-7 text-[#171717] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1440px]">

        {/* Page heading */}
        <div className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-emerald-900/60">
              <Wallet size={14} />
              Account management
            </div>

            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Billing & Payments
            </h1>

            <p className="mt-2 max-w-xl text-sm leading-6 text-gray-500">
              Manage your Monietar purchases, track transactions,
              and review your payment history.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void loadPayments(true)}
              disabled={refreshing || loading}
              className="inline-flex items-center justify-center gap-2  border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-700 transition hover:border-gray-300 hover:bg-gray-50 disabled:opacity-50"
            >
              <RefreshCw
                size={15}
                className={refreshing ? 'animate-spin' : ''}
              />
              Refresh
            </button>

            <Link
              href="/pricing"
              className="inline-flex items-center justify-center gap-2  bg-emerald-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800"
            >
              <Plus size={16} />
              Explore plans
            </Link>
          </div>
        </div>

        {/* Notices */}
        {notice && (
          <div className="mb-5 flex items-start gap-3  border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
            <p>{notice}</p>
          </div>
        )}

        {error && (
          <div className="mb-5 flex items-start gap-3  border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <XCircle size={18} className="mt-0.5 shrink-0" />
            <p>{error}</p>
          </div>
        )}

        {/* Summary cards */}
        <div className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className=" border border-gray-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-500">
                Total paid
              </span>
              <span className="flex h-9 w-9 items-center justify-center  bg-emerald-50 text-emerald-900">
                <Wallet size={17} />
              </span>
            </div>

            <p className="mt-5 text-2xl font-semibold tracking-tight">
              {loading ? '—' : formatMoney(totalPaid, currency)}
            </p>

            <p className="mt-1 text-xs text-gray-400">
              Across successful payments
            </p>
          </div>

          <div className=" border border-gray-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-500">
                Successful payments
              </span>
              <span className="flex h-9 w-9 items-center justify-center  bg-emerald-50 text-emerald-900">
                <CheckCircle2 size={17} />
              </span>
            </div>

            <p className="mt-5 text-2xl font-semibold tracking-tight">
              {loading ? '—' : successfulPayments.length}
            </p>

            <p className="mt-1 text-xs text-gray-400">
              Completed transactions
            </p>
          </div>

          <div className=" border border-gray-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-500">
                Pending payments
              </span>
              <span className="flex h-9 w-9 items-center justify-center  bg-amber-50 text-amber-700">
                <Clock3 size={17} />
              </span>
            </div>

            <p className="mt-5 text-2xl font-semibold tracking-tight">
              {loading ? '—' : pendingPayments.length}
            </p>

            <p className="mt-1 text-xs text-gray-400">
              Awaiting confirmation
            </p>
          </div>

          <div className=" border border-gray-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-500">
                Total transactions
              </span>
              <span className="flex h-9 w-9 items-center justify-center  bg-gray-100 text-gray-700">
                <CreditCard size={17} />
              </span>
            </div>

            <p className="mt-5 text-2xl font-semibold tracking-tight">
              {loading ? '—' : payments.length}
            </p>

            <p className="mt-1 text-xs text-gray-400">
              Recorded payment attempts
            </p>
          </div>
        </div>

        {/* Pending payment notice */}
        {pendingPayments.length > 0 && (
          <section className="mb-8 overflow-hidden  border border-amber-200 bg-white">
            <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center  bg-amber-50 text-amber-700">
                  <Clock3 size={19} />
                </div>

                <div>
                  <h2 className="font-semibold">
                    Payments awaiting confirmation
                  </h2>
                  <p className="mt-1 text-sm leading-6 text-gray-500">
                    You have {pendingPayments.length} payment
                    {pendingPayments.length === 1 ? '' : 's'} that
                    {pendingPayments.length === 1 ? ' is' : ' are'} still
                    awaiting confirmation. Check their status with
                    Flutterwave.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void verifyAllPending()}
                disabled={verifyingAll || verifyingId !== null}
                className="inline-flex shrink-0 items-center justify-center gap-2  bg-emerald-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {verifyingAll ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <ShieldCheck size={16} />
                )}
                {verifyingAll
                  ? 'Verifying payments...'
                  : 'Verify all pending'}
              </button>
            </div>
          </section>
        )}

        {/* Payment history */}
        <section className="overflow-hidden  border border-gray-200 bg-white">
          <div className="flex flex-col gap-4 border-b border-gray-100 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-lg font-semibold">
                Payment history
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                Your recent Monietar transactions and purchase records.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative">
                <Search
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search reference or product"
                  className="h-11 w-full  border border-gray-200 bg-white pl-9 pr-3 text-sm outline-none transition placeholder:text-gray-400 focus:border-emerald-800 sm:w-64"
                />
              </div>

              <button
                type="button"
                onClick={exportHistory}
                disabled={!payments.length}
                className="inline-flex h-11 items-center justify-center gap-2  border border-gray-200 px-4 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-40"
              >
                <Download size={15} />
                Export CSV
              </button>
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap gap-2 border-b border-gray-100 px-5 py-4 sm:px-6">
            {FILTERS.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setFilter(item)}
                className={` px-4 py-2 text-xs font-semibold transition ${
                  filter === item
                    ? 'bg-emerald-900 text-white'
                    : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                }`}
              >
                {item}
                {item === 'Pending' && pendingPayments.length > 0 && (
                  <span className="ml-2">
                    {pendingPayments.length}
                  </span>
                )}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 text-gray-400">
              <Loader2 size={25} className="animate-spin text-emerald-900" />
              <p className="text-sm">Loading your payment history...</p>
            </div>
          ) : filteredPayments.length === 0 ? (
            <div className="flex min-h-[300px] flex-col items-center justify-center px-6 text-center">
              <div className="flex h-14 w-14 items-center justify-center  bg-gray-100 text-gray-400">
                <FileText size={24} />
              </div>

              <h3 className="mt-5 font-semibold">
                {payments.length
                  ? 'No matching transactions'
                  : 'No payment history yet'}
              </h3>

              <p className="mt-2 max-w-sm text-sm leading-6 text-gray-500">
                {payments.length
                  ? 'Try changing your search or selecting another payment status.'
                  : 'Your Monietar purchases and payment records will appear here when you make your first payment.'}
              </p>

              {!payments.length && (
                <Link
                  href="/pricing"
                  className="mt-5 inline-flex items-center gap-2  bg-emerald-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800"
                >
                  Explore plans
                  <ArrowRight size={15} />
                </Link>
              )}
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[850px] text-left">
                  <thead>
                    <tr className="border-b border-gray-100 bg-gray-50/70 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                      <th className="px-6 py-4">Transaction</th>
                      <th className="px-6 py-4">Reference</th>
                      <th className="px-6 py-4">Date</th>
                      <th className="px-6 py-4">Amount</th>
                      <th className="px-6 py-4">Status</th>
                      <th className="px-6 py-4 text-right">Action</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-gray-100">
                    {filteredPayments.map((payment) => (
                      <tr
                        key={payment.id}
                        className="transition hover:bg-gray-50/70"
                      >
                        <td className="px-6 py-5">
                          <div className="font-medium text-gray-900">
                            {getProductName(payment)}
                          </div>
                          <div className="mt-1 text-xs capitalize text-gray-400">
                            {payment.product_type?.replace(/_/g, ' ')}
                          </div>
                        </td>

                        <td className="px-6 py-5">
                          <span className="font-mono text-xs text-gray-500">
                            {payment.reference}
                          </span>
                        </td>

                        <td className="px-6 py-5 text-sm text-gray-500">
                          {formatDate(payment.created_at)}
                        </td>

                        <td className="px-6 py-5 text-sm font-semibold text-gray-900">
                          {formatMoney(
                            Number(payment.amount),
                            payment.currency
                          )}
                        </td>

                        <td className="px-6 py-5">
                          <StatusBadge status={payment.status} />
                          {payment.status === 'succeeded' &&
                            !payment.fulfilled_at && (
                              <p className="mt-1 text-[10px] text-amber-600">
                                Activation pending
                              </p>
                            )}
                        </td>

                        <td className="px-6 py-5 text-right">
                          {payment.status === 'pending' ? (
                            <button
                              type="button"
                              onClick={() => void verifyPayment(payment)}
                              disabled={
                                verifyingId !== null || verifyingAll
                              }
                              className="inline-flex items-center justify-center gap-2  border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-50 disabled:opacity-40"
                            >
                              {verifyingId === payment.id ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <RefreshCw size={13} />
                              )}
                              Verify
                            </button>
                          ) : (
                            <span className="text-xs text-gray-300">
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile payment cards */}
              <div className="divide-y divide-gray-100 md:hidden">
                {filteredPayments.map((payment) => (
                  <div key={payment.id} className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-gray-900">
                          {getProductName(payment)}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-gray-400">
                          {payment.reference}
                        </p>
                      </div>

                      <StatusBadge status={payment.status} />
                    </div>

                    <div className="mt-5 flex items-end justify-between gap-3">
                      <div>
                        <p className="text-lg font-semibold">
                          {formatMoney(
                            Number(payment.amount),
                            payment.currency
                          )}
                        </p>
                        <p className="mt-1 flex items-center gap-1 text-xs text-gray-400">
                          <CalendarDays size={12} />
                          {formatDate(payment.created_at)}
                        </p>
                      </div>

                      {payment.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void verifyPayment(payment)}
                          disabled={
                            verifyingId !== null || verifyingAll
                          }
                          className="inline-flex items-center gap-2  border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-900 disabled:opacity-40"
                        >
                          {verifyingId === payment.id ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <RefreshCw size={13} />
                          )}
                          Verify
                        </button>
                      )}
                    </div>

                    {payment.status === 'succeeded' &&
                      !payment.fulfilled_at && (
                        <p className="mt-3 text-xs text-amber-600">
                          Payment confirmed. Purchase activation is pending.
                        </p>
                      )}
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="flex flex-col justify-between gap-2 border-t border-gray-100 bg-gray-50/50 px-5 py-4 text-xs text-gray-400 sm:flex-row sm:items-center sm:px-6">
            <span>
              Showing {filteredPayments.length} of {payments.length} transactions
            </span>
            <span>Payment records are securely retrieved from Monietar.</span>
          </div>
        </section>
      </div>
    </main>
  );
}
