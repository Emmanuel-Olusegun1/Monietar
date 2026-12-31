
'use client';

import {
  Bell,
  CheckCheck,
  ChevronDown,
  FileText,
  HelpCircle,
  LogOut,
  Menu,
  Plus,
  Settings,
  User,
  X,
} from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSidebar } from '@/context/SidebarContext';
import { createClient } from '@/lib/supabase/client';
import { listUserOfflineEntries } from '@/lib/offline/store';
import { ConfirmModal } from '@/app/components/dashboard/ConfirmModal';

type Plan = 'RETAIL_STARTER' | 'GROWING_MERCHANT' | 'BORDERLESS_PRO';

type Profile = {
  first_name: string | null;
  last_name: string | null;
  display_name: string | null;
  email: string | null;
  avatar_url: string | null;
};

type Notification = {
  id: string;
  title: string;
  message: string | null;
  category: string | null;
  type: string | null;
  action_url: string | null;
  read_at: string | null;
  created_at: string;
};

type WeeklyReportData = {
  reportingPeriod: string;
  currency: string;
  moneyIn: string;
  moneyOut: string;
  netResult: string;
  incomeTransactions: string;
  expenseTransactions: string;
  totalTransactions: string;
  periodStart: string;
  periodEnd: string;
};

const PLAN_CONFIG: Record<Plan, { name: string }> = {
  RETAIL_STARTER: { name: 'Retail Starter' },
  GROWING_MERCHANT: { name: 'Growing Merchant' },
  BORDERLESS_PRO: { name: 'Borderless Pro' },
};

const titles: Record<string, string> = {
  '/dashboard/overview': 'Overview',
  '/dashboard/transactions': 'Transactions',
  '/dashboard/cash-vault': 'Cash Vault',
  '/dashboard/reports': 'Reports',
  '/dashboard/dual-currency': 'Dual Currency',
  '/dashboard/products': 'Products',
  '/dashboard/sales': 'Sales',
  '/dashboard/inventory': 'Inventory',
  '/dashboard/analytics': 'Analytics',
  '/dashboard/ai-cfo': 'AI CFO',
  '/dashboard/settings': 'Settings',
  '/dashboard/help': 'Help',
  '/dashboard/notifications': 'Notifications',
};

function normalizePlan(value: unknown): Plan {
  const v =
    typeof value === 'string'
      ? value.toLowerCase().trim().replace(/-/g, '_').replace(/\s+/g, '_')
      : '';

  if (v === 'growing_merchant' || v === 'pro') return 'GROWING_MERCHANT';
  if (v === 'borderless_pro' || v === 'premium') return 'BORDERLESS_PRO';

  return 'RETAIL_STARTER';
}

function getDisplayName(profile: Profile | null, email: string | null) {
  if (profile?.display_name?.trim()) return profile.display_name.trim();

  const full = [
    profile?.first_name?.trim(),
    profile?.last_name?.trim(),
  ]
    .filter(Boolean)
    .join(' ');

  return full || email?.split('@')[0] || 'User';
}

function getInitials(name: string) {
  const p = name.trim().split(/\s+/).filter(Boolean);

  return p.length > 1
    ? `${p[0][0]}${p[p.length - 1][0]}`.toUpperCase()
    : p[0]?.slice(0, 2).toUpperCase() || 'U';
}

function timeAgo(value: string) {
  const date = new Date(value);
  const seconds = Math.max(
    0,
    Math.floor((Date.now() - date.getTime()) / 1000),
  );

  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;

  return date.toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
  });
}

/**
 * Extracts the structured information from Monietar's
 * weekly financial summary notification message.
 */
function parseWeeklyFinancialReport(
  message: string | null,
): WeeklyReportData | null {
  if (!message) return null;

  const getValue = (label: string) => {
    const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = message.match(
      new RegExp(`^\\s*${escapedLabel}\\s*:\\s*(.*?)\\s*$`, 'im'),
    );

    return match?.[1]?.trim() ?? '';
  };

  const reportingPeriod =
    message.match(
      /^\s*(\d{1,2}\s+[A-Za-z]{3}\s+\d{4}\s*-\s*\d{1,2}\s+[A-Za-z]{3}\s+\d{4})\s*$/m,
    )?.[1] ?? '';

  const report: WeeklyReportData = {
    reportingPeriod,
    currency: getValue('Currency'),
    moneyIn: getValue('Money In'),
    moneyOut: getValue('Money Out'),
    netResult: getValue('Net Result'),
    incomeTransactions: getValue('Income Transactions'),
    expenseTransactions: getValue('Expense Transactions'),
    totalTransactions: getValue('Total Transactions'),
    periodStart: getValue('Period Start'),
    periodEnd: getValue('Period End'),
  };

  if (
    !report.moneyIn ||
    !report.moneyOut ||
    !report.netResult ||
    !report.totalTransactions
  ) {
    return null;
  }

  return report;
}

