
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
  CreditCard,
  ReceiptText,
} from 'lucide-react';

type PaymentStatus =
  | 'checking'
  | 'pending'
  | 'succeeded'
  | 'failed'
  | 'error';

type VerificationResponse = {
  success?: boolean;
  verified?: boolean;
  message?: string;
  payment?: {
    reference?: string;
    amount?: number;
    currency?: string;
    status?: string;
    paidAt?: string | null;
  };
  fulfilment?:
    | 'pending'
    | {
        status?: 'completed' | 'pending';
        data?: unknown;
      };
};

function formatAmount(amount?: number, currency?: string) {
  if (amount === undefined || !currency) return '';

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

function formatDate(value?: string | null) {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('en-NG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export default function PaymentResultContent() {
  const searchParams = useSearchParams();
  const reference = searchParams.get('reference');

  const [status, setStatus] =
    useState<PaymentStatus>('checking');

  const [message, setMessage] = useState(
    'We are confirming your payment with Flutterwave.'
  );

  const [payment, setPayment] =
    useState<VerificationResponse['payment']>();

  const [fulfilmentComplete, setFulfilmentComplete] =
    useState(false);

  const [checking, setChecking] = useState(false);

  const attemptsRef = useRef(0);
  const inFlightRef = useRef(false);

  const verifyPayment = useCallback(async () => {
    if (!reference || inFlightRef.current) return;

    inFlightRef.current = true;
    setChecking(true);

    try {
      const response = await fetch('/api/payments/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reference }),
        cache: 'no-store',
      });

      const result =
        (await response.json()) as VerificationResponse;

      if (result.payment) {
        setPayment(result.payment);
      }

      if (response.status === 401) {
        setStatus('error');
        setMessage(
          'Your session has expired. Sign in again and return to this page to verify your payment.'
        );
        return;
      }

      if (result.verified && result.payment?.status === 'succeeded') {
        const completed =
          typeof result.fulfilment === 'object' &&
          result.fulfilment?.status === 'completed';

        setFulfilmentComplete(completed);

        if (completed) {
          setStatus('succeeded');
          setMessage(
            'Your payment has been verified and your purchase is activated.'
          );
        } else {
          setStatus('pending');
          setMessage(
            'Your payment is confirmed. We are finishing the activation of your purchase.'
          );
        }

        return;
      }

      if (result.payment?.status === 'pending') {
        setStatus('pending');
        setMessage(
          result.message ||
            'Your payment is still processing. We will check again shortly.'
        );
        return;
      }

      if (
        result.payment?.status === 'failed' ||
        result.payment?.status === 'cancelled' ||
        result.payment?.status === 'refunded'
      ) {
        setStatus('failed');
        setMessage(
          result.message ||
            'We could not confirm a successful payment.'
        );
        return;
      }

      setStatus('error');
      setMessage(
        result.message ||
          'We could not verify your payment. You can try again.'
      );
    } catch (error) {
      console.error('Payment result verification failed:', error);

      setStatus('error');
      setMessage(
        'We could not reach the payment verification service. Please try again.'
      );
    } finally {
      inFlightRef.current = false;
      setChecking(false);
    }
  }, [reference]);

  // Automatic verification with a fixed polling lifecycle.
  useEffect(() => {
    if (!reference) {
      setStatus('error');
      setMessage('No payment reference was provided.');
      return;
    }

    attemptsRef.current = 0;
    void verifyPayment();

    const interval = window.setInterval(() => {
      if (
        attemptsRef.current >= 12 ||
        inFlightRef.current
      ) {
        return;
      }

      attemptsRef.current += 1;
      void verifyPayment();
    }, 5000);

    return () => window.clearInterval(interval);
  }, [reference, verifyPayment]);

  const isSuccess =
    status === 'succeeded' && fulfilmentComplete;

  const isFailed = status === 'failed';
  const isPending = status === 'pending';
  const isChecking = status === 'checking';

  const statusLabel = isSuccess
    ? 'Payment successful'
    : isFailed
      ? 'Payment unsuccessful'
      : isPending
        ? 'Payment processing'
        : isChecking
          ? 'Verifying payment'
          : 'Verification required';

  return (
    <main className="min-h-screen bg-[#f1f1f1] px-4 py-8 text-[#171717] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">

        {/* Breadcrumb */}
        <div className="mb-8">
          <Link
            href="/dashboard/billing"
            className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 transition hover:text-emerald-900"
          >
            <ArrowLeft size={16} />
            Back to billing
          </Link>
        </div>

        {/* Page heading */}
        <div className="mb-8">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-900/60">
            <CreditCard size={14} />
            Account management
          </div>

          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Payment confirmation
          </h1>

          <p className="mt-2 max-w-xl text-sm leading-6 text-gray-500">
            Review the status of your transaction and confirm that
            your Monietar purchase has been activated.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_300px]">

          {/* Main confirmation panel */}
          <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white">

            {/* Status header */}
            <div className="border-b border-gray-100 px-6 py-8 text-center sm:px-10 sm:py-10">
              <div
                className={`mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl ${
                  isSuccess
                    ? 'bg-emerald-50 text-emerald-700'
                    : isFailed
                      ? 'bg-red-50 text-red-600'
                      : isPending || isChecking
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-gray-100 text-gray-600'
                }`}
              >
                {isSuccess ? (
                  <CheckCircle2 size={32} />
                ) : isFailed ? (
                  <XCircle size={32} />
                ) : isPending || isChecking ? (
                  <Loader2 size={32} className="animate-spin" />
                ) : (
                  <ShieldCheck size={32} />
                )}
              </div>

              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-900/60">
                Monietar payments
              </p>

              <h2 className="text-2xl font-semibold tracking-tight">
                {statusLabel}
              </h2>

              <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-gray-500">
                {message}
              </p>

              <div className="mt-5 flex justify-center">
                <span
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                    isSuccess
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : isFailed
                        ? 'border-red-200 bg-red-50 text-red-700'
                        : 'border-amber-200 bg-amber-50 text-amber-700'
                  }`}
                >
                  {isSuccess ? (
                    <CheckCircle2 size={13} />
                  ) : isFailed ? (
                    <XCircle size={13} />
                  ) : (
                    <Clock3 size={13} />
                  )}

                  {payment?.status
                    ? payment.status.charAt(0).toUpperCase() +
                      payment.status.slice(1)
                    : status}
                </span>
              </div>
            </div>

            {/* Transaction details */}
            <div className="p-6 sm:p-8">
              <div className="mb-5 flex items-center gap-2">
                <ReceiptText size={17} className="text-emerald-900" />
                <h3 className="text-sm font-semibold">
                  Transaction details
                </h3>
              </div>

              <div className="rounded-xl border border-gray-100 bg-gray-50/70 p-5">
                <div className="mb-5">
                  <p className="text-xs text-gray-400">
                    Payment amount
                  </p>

                  <p className="mt-1 text-3xl font-semibold tracking-tight">
                    {formatAmount(
                      payment?.amount,
                      payment?.currency
                    ) || 'Awaiting confirmation'}
                  </p>
                </div>

                <div className="space-y-4 border-t border-gray-200 pt-4">
                  <div className="flex flex-col justify-between gap-1 sm:flex-row sm:items-center">
                    <span className="text-xs text-gray-500">
                      Payment reference
                    </span>

                    <span className="break-all font-mono text-xs font-medium text-gray-800 sm:text-right">
                      {payment?.reference || reference || '—'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs text-gray-500">
                      Payment date
                    </span>

                    <span className="text-xs font-medium text-gray-800">
                      {formatDate(payment?.paidAt)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs text-gray-500">
                      Payment provider
                    </span>

                    <span className="text-xs font-medium text-gray-800">
                      Flutterwave
                    </span>
                  </div>
                </div>
              </div>

              {/* Activation status */}
              {payment?.status === 'succeeded' && (
                <div
                  className={`mt-5 flex items-start gap-3 rounded-xl border p-4 ${
                    isSuccess
                      ? 'border-emerald-100 bg-emerald-50/70'
                      : 'border-amber-100 bg-amber-50/70'
                  }`}
                >
                  {isSuccess ? (
                    <CheckCircle2
                      size={18}
                      className="mt-0.5 shrink-0 text-emerald-700"
                    />
                  ) : (
                    <Clock3
                      size={18}
                      className="mt-0.5 shrink-0 text-amber-700"
                    />
                  )}

                  <div>
                    <p
                      className={`text-sm font-semibold ${
                        isSuccess
                          ? 'text-emerald-800'
                          : 'text-amber-800'
                      }`}
                    >
                      {isSuccess
                        ? 'Purchase activated'
                        : 'Activation in progress'}
                    </p>

                    <p className="mt-1 text-xs leading-5 text-gray-600">
                      {isSuccess
                        ? 'Your payment has been confirmed and the corresponding purchase has been activated.'
                        : 'Your payment is confirmed. Your purchase activation is not yet complete. You can retry verification below.'}
                    </p>
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                {isSuccess ? (
                  <Link
                    href="/dashboard"
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-900 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-emerald-800"
                  >
                    Continue to dashboard
                    <ArrowRight size={16} />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      attemptsRef.current = 0;
                      void verifyPayment();
                    }}
                    disabled={checking || !reference}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-900 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {checking ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <RefreshCw size={16} />
                    )}

                    {checking
                      ? 'Checking payment...'
                      : 'Verify payment again'}
                  </button>
                )}

                <Link
                  href="/dashboard/billing"
                  className="inline-flex items-center justify-center rounded-xl border border-gray-200 bg-white px-5 py-3.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
                >
                  View billing history
                </Link>
              </div>
            </div>
          </section>

          {/* Sidebar */}
          <aside className="space-y-5">

            {/* Security card */}
            <div className="rounded-2xl border border-gray-200 bg-white p-5">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-900">
                <ShieldCheck size={20} />
              </div>

              <h3 className="text-sm font-semibold">
                Secure payment verification
              </h3>

              <p className="mt-2 text-xs leading-6 text-gray-500">
                Monietar confirms payments directly with Flutterwave
                before activating purchases. An authorization response
                alone does not count as a completed payment.
              </p>

              <div className="mt-4 flex items-center gap-2 border-t border-gray-100 pt-4 text-xs font-medium text-emerald-800">
                <CheckCircle2 size={14} />
                Protected transaction verification
              </div>
            </div>

            {/* Help card */}
            <div className="rounded-2xl border border-gray-200 bg-white p-5">
              <h3 className="text-sm font-semibold">
                Need assistance?
              </h3>

              <p className="mt-2 text-xs leading-6 text-gray-500">
                If your account was debited but your payment is still
                pending, keep your transaction reference and contact
                Monietar support.
              </p>

              <Link
                href="/contact"
                className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-emerald-900 transition hover:text-emerald-700"
              >
                Contact support
                <ArrowRight size={14} />
              </Link>
            </div>

            {/* Billing link */}
            <Link
              href="/dashboard/billing"
              className="flex items-center justify-between rounded-2xl border border-gray-200 bg-white p-5 transition hover:border-emerald-200"
            >
              <div>
                <p className="text-sm font-semibold">
                  Billing & Payments
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  Manage your transactions
                </p>
              </div>

              <ArrowRight size={17} className="text-emerald-900" />
            </Link>
          </aside>
        </div>

        <p className="mt-7 text-center text-xs text-gray-400">
          Secure payment processing powered by Flutterwave.
        </p>
      </div>
    </main>
  );
}
