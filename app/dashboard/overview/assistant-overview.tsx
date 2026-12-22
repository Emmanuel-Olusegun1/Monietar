
'use client';

import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CircleAlert,
  Clock3,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

const BUSINESS_TIME_ZONE = 'Africa/Lagos';

type Vault = {
  id: string;
  name: string;
  currency: string | null;
  balance: number | string | null;
};

type Movement = {
  id: string;
  cash_vault_id: string | null;
  type: string;
  amount: number | string;
  currency: string | null;
  description: string | null;
  category: string;
  date: string;
  created_at: string | null;
};

type AssistantData = {
  businessName: string;
  assistantName: string;
  vaults: Vault[];
  movements: Movement[];
};

function toNumber(value: number | string | null | undefined) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getLagosDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;

  return `${year}-${month}-${day}`;
}

function getGreeting() {
  const hour = Number(
    new Intl.DateTimeFormat('en-NG', {
      timeZone: BUSINESS_TIME_ZONE,
      hour: '2-digit',
      hour12: false,
    })
      .formatToParts(new Date())
      .find((part) => part.type === 'hour')?.value ?? 0
  );

  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatMoney(amount: number, currency: string | null) {
  const code = (currency || 'NGN').toUpperCase();

  try {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: code,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${code} ${amount.toLocaleString('en-NG')}`;
  }
}

function formatMovementDate(date: string, createdAt: string | null) {
  const value = createdAt ? new Date(createdAt) : new Date(`${date}T00:00:00`);

  if (Number.isNaN(value.getTime())) return date;

  return new Intl.DateTimeFormat('en-NG', {
    timeZone: BUSINESS_TIME_ZONE,
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(value);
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

  if (!email) return 'there';

  return email
    .split('@')[0]
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function AssistantOverview() {
  const supabase = useMemo(() => createClient(), []);

  const [data, setData] = useState<AssistantData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    async function loadAssistantOverview() {
      setLoading(true);
      setError(null);

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;

        if (!user) {
          throw new Error('Please sign in to access your store workspace.');
        }

        const { data: membership, error: membershipError } =
          await supabase
            .from('business_members')
            .select('id, business_id, role, is_owner, accepted_at')
            .eq('user_id', user.id)
            .eq('is_owner', false)
            .not('accepted_at', 'is', null)
            .maybeSingle();

        if (membershipError) throw membershipError;

        if (!membership) {
          throw new Error(
            'Your accepted store membership could not be found. Please contact the business owner.'
          );
        }

        const [
          businessResult,
          accessResult,
        ] = await Promise.all([
          supabase
            .from('businesses')
            .select('name')
            .eq('id', membership.business_id)
            .maybeSingle(),

          supabase
            .from('cash_vault_access')
            .select('cash_vault_id')
            .eq('business_id', membership.business_id)
            .eq('member_user_id', user.id),
        ]);

        if (businessResult.error) throw businessResult.error;
        if (accessResult.error) throw accessResult.error;

        const vaultIds = [
          ...new Set(
            (accessResult.data ?? []).map((item) => item.cash_vault_id)
          ),
        ];

        let vaults: Vault[] = [];
        let movements: Movement[] = [];

        if (vaultIds.length > 0) {
          const [vaultResult, movementResult] = await Promise.all([
            supabase
              .from('cash_vaults')
              .select('id, name, currency, balance')
              .in('id', vaultIds)
              .order('created_at', { ascending: true }),

            supabase
              .from('transactions')
              .select(`
                id,
                cash_vault_id,
                type,
                amount,
                currency,
                description,
                category,
                date,
                created_at
              `)
              .in('cash_vault_id', vaultIds)
              .eq('status', 'completed')
              .eq('is_deleted', false)
              .order('date', { ascending: false })
              .order('created_at', { ascending: false })
              .limit(30),
          ]);

          if (vaultResult.error) throw vaultResult.error;
          if (movementResult.error) throw movementResult.error;

          vaults = (vaultResult.data ?? []) as Vault[];
          movements = (movementResult.data ?? []) as Movement[];
        }

        if (!mounted) return;

        setData({
          businessName: businessResult.data?.name || 'Your store',
          assistantName: getDisplayName(
            user.user_metadata || {},
            user.email
          ),
          vaults,
          movements,
        });
      } catch (loadError) {
        console.error('Assistant overview error:', loadError);

        if (!mounted) return;

        setError(
          loadError instanceof Error
            ? loadError.message
            : 'We could not load your store workspace.'
        );
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadAssistantOverview();

    return () => {
      mounted = false;
    };
  }, [supabase]);

  const today = getLagosDate();

  const todayMovements = useMemo(
    () => (data?.movements ?? []).filter((item) => item.date === today),
    [data?.movements, today]
  );

  const todayIncome = todayMovements
    .filter((item) => item.type === 'income')
    .reduce((sum, item) => sum + toNumber(item.amount), 0);

  const todayExpenses = todayMovements
    .filter((item) => item.type === 'expense')
    .reduce((sum, item) => sum + toNumber(item.amount), 0);

  const currencyTotals = useMemo(() => {
    const totals = new Map<string, number>();

    for (const vault of data?.vaults ?? []) {
      const currency = (vault.currency || 'NGN').toUpperCase();
      totals.set(
        currency,
        (totals.get(currency) ?? 0) + toNumber(vault.balance)
      );
    }

    return [...totals.entries()];
  }, [data?.vaults]);

  return (
    <main className="min-h-full bg-[#f1f1f1] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="mx-auto max-w-[1500px]">
        <section className="mb-7">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-gray-400">
            Store operations
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl">
              {getGreeting()}, {data?.assistantName || 'there'}.
            </h2>

            <span className="border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.08em] text-emerald-900">
              Store assistant
            </span>
          </div>

          <p className="mt-2 text-sm leading-6 text-gray-500">
            {data?.businessName || 'Your store'} · Keep daily cash operations moving and up to date.
          </p>
        </section>

        {error && (
          <section className="mb-6 border border-red-200 bg-red-50 px-5 py-4">
            <div className="flex items-start gap-3">
              <CircleAlert size={17} className="mt-0.5 shrink-0 text-red-600" />
              <div>
                <p className="text-sm font-medium text-red-900">
                  We couldn&apos;t load your store workspace.
                </p>
                <p className="mt-1 text-xs leading-5 text-red-700">{error}</p>
              </div>
            </div>
          </section>
        )}

        <section className="mb-6 border border-emerald-100 bg-emerald-900 px-5 py-5 text-white sm:px-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold">Keep the store moving.</p>
              <p className="mt-1 max-w-xl text-xs leading-5 text-emerald-100">
                Record every cash movement accurately. Your updates help keep the store&apos;s cash records ready for the owner to review.
              </p>
            </div>

            <Link
              href="/dashboard/cash-vault"
              className="inline-flex shrink-0 items-center justify-center gap-2 bg-white px-4 py-3 text-xs font-semibold text-emerald-950 transition-colors hover:bg-emerald-50"
            >
              Open Cash Vault
              <ArrowRight size={14} />
            </Link>
          </div>
        </section>

        <section className="mb-6 grid grid-cols-1 gap-px overflow-hidden border border-gray-200 bg-gray-200 sm:grid-cols-2 xl:grid-cols-3">
          <div className="bg-white p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-gray-400">
                Money received today
              </p>
              <div className="flex h-9 w-9 items-center justify-center bg-emerald-50 text-emerald-900">
                <ArrowDownRight size={17} />
              </div>
            </div>
            <p className="text-2xl font-semibold tracking-tight text-gray-900">
              {loading ? '—' : formatMoney(todayIncome, 'NGN')}
            </p>
            <p className="mt-2 text-xs text-gray-400">
              Recorded income in your assigned vaults
            </p>
          </div>

          <div className="bg-white p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-gray-400">
                Money spent today
              </p>
              <div className="flex h-9 w-9 items-center justify-center bg-gray-100 text-gray-600">
                <ArrowUpRight size={17} />
              </div>
            </div>
            <p className="text-2xl font-semibold tracking-tight text-gray-900">
              {loading ? '—' : formatMoney(todayExpenses, 'NGN')}
            </p>
            <p className="mt-2 text-xs text-gray-400">
              Recorded expenses in your assigned vaults
            </p>
          </div>

          <div className="bg-white p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-gray-400">
                Assigned cash vaults
              </p>
              <div className="flex h-9 w-9 items-center justify-center bg-emerald-50 text-emerald-900">
                <Wallet size={17} />
              </div>
            </div>
            <p className="text-2xl font-semibold tracking-tight text-gray-900">
              {loading ? '—' : data?.vaults.length ?? 0}
            </p>
            <p className="mt-2 text-xs text-gray-400">
              Places you are authorised to manage
            </p>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
          <section className="border border-gray-200 bg-white">
            <div className="border-b border-gray-200 px-5 py-5 sm:px-6">
              <p className="text-sm font-semibold text-gray-900">
                Assigned Cash Vaults
              </p>
              <p className="mt-1 text-xs text-gray-400">
                Balances for the cash locations you have access to
              </p>
            </div>

            {loading ? (
              <div className="px-5 py-8 text-sm text-gray-400">Loading vaults...</div>
            ) : !data?.vaults.length ? (
              <div className="px-5 py-10 text-center">
                <Wallet size={20} className="mx-auto text-gray-300" />
                <p className="mt-3 text-sm font-medium text-gray-700">
                  No Cash Vaults assigned
                </p>
                <p className="mt-1 text-xs text-gray-400">
                  Ask the business owner to assign a Cash Vault to your account.
                </p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-gray-100">
                  {data.vaults.map((vault) => (
                    <div
                      key={vault.id}
                      className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center bg-emerald-50 text-emerald-900">
                          <Wallet size={16} />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-gray-900">
                            {vault.name}
                          </p>
                          <p className="mt-1 text-[10px] text-gray-400">
                            {(vault.currency || 'NGN').toUpperCase()}
                          </p>
                        </div>
                      </div>

                      <p className="shrink-0 text-sm font-semibold text-gray-900">
                        {formatMoney(
                          toNumber(vault.balance),
                          vault.currency
                        )}
                      </p>
                    </div>
                  ))}
                </div>

                {currencyTotals.length > 1 && (
                  <div className="border-t border-gray-100 bg-gray-50 px-5 py-4 sm:px-6">
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-400">
                      Assigned vault balances by currency
                    </p>
                    <div className="flex flex-wrap gap-x-6 gap-y-2">
                      {currencyTotals.map(([currency, total]) => (
                        <p key={currency} className="text-xs font-semibold text-gray-800">
                          {formatMoney(total, currency)}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="border-t border-gray-200 p-4">
              <Link
                href="/dashboard/cash-vault"
                className="flex w-full items-center justify-center gap-2 border border-gray-200 px-4 py-2.5 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50"
              >
                View Cash Vault
                <ArrowRight size={13} />
              </Link>
            </div>
          </section>

          <section className="border border-gray-200 bg-white">
            <div className="border-b border-gray-200 px-5 py-5 sm:px-6">
              <p className="text-sm font-semibold text-gray-900">
                Today&apos;s cash activity
              </p>
              <p className="mt-1 text-xs text-gray-400">
                Movements recorded in your assigned vaults
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 border-b border-gray-100 px-5 py-4 sm:px-6">
              <div>
                <p className="text-[10px] uppercase tracking-[0.12em] text-gray-400">
                  Net movement
                </p>
                <p className={`mt-1 text-lg font-semibold ${
                  todayIncome - todayExpenses >= 0
                    ? 'text-emerald-900'
                    : 'text-red-600'
                }`}>
                  {loading
                    ? '—'
                    : formatMoney(todayIncome - todayExpenses, 'NGN')}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-[0.12em] text-gray-400">
                  Movements
                </p>
                <p className="mt-1 text-lg font-semibold text-gray-900">
                  {loading ? '—' : todayMovements.length}
                </p>
              </div>
            </div>

            <div className="px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2 text-xs font-medium text-gray-700">
                <Clock3 size={14} className="text-gray-400" />
                Quick actions
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Link
                  href="/dashboard/cash-vault"
                  className="flex items-center justify-center gap-2 bg-emerald-900 px-3 py-3 text-xs font-medium text-white transition-colors hover:bg-emerald-800"
                >
                  <ArrowDownRight size={14} />
                  Record cash in
                </Link>
                <Link
                  href="/dashboard/cash-vault"
                  className="flex items-center justify-center gap-2 border border-gray-200 px-3 py-3 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50"
                >
                  <ArrowUpRight size={14} />
                  Record cash out
                </Link>
              </div>
              <p className="mt-3 text-[10px] leading-5 text-gray-400">
                You can record movements only in Cash Vaults assigned to your account.
              </p>
            </div>
          </section>
        </div>

        <section className="mt-6 border border-gray-200 bg-white">
          <div className="border-b border-gray-200 px-5 py-5 sm:px-6">
            <p className="text-sm font-semibold text-gray-900">
              Recent cash movements
            </p>
            <p className="mt-1 text-xs text-gray-400">
              Latest activity across your assigned Cash Vaults
            </p>
          </div>

          {loading ? (
            <div className="px-5 py-8 text-sm text-gray-400">Loading activity...</div>
          ) : !data?.movements.length ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm font-medium text-gray-700">
                No cash movements yet
              </p>
              <p className="mt-1 text-xs text-gray-400">
                Recorded cash-in and cash-out activity will appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {data.movements.slice(0, 10).map((movement) => {
                const isIncome = movement.type === 'income';

                return (
                  <div
                    key={movement.id}
                    className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className={`flex h-9 w-9 shrink-0 items-center justify-center ${
                        isIncome
                          ? 'bg-emerald-50 text-emerald-900'
                          : 'bg-gray-100 text-gray-600'
                      }`}>
                        {isIncome
                          ? <ArrowDownRight size={16} />
                          : <ArrowUpRight size={16} />}
                      </div>

                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-gray-900">
                          {movement.description?.trim() || movement.category || 'Cash movement'}
                        </p>
                        <p className="mt-1 text-[10px] text-gray-400">
                          {movement.category} · {formatMovementDate(movement.date, movement.created_at)}
                        </p>
                      </div>
                    </div>

                    <p className={`shrink-0 text-sm font-semibold ${
                      isIncome ? 'text-emerald-900' : 'text-gray-900'
                    }`}>
                      {isIncome ? '+' : '-'}
                      {formatMoney(
                        toNumber(movement.amount),
                        movement.currency
                      )}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <p className="mt-5 text-center text-[10px] leading-5 text-gray-400">
          Your access is limited to the Cash Vaults assigned to you. Business settings, subscriptions and team permissions remain with the owner.
        </p>
      </div>
    </main>
  );
}