function getNetResultColor(value: string) {
  const numericValue = Number(value.replace(/[^\d.-]/g, ''));

  if (!Number.isFinite(numericValue) || numericValue === 0) {
    return 'text-gray-900';
  }

  return numericValue > 0 ? 'text-emerald-800' : 'text-red-600';
}

function WeeklyFinancialReportCard({
  report,
}: {
  report: WeeklyReportData;
}) {
  return (
    <span className="mt-3 block overflow-hidden rounded-xl border border-emerald-100 bg-white">
      <span className="flex items-center justify-between gap-3 border-b border-gray-100 bg-emerald-50/70 px-3 py-3">
        <span className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-900 text-white">
            <FileText size={15} strokeWidth={1.8} />
          </span>

          <span className="min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-[0.09em] text-emerald-900">
              Weekly financial report
            </span>

            <span className="mt-0.5 block truncate text-[10px] text-gray-500">
              {report.reportingPeriod || 'Reporting period'}
            </span>
          </span>
        </span>

        {report.currency && (
          <span className="shrink-0 rounded-md border border-emerald-100 bg-white px-2 py-1 text-[9px] font-semibold uppercase tracking-wider text-emerald-900">
            {report.currency}
          </span>
        )}
      </span>

      <span className="block p-3">
        <span className="mb-2 block text-[9px] font-semibold uppercase tracking-[0.12em] text-gray-400">
          Financial performance
        </span>

        <span className="grid grid-cols-3 gap-2">
          <span className="min-w-0 rounded-lg bg-gray-50 p-2">
            <span className="block text-[9px] font-medium text-gray-500">
              Money In
            </span>

            <span className="mt-1 block break-words text-[11px] font-bold leading-4 text-emerald-800">
              {report.moneyIn}
            </span>
          </span>

          <span className="min-w-0 rounded-lg bg-gray-50 p-2">
            <span className="block text-[9px] font-medium text-gray-500">
              Money Out
            </span>

            <span className="mt-1 block break-words text-[11px] font-bold leading-4 text-gray-900">
              {report.moneyOut}
            </span>
          </span>

          <span className="min-w-0 rounded-lg bg-gray-50 p-2">
            <span className="block text-[9px] font-medium text-gray-500">
              Net Result
            </span>

            <span
              className={`mt-1 block break-words text-[11px] font-bold leading-4 ${getNetResultColor(report.netResult)}`}
            >
              {report.netResult}
            </span>
          </span>
        </span>
      </span>

      <span className="mx-3 block border-t border-gray-100 py-3">
        <span className="mb-2 block text-[9px] font-semibold uppercase tracking-[0.12em] text-gray-400">
          Transaction activity
        </span>

        <span className="grid grid-cols-3 gap-2">
          <span>
            <span className="block text-[9px] text-gray-500">Income</span>
            <span className="mt-0.5 block text-xs font-semibold text-gray-900">
              {report.incomeTransactions || '0'}
            </span>
          </span>

          <span>
            <span className="block text-[9px] text-gray-500">Expenses</span>
            <span className="mt-0.5 block text-xs font-semibold text-gray-900">
              {report.expenseTransactions || '0'}
            </span>
          </span>

          <span>
            <span className="block text-[9px] text-gray-500">Total</span>
            <span className="mt-0.5 block text-xs font-semibold text-gray-900">
              {report.totalTransactions}
            </span>
          </span>
        </span>
      </span>

      {(report.periodStart || report.periodEnd) && (
        <span className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 bg-gray-50/70 px-3 py-2">
          <span className="text-[9px] text-gray-500">
            Period start:{' '}
            <span className="font-medium text-gray-700">
              {report.periodStart || '—'}
            </span>
          </span>

          <span className="text-[9px] text-gray-500">
            Period end:{' '}
            <span className="font-medium text-gray-700">
              {report.periodEnd || '—'}
            </span>
          </span>
        </span>
      )}
    </span>
  );
}

