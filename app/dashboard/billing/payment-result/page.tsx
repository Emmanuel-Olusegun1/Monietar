
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  Clock3,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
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

export default function PaymentResultPage() {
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

      setPayment(result.payment);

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

  useEffect(() => {
    if (!reference) {
      setStatus('error');
      setMessage('No payment reference was provided.');
      return;
    }

    attemptsRef.current = 0;

    void verifyPayment();

    const interval = window.setInterval(() => {
      if (attemptsRef.current >= 12) {
        window.clearInterval(interval);
        return;
      }

      if (
        status === 'succeeded' ||
        status === 'failed' ||
        status === 'error'
      ) {
        window.clearInterval(interval);
        return;
      }

      attemptsRef.current += 1;
      void verifyPayment();
    }, 5000);

    return () => window.clearInterval(interval);
  }, [reference, verifyPayment, status]);

  const isSuccess =
    status === 'succeeded' && fulfilmentComplete;

  const isFailed = status === 'failed';
  const isPending = status === 'pending';
  const isChecking = status === 'checking';

  return (
    <main className="min-h-screen bg-[#090711] px-4 py-12 text-white sm:px-6">
      <div className="mx-auto flex min-h-[75vh] max-w-xl flex-col justify-center">
        <Link
          href="/dashboard"
          className="mb-8 inline-flex w-fit items-center gap-2 text-sm text-white/50 transition hover:text-white"
        >
          <ArrowLeft size={16} />
          Back to dashboard
        </Link>

        <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 shadow-2xl shadow-black/20 sm:p-9">
          <div className="mb-7 flex justify-center">
            <div
              className={`flex h-20 w-20 items-center justify-center rounded-full ${
                isSuccess
                  ? 'bg-emerald-500/10 text-emerald-400'
                  : isFailed
                    ? 'bg-red-500/10 text-red-400'
                    : 'bg-violet-500/10 text-violet-300'
              }`}
            >
              {isSuccess ? (
                <CheckCircle2 size={42} />
              ) : isFailed ? (
                <XCircle size={42} />
              ) : isPending || isChecking ? (
                <Loader2
                  size={42}
                  className="animate-spin"
                />
              ) : (
                <ShieldCheck size={42} />
              )}
            </div>
          </div>

          <div className="text-center">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.25em] text-violet-300">
              Monietar Payments
            </p>

            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              {isSuccess
                ? 'Payment successful'
                : isFailed
                  ? 'Payment unsuccessful'
                  : isPending
                    ? 'Payment processing'
                    : isChecking
                      ? 'Verifying your payment'
                      : 'Payment verification'}
            </h1>

            <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-white/55">
              {message}
            </p>
          </div>

          {payment && (
            <div className="mt-8 rounded-2xl border border-white/10 bg-black/20 p-5">
              <div className="mb-4 flex items-center justify-between gap-4">
                <span className="text-sm text-white/45">
                  Payment amount
                </span>

                <span className="text-lg font-semibold">
                  {formatAmount(
                    payment.amount,
                    payment.currency
                  )}
                </span>
              </div>

              <div className="mb-4 h-px bg-white/10" />

              <div className="flex items-start justify-between gap-4">
                <span className="text-sm text-white/45">
                  Reference
                </span>

                <span className="max-w-[65%] break-all text-right font-mono text-xs text-white/75">
                  {payment.reference || reference}
                </span>
              </div>

              <div className="mt-4 flex items-center justify-between gap-4">
                <span className="text-sm text-white/45">
                  Payment status
                </span>

                <span
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    isSuccess
                      ? 'bg-emerald-500/10 text-emerald-400'
                      : isFailed
                        ? 'bg-red-500/10 text-red-400'
                        : 'bg-amber-500/10 text-amber-300'
                  }`}
                >
                  {payment.status || status}
                </span>
              </div>

              {isSuccess && (
                <div className="mt-4 flex items-center gap-2 border-t border-white/10 pt-4 text-sm text-emerald-400">
                  <CheckCircle2 size={16} />
                  Purchase activation completed
                </div>
              )}

              {isPending && payment.status === 'succeeded' && (
                <div className="mt-4 flex items-center gap-2 border-t border-white/10 pt-4 text-sm text-amber-300">
                  <Clock3 size={16} />
                  Purchase activation is still pending
                </div>
              )}
            </div>
          )}

          {isPending && (
            <div className="mt-6 flex items-center justify-center gap-2 text-xs text-white/40">
              <Loader2 size={14} className="animate-spin" />
              Checking for updates
            </div>
          )}

          <div className="mt-8 flex flex-col gap-3">
            {isSuccess ? (
              <Link
                href="/dashboard"
                className="flex w-full items-center justify-center rounded-xl bg-violet-600 px-5 py-3.5 text-sm font-semibold transition hover:bg-violet-500"
              >
                Continue to dashboard
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  attemptsRef.current = 0;
                  void verifyPayment();
                }}
                disabled={checking || !reference}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3.5 text-sm font-semibold transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {checking ? (
                  <Loader2 size={17} className="animate-spin" />
                ) : (
                  <RefreshCw size={17} />
                )}
                {checking ? 'Checking payment...' : 'Check payment again'}
              </button>
            )}

            {isFailed && (
              <Link
                href="/pricing"
                className="flex w-full items-center justify-center rounded-xl border border-white/10 px-5 py-3.5 text-sm font-medium text-white/70 transition hover:bg-white/5 hover:text-white"
              >
                Return to pricing
              </Link>
            )}
          </div>

          <p className="mt-7 text-center text-xs leading-5 text-white/35">
            Keep this page open while your payment is being confirmed.
            If your payment was debited but is not confirmed, contact
            Monietar support with your payment reference.
          </p>
        </div>

        <p className="mt-6 text-center text-xs text-white/25">
          Secure payment verification powered by Flutterwave.
        </p>
      </div>
    </main>
  );
}