export default function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { setMobileOpen } = useSidebar();

  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [unsyncedCount, setUnsyncedCount] = useState(0);
  const [signOutBlockMessage, setSignOutBlockMessage] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [currentPlan, setCurrentPlan] = useState<Plan>('RETAIL_STARTER');
  const [loadingHeaderData, setLoadingHeaderData] = useState(true);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationError, setNotificationError] = useState<string | null>(
    null,
  );
  const [busyNotification, setBusyNotification] = useState<string | null>(null);

  const profileRef = useRef<HTMLDivElement>(null);
  const notificationRef = useRef<HTMLDivElement>(null);

  const plan = PLAN_CONFIG[currentPlan];
  const title = titles[pathname] ?? 'Dashboard';
  const displayName = getDisplayName(profile, email);
  const initials = getInitials(displayName);
  const unreadCount = notifications.filter((n) => !n.read_at).length;

  const loadNotifications = useCallback(async (userId: string) => {
    setNotificationsLoading(true);
    setNotificationError(null);

    try {
      const supabase = createClient();

      const { data, error } = await supabase
        .from('notifications')
        .select(
          'id,title,message,category,type,action_url,read_at,created_at',
        )
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(30);

      if (error) throw error;

      setNotifications((data ?? []) as Notification[]);
    } catch (error) {
      console.error('Failed to load notifications:', error);

      const details =
        error instanceof Error
          ? error.message
          : typeof error === 'object' &&
              error !== null &&
              'message' in error
            ? String((error as { message: unknown }).message)
            : 'Unknown Supabase error';

      setNotificationError(details || 'Unknown Supabase error');
    } finally {
      setNotificationsLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    let notificationChannel: ReturnType<
      ReturnType<typeof createClient>['channel']
    > | null = null;

    const supabase = createClient();

    const loadHeaderData = async () => {
      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError || !user || !mounted) return;

        setEmail(user.email ?? null);

        const [
          { data: profileData, error: profileError },
          { data: subscription, error: subscriptionError },
        ] = await Promise.all([
          supabase
            .from('profiles')
            .select(
              'first_name,last_name,display_name,email,avatar_url',
            )
            .eq('id', user.id)
            .maybeSingle(),

          supabase
            .from('subscriptions')
            .select('plan,starts_at,created_at')
            .eq('user_id', user.id)
            .eq('status', 'active')
            .order('starts_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);

        if (!mounted) return;

        if (!profileError && profileData) {
          setProfile(profileData as Profile);
        }

        if (subscriptionError) {
          console.error(
            'Failed to load active subscription:',
            subscriptionError,
          );
          setCurrentPlan('RETAIL_STARTER');
        } else {
          setCurrentPlan(normalizePlan(subscription?.plan));
        }

        await loadNotifications(user.id);

        if (!mounted) return;

        notificationChannel = supabase
          .channel(`monietar-notifications-${user.id}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'notifications',
              filter: `user_id=eq.${user.id}`,
            },
            () => {
              void loadNotifications(user.id);
            },
          )
          .subscribe();
      } catch (error) {
        console.error('Failed to load header data:', error);
      } finally {
        if (mounted) setLoadingHeaderData(false);
      }
    };

    void loadHeaderData();

    return () => {
      mounted = false;

      if (notificationChannel) {
        void supabase.removeChannel(notificationChannel);
      }
    };
  }, [loadNotifications]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;

      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }

      if (
        notificationRef.current &&
        !notificationRef.current.contains(target)
      ) {
        setNotificationsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  useEffect(() => {
    setProfileOpen(false);
    setNotificationsOpen(false);
  }, [pathname]);

  const markAsRead = async (notification: Notification) => {
    if (notification.read_at || busyNotification) return;

    setBusyNotification(notification.id);

    const readAt = new Date().toISOString();

    setNotifications((items) =>
      items.map((item) =>
        item.id === notification.id
          ? { ...item, read_at: readAt }
          : item,
      ),
    );

    try {
      const supabase = createClient();

      const { error } = await supabase
        .from('notifications')
        .update({ read_at: readAt })
        .eq('id', notification.id);

      if (error) throw error;
    } catch (error) {
      console.error('Failed to mark notification as read:', error);

      setNotifications((items) =>
        items.map((item) =>
          item.id === notification.id
            ? { ...item, read_at: null }
            : item,
        ),
      );
    } finally {
      setBusyNotification(null);
    }
  };

  const loadNotificationsForCurrentUser = async () => {
    const supabase = createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) await loadNotifications(user.id);
  };

  const markAllAsRead = async () => {
    if (!unreadCount || busyNotification) return;

    setBusyNotification('all');

    const ids = notifications
      .filter((n) => !n.read_at)
      .map((n) => n.id);

    const readAt = new Date().toISOString();

    setNotifications((items) =>
      items.map((item) =>
        ids.includes(item.id) ? { ...item, read_at: readAt } : item,
      ),
    );

    try {
      const supabase = createClient();

      const { error } = await supabase
        .from('notifications')
        .update({ read_at: readAt })
        .in('id', ids);

      if (error) throw error;
    } catch (error) {
      console.error('Failed to mark all notifications as read:', error);
      await loadNotificationsForCurrentUser();
    } finally {
      setBusyNotification(null);
    }
  };

  const handleSignOut = async () => {
    if (signingOut) return;

    setSigningOut(true);
    setSignOutBlockMessage(null);

    try {
      const supabase = createClient();

      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      if (session?.user) {
        const entries = await listUserOfflineEntries(session.user.id);

        const pending = entries.filter(
          (entry) => entry.status !== 'synced'
        ).length;

        setUnsyncedCount(pending);

        if (pending > 0) {
          setSignOutBlockMessage(
            `${pending} ${pending === 1 ? 'entry is' : 'entries are'} still waiting to sync. Connect to the internet and sync them before signing out.`
          );
          return;
        }
      }

      const { error: signOutError } = await supabase.auth.signOut();

      if (signOutError) throw signOutError;

      router.replace('/auth/signin');
    } catch (error) {
      console.error('Could not safely sign out:', error);

      setSignOutBlockMessage(
        'We could not verify your offline entries. Please try again when your saved entries can be checked.'
      );
    } finally {
      setSigningOut(false);
    }
  };

  const openSignOutConfirmation = async () => {
    setSignOutBlockMessage(null);
    setUnsyncedCount(0);

    try {
      const supabase = createClient();

      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      if (session?.user) {
        const entries = await listUserOfflineEntries(session.user.id);

        const pending = entries.filter(
          (entry) => entry.status !== 'synced'
        ).length;

        setUnsyncedCount(pending);

        if (pending > 0) {
          setSignOutBlockMessage(
            `${pending} ${pending === 1 ? 'entry is' : 'entries are'} still waiting to sync. Connect to the internet and sync them before signing out.`
          );
        }
      }
    } catch (error) {
      console.error('Could not check entries waiting to sync:', error);

      setSignOutBlockMessage(
        'We could not verify your offline entries. Signing out is disabled until the queue can be checked.'
      );
    }

    setShowSignOutConfirm(true);
  };

  const handleAddRecord = () => {
    if (pathname === '/dashboard/transactions') {
      window.dispatchEvent(new Event('monietar:open-add-transaction'));
      return;
    }

    router.push('/dashboard/transactions?addTransaction=1');
  };

  const openNotification = async (notification: Notification) => {
    await markAsRead(notification);

    setNotificationsOpen(false);

    if (notification.action_url?.startsWith('/')) {
      router.push(notification.action_url);
    }
  };

  return (
    <header className="fixed inset-x-0 top-0 z-40 w-full border-b border-gray-200 bg-[#f1f1f1]/95 backdrop-blur">
      <div className="flex h-[72px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
            className="flex h-10 w-10 shrink-0 items-center justify-center border border-gray-200 bg-white text-gray-700 transition-colors hover:bg-gray-50 lg:hidden"
          >
            <Menu size={19} strokeWidth={1.8} />
          </button>

          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold tracking-tight text-gray-900 sm:text-xl">
              {title}
            </h1>
            <p className="hidden text-xs text-gray-400 sm:block">
              A clearer view of your business finances.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={handleAddRecord}
            className="inline-flex h-10 items-center justify-center gap-2 bg-emerald-900 px-3 text-xs font-medium text-white transition-colors hover:bg-emerald-800 sm:px-4"
            title="Add a money record"
          >
            <Plus size={15} strokeWidth={1.9} />
            <span className="hidden sm:inline">Add record</span>
          </button>

          <div ref={notificationRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setNotificationsOpen((v) => !v);
                setProfileOpen(false);
              }}
              aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
              aria-expanded={notificationsOpen}
              aria-haspopup="dialog"
              className="relative flex h-10 w-10 items-center justify-center border border-gray-200 bg-white text-gray-700 transition-colors hover:bg-gray-50"
            >
              <Bell size={18} strokeWidth={1.8} />

              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-[#f1f1f1] bg-emerald-900 px-1 text-[9px] font-semibold text-white">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div
                role="dialog"
                aria-label="Notification centre"
                className="fixed left-3 right-3 top-[80px] z-[60] flex max-h-[calc(100dvh-92px)] flex-col overflow-hidden border border-gray-200 bg-white shadow-[0_20px_60px_rgba(15,23,42,0.18)] sm:absolute sm:left-auto sm:right-0 sm:top-[calc(100%+12px)] sm:max-h-[min(620px,calc(100dvh-100px))] sm:w-[min(420px,calc(100vw-32px))]"
              >
                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-100 bg-white px-4 py-4 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-900">
                      <Bell size={18} />
                    </div>

                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-gray-950">
                        Notifications
                      </h2>

                      <p className="mt-0.5 text-[11px] text-gray-500">
                        {unreadCount
                          ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'}`
                          : 'You are all caught up'}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllAsRead}
                        disabled={busyNotification !== null}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold text-emerald-900 transition-colors hover:bg-emerald-50 disabled:opacity-50 sm:px-2.5"
                      >
                        <CheckCheck size={14} />
                        <span className="hidden sm:inline">Mark all read</span>
                        <span className="sm:hidden">Read all</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setNotificationsOpen(false)}
                      aria-label="Close notifications"
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900"
                    >
                      <X size={17} />
                    </button>
                  </div>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                  {notificationsLoading ? (
                    <div className="px-5 py-14 text-center">
                      <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-gray-200 border-t-emerald-800" />
                      <p className="mt-3 text-xs text-gray-500">
                        Loading your updates...
                      </p>
                    </div>
                  ) : notificationError ? (
                    <div className="px-4 py-9 sm:px-6">
                      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-amber-50 text-amber-700">
                        <Bell size={19} />
                      </div>

                      <p className="mt-3 text-center text-sm font-semibold text-gray-900">
                        We couldn’t load your notifications
                      </p>

                      <p className="mt-1 text-center text-xs leading-5 text-gray-500">
                        Check the notifications table, its columns, and your
                        Supabase access policies.
                      </p>

                      <div className="mt-4 break-words rounded-lg border border-amber-100 bg-amber-50 p-3 text-[11px] leading-5 text-amber-900">
                        <span className="font-semibold">Supabase error:</span>{' '}
                        {notificationError}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          void loadNotificationsForCurrentUser()
                        }
                        className="mt-4 flex min-h-10 w-full items-center justify-center rounded-lg bg-emerald-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-800"
                      >
                        Try again
                      </button>
                    </div>
                  ) : notifications.length === 0 ? (
                    <div className="px-5 py-14 text-center">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-100 text-gray-400">
                        <Bell size={20} />
                      </div>

                      <p className="mt-3 text-sm font-semibold text-gray-900">
                        Nothing to see yet
                      </p>

                      <p className="mx-auto mt-1 max-w-[250px] text-xs leading-5 text-gray-500">
                        Business updates and important alerts will appear here
                        when available.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-gray-100">
                      {notifications.map((item) => {
                        const isWeeklyReport =
                          item.category === 'weekly_financial_summary' ||
                          item.title
                            .toLowerCase()
                            .includes('weekly financial summary');

                        const weeklyReport = isWeeklyReport
                          ? parseWeeklyFinancialReport(item.message)
                          : null;

                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => void openNotification(item)}
                            className={`group flex w-full gap-3 px-4 py-4 text-left transition-colors hover:bg-gray-50 sm:px-5 ${
                              !item.read_at
                                ? 'bg-emerald-50/50'
                                : 'bg-white'
                            }`}
                          >
                            <span
                              className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                                !item.read_at
                                  ? 'bg-emerald-800 ring-4 ring-emerald-100'
                                  : 'bg-gray-200'
                              }`}
                            />

                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                                <span className="min-w-0 flex-1 break-words text-xs font-semibold leading-5 text-gray-900">
                                  {item.title}
                                </span>

                                <span className="shrink-0 pt-0.5 text-[10px] text-gray-400">
                                  {timeAgo(item.created_at)}
                                </span>
                              </span>

                              {weeklyReport ? (
                                <WeeklyFinancialReportCard
                                  report={weeklyReport}
                                />
                              ) : (
                                item.message && (
                                  <span className="mt-1 block whitespace-pre-line break-words text-[11px] leading-[1.65] text-gray-600">
                                    {item.message}
                                  </span>
                                )
                              )}

                              {item.category && (
                                <span className="mt-2 inline-flex rounded-full bg-gray-100 px-2 py-1 text-[9px] font-medium uppercase tracking-[0.08em] text-gray-500">
                                  {isWeeklyReport
                                    ? 'Weekly financial report'
                                    : item.category.replace(/_/g, ' ')}
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center justify-between gap-3 border-t border-gray-100 bg-gray-50/80 px-4 py-3 sm:px-5">
                  <span className="text-[10px] text-gray-500">
                    Latest {notifications.length} updates
                  </span>

                  <button
                    type="button"
                    onClick={() => void loadNotificationsForCurrentUser()}
                    disabled={notificationsLoading}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold text-emerald-900 transition-colors hover:bg-emerald-50 disabled:opacity-50"
                  >
                    <span>Refresh</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div ref={profileRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setProfileOpen((v) => !v);
                setNotificationsOpen(false);
              }}
              aria-expanded={profileOpen}
              aria-haspopup="menu"
              aria-label="Open account menu"
              className="flex h-10 items-center gap-2 border border-gray-200 bg-white px-2 transition-colors hover:bg-gray-50 sm:px-3"
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-emerald-900 text-[10px] font-semibold text-white">
                {profile?.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={displayName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initials
                )}
              </div>

              <div className="hidden min-w-0 text-left lg:block">
                <p className="max-w-[120px] truncate text-xs font-medium text-gray-900">
                  {loadingHeaderData ? 'Loading...' : displayName}
                </p>

                <p className="text-[10px] text-gray-400">{plan.name}</p>
              </div>

              <ChevronDown
                size={15}
                strokeWidth={1.7}
                className={`hidden text-gray-400 transition-transform lg:block ${
                  profileOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {profileOpen && (
              <div
                role="menu"
                className="absolute right-0 top-[calc(100%+8px)] z-50 w-[250px] border border-gray-200 bg-white shadow-[0_12px_35px_rgba(0,0,0,0.08)]"
              >
                <div className="border-b border-gray-200 px-4 py-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-emerald-900 text-xs font-semibold text-white">
                      {profile?.avatar_url ? (
                        <img
                          src={profile.avatar_url}
                          alt={displayName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        initials
                      )}
                    </div>

                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-gray-900">
                        {displayName}
                      </p>
                      <p className="truncate text-[11px] text-gray-400">
                        {email ?? 'No email available'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="p-2">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => router.push('/dashboard/settings')}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-[13px] text-gray-600 transition-colors hover:bg-[#f1f1f1] hover:text-gray-900"
                  >
                    <User size={16} strokeWidth={1.7} />
                    <span>Profile</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => router.push('/dashboard/settings')}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-[13px] text-gray-600 transition-colors hover:bg-[#f1f1f1] hover:text-gray-900"
                  >
                    <Settings size={16} strokeWidth={1.7} />
                    <span>Settings</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => router.push('/dashboard/help')}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-[13px] text-gray-600 transition-colors hover:bg-[#f1f1f1] hover:text-gray-900"
                  >
                    <HelpCircle size={16} strokeWidth={1.7} />
                    <span>Help &amp; Support</span>
                  </button>
                </div>

                <div className="border-t border-gray-200 px-4 py-3">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-gray-400">
                    Current plan
                  </p>
                  <p className="mt-1 text-xs font-medium text-gray-900">
                    {plan.name}
                  </p>
                </div>

                <div className="border-t border-gray-200 p-2">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      void openSignOutConfirmation();
                    }}
                    disabled={signingOut}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-[13px] text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <LogOut size={16} strokeWidth={1.7} />
                    <span>
                      {signingOut ? 'Signing out...' : 'Sign out'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmModal
        open={showSignOutConfirm}
        title={
          signOutBlockMessage
            ? 'Sign out is unavailable'
            : 'Sign out of Monietar?'
        }
        description={
          signOutBlockMessage ??
          'You will need to sign in again to access your dashboard.'
        }
        confirmLabel={signOutBlockMessage ? 'Close' : 'Sign out'}
        loading={signingOut}
        onCancel={() => {
          if (!signingOut) setShowSignOutConfirm(false);
        }}
        onConfirm={() => {
          if (signOutBlockMessage) {
            setShowSignOutConfirm(false);
            return;
          }

          void handleSignOut();
        }}
      />
    </header>
  );
}
