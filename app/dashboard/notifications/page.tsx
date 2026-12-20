
'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  Check,
  CheckCheck,
  ChevronRight,
  CircleAlert,
  Clock,
  FileText,
  RefreshCw,
  TrendingUp,
  Wallet,
  Inbox,
} from 'lucide-react';

import { createClient } from '@/lib/supabase/client';

type Notification = {
  id: string;
  user_id: string;
  title: string;
  message: string;
  category: string | null;
  type: string | null;
  read_at: string | null;
  created_at: string;
};

type FilterType = 'all' | 'unread' | 'read';

const formatDate = (value: string) => {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return new Intl.DateTimeFormat('en-NG', {
    timeZone: 'Africa/Lagos',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
};

const getRelativeTime = (value: string) => {
  const date = new Date(value);
  const now = Date.now();
  const difference = now - date.getTime();

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const minutes = Math.floor(difference / 60000);
  const hours = Math.floor(difference / 3600000);
  const days = Math.floor(difference / 86400000);

  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;

  return formatDate(value);
};

const getNotificationIcon = (notification: Notification) => {
  const category = (notification.category || '').toLowerCase();
  const type = (notification.type || '').toLowerCase();

  if (category.includes('weekly_financial_summary')) {
    return TrendingUp;
  }

  if (
    category.includes('transaction') ||
    type.includes('transaction')
  ) {
    return Wallet;
  }

  if (
    category.includes('report') ||
    type.includes('report')
  ) {
    return FileText;
  }

  if (
    category.includes('payment') ||
    type.includes('payment')
  ) {
    return Wallet;
  }

  if (
    category.includes('security') ||
    type.includes('security')
  ) {
    return CircleAlert;
  }

  return Bell;
};

const getNotificationColor = (notification: Notification) => {
  const category = (notification.category || '').toLowerCase();

  if (category.includes('weekly_financial_summary')) {
    return 'bg-emerald-50 text-emerald-800';
  }

  if (category.includes('transaction')) {
    return 'bg-blue-50 text-blue-700';
  }

  if (category.includes('payment')) {
    return 'bg-amber-50 text-amber-700';
  }

  if (category.includes('security')) {
    return 'bg-red-50 text-red-700';
  }

  return 'bg-gray-100 text-gray-600';
};

const getNotificationLabel = (notification: Notification) => {
  const category = (notification.category || '').toLowerCase();

  if (category.includes('weekly_financial_summary')) {
    return 'Weekly financial report';
  }

  if (category.includes('transaction')) {
    return 'Transaction';
  }

  if (category.includes('payment')) {
    return 'Payment';
  }

  if (category.includes('security')) {
    return 'Security';
  }

  return 'Notification';
};

const getActionUrl = (notification: Notification) => {
  const url = notification.category === 'weekly_financial_summary'
    ? '/dashboard/reports'
    : null;

  // Only allow internal dashboard routes.
  const suppliedUrl = (notification as Notification & {
    action_url?: string | null;
  }).action_url;

  if (
    suppliedUrl &&
    suppliedUrl.startsWith('/') &&
    !suppliedUrl.startsWith('//')
  ) {
    return suppliedUrl;
  }

  return url;
};

export default function NotificationsPage() {
  const router = useRouter();

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [filter, setFilter] = useState<FilterType>('all');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  const [userId, setUserId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const supabase = useMemo(() => createClient(), []);

  const loadNotifications = useCallback(async (
    showLoader = false
  ) => {
    if (showLoader) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }

    setError('');

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        setNotifications([]);
        setUserId(null);
        setError('Your session could not be verified. Please sign in again.');
        return;
      }

      setUserId(user.id);

      const { data, error: queryError } = await supabase
        .from('notifications')
        .select(
          'id, user_id, title, message, category, type, read_at, created_at'
        )
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (queryError) {
        throw queryError;
      }

      setNotifications((data || []) as Notification[]);
    } catch (err) {
      console.error('Failed to load notifications:', err);

      setError(
        'We could not load your notifications. Please try again.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadNotifications(true);
  }, [loadNotifications]);

  // Listen for new and updated notifications.
  useEffect(() => {
    if (!userId) return;

    const channel = supabase
      .channel(`notifications-page-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        () => {
          void loadNotifications(false);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, supabase, loadNotifications]);

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.read_at).length,
    [notifications]
  );

  const readCount = notifications.length - unreadCount;

  const filteredNotifications = useMemo(() => {
    if (filter === 'unread') {
      return notifications.filter((item) => !item.read_at);
    }

    if (filter === 'read') {
      return notifications.filter((item) => !!item.read_at);
    }

    return notifications;
  }, [notifications, filter]);

  const markAsRead = async (id: string) => {
    if (!userId) return;

    const notification = notifications.find((item) => item.id === id);

    if (!notification || notification.read_at) {
      return;
    }

    const readAt = new Date().toISOString();

    // Optimistic update.
    setNotifications((current) =>
      current.map((item) =>
        item.id === id
          ? { ...item, read_at: readAt }
          : item
      )
    );

    const { error: updateError } = await supabase
      .from('notifications')
      .update({ read_at: readAt })
      .eq('id', id)
      .eq('user_id', userId)
      .is('read_at', null);

    if (updateError) {
      console.error('Failed to mark notification as read:', updateError);

      setNotifications((current) =>
        current.map((item) =>
          item.id === id
            ? { ...item, read_at: null }
            : item
        )
      );

      setError('Could not update the notification. Please try again.');
    }
  };

  const handleOpenNotification = async (notification: Notification) => {
    if (!notification.read_at) {
      await markAsRead(notification.id);
    }

    const actionUrl = getActionUrl(notification);

    if (actionUrl) {
      router.push(actionUrl);
    }
  };

  const markAllAsRead = async () => {
    if (!userId || unreadCount === 0 || markingAll) return;

    setMarkingAll(true);
    setError('');

    const readAt = new Date().toISOString();

    const previousNotifications = notifications;

    setNotifications((current) =>
      current.map((item) => ({
        ...item,
        read_at: item.read_at || readAt,
      }))
    );

    try {
      const { error: updateError } = await supabase
        .from('notifications')
        .update({ read_at: readAt })
        .eq('user_id', userId)
        .is('read_at', null);

      if (updateError) {
        throw updateError;
      }
    } catch (err) {
      console.error('Failed to mark all notifications as read:', err);

      setNotifications(previousNotifications);
      setError('Could not mark all notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleRefresh = () => {
    void loadNotifications(false);
  };

  return (
    <main className="min-h-screen bg-[#f8faf9] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">

        {/* Page Header */}
        <div className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <div className="mb-2 flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-900">
                <Bell size={18} />
              </div>

              <span className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">
                Your updates
              </span>
            </div>

            <h1 className="text-2xl font-semibold tracking-tight text-gray-950 sm:text-3xl">
              Notifications
            </h1>

            <p className="mt-1 text-sm text-gray-500">
              Stay informed about your business activity and financial performance.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing || loading}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-4 text-sm font-medium text-gray-600 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw
                size={15}
                className={refreshing ? 'animate-spin' : ''}
              />
              Refresh
            </button>

            <button
              type="button"
              onClick={markAllAsRead}
              disabled={unreadCount === 0 || markingAll || loading}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-emerald-900 px-4 text-sm font-medium text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <CheckCheck size={16} />
              {markingAll ? 'Updating...' : 'Mark all as read'}
            </button>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="mb-7 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-gray-500">
                Total notifications
              </p>

              <Bell size={17} className="text-gray-400" />
            </div>

            <p className="mt-3 text-2xl font-semibold tabular-nums text-gray-950">
              {loading ? '—' : notifications.length}
            </p>

            <p className="mt-1 text-xs text-gray-400">
              All your updates
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-gray-500">
                Unread
              </p>

              <span className="h-2 w-2 rounded-full bg-emerald-600" />
            </div>

            <p className="mt-3 text-2xl font-semibold tabular-nums text-emerald-800">
              {loading ? '—' : unreadCount}
            </p>

            <p className="mt-1 text-xs text-gray-400">
              Awaiting your attention
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-gray-500">
                Read
              </p>

              <Check size={17} className="text-gray-400" />
            </div>

            <p className="mt-3 text-2xl font-semibold tabular-nums text-gray-950">
              {loading ? '—' : readCount}
            </p>

            <p className="mt-1 text-xs text-gray-400">
              Previously viewed
            </p>
          </div>
        </div>

        {/* Error Message */}
        {error && (
          <div className="mb-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4">
            <CircleAlert
              size={18}
              className="mt-0.5 shrink-0 text-red-600"
            />

            <div className="flex-1">
              <p className="text-sm font-medium text-red-800">
                Something went wrong
              </p>

              <p className="mt-1 text-xs text-red-700">
                {error}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadNotifications(true)}
              className="text-xs font-semibold text-red-800 underline"
            >
              Retry
            </button>
          </div>
        )}

        {/* Notification List Container */}
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">

          {/* List Header */}
          <div className="flex flex-col justify-between gap-4 border-b border-gray-100 px-4 py-4 sm:flex-row sm:items-center sm:px-6">
            <div>
              <h2 className="text-sm font-semibold text-gray-900">
                Your activity
              </h2>

              <p className="mt-1 text-xs text-gray-400">
                {loading
                  ? 'Loading notifications...'
                  : `${filteredNotifications.length} notification${filteredNotifications.length === 1 ? '' : 's'}`}
              </p>
            </div>

            {/* Filters */}
            <div className="flex items-center gap-1 rounded-lg bg-gray-100 p-1">
              {([
                { value: 'all', label: 'All' },
                { value: 'unread', label: 'Unread' },
                { value: 'read', label: 'Read' },
              ] as const).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setFilter(item.value)}
                  className={`
                    rounded-md px-3 py-1.5 text-xs font-medium transition
                    ${
                      filter === item.value
                        ? 'bg-white text-emerald-900 shadow-sm'
                        : 'text-gray-500 hover:text-gray-900'
                    }
                  `}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Loading State */}
          {loading ? (
            <div className="divide-y divide-gray-100">
              {[1, 2, 3, 4].map((item) => (
                <div key={item} className="flex gap-4 px-5 py-6">
                  <div className="h-10 w-10 shrink-0 animate-pulse rounded-xl bg-gray-100" />

                  <div className="flex-1 space-y-3">
                    <div className="h-3 w-1/3 animate-pulse rounded bg-gray-100" />
                    <div className="h-3 w-4/5 animate-pulse rounded bg-gray-100" />
                    <div className="h-2 w-1/4 animate-pulse rounded bg-gray-100" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredNotifications.length === 0 ? (
            /* Empty State */
            <div className="flex flex-col items-center justify-center px-5 py-16 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gray-100 text-gray-400">
                <Inbox size={27} strokeWidth={1.5} />
              </div>

              <h3 className="text-base font-semibold text-gray-900">
                {filter === 'unread'
                  ? 'You are all caught up'
                  : filter === 'read'
                    ? 'No read notifications yet'
                    : 'No notifications yet'}
              </h3>

              <p className="mt-2 max-w-sm text-sm leading-6 text-gray-500">
                {filter === 'unread'
                  ? 'You have no unread notifications. New updates will appear here when they are available.'
                  : filter === 'read'
                    ? 'Notifications you have opened will appear here.'
                    : 'When there are updates about your transactions, payments, and financial reports, you will find them here.'}
              </p>

              {filter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="mt-5 text-sm font-semibold text-emerald-800 hover:text-emerald-950"
                >
                  View all notifications
                </button>
              )}
            </div>
          ) : (
            /* Notifications */
            <div className="divide-y divide-gray-100">
              {filteredNotifications.map((notification) => {
                const Icon = getNotificationIcon(notification);
                const color = getNotificationColor(notification);
                const label = getNotificationLabel(notification);
                const unread = !notification.read_at;
                const actionUrl = getActionUrl(notification);

                return (
                  <div
                    key={notification.id}
                    className={`
                      group relative flex gap-3 px-4 py-5 transition-colors sm:gap-4 sm:px-6
                      ${
                        unread
                          ? 'bg-emerald-50/30 hover:bg-emerald-50/60'
                          : 'bg-white hover:bg-gray-50'
                      }
                    `}
                  >
                    {/* Unread Indicator */}
                    <div className="flex w-1 shrink-0 items-center justify-center">
                      {unread && (
                        <span className="h-2 w-2 rounded-full bg-emerald-700" />
                      )}
                    </div>

                    {/* Icon */}
                    <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${color}`}>
                      <Icon size={19} strokeWidth={1.8} />
                    </div>

                    {/* Content */}
                    <button
                      type="button"
                      onClick={() => void handleOpenNotification(notification)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <h3 className={`text-sm text-gray-900 ${unread ? 'font-semibold' : 'font-medium'}`}>
                          {notification.title}
                        </h3>

                        {unread && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-emerald-800">
                            New
                          </span>
                        )}
                      </div>

                      <span className="mb-2 inline-block rounded-md bg-gray-100 px-2 py-1 text-[10px] font-medium text-gray-500">
                        {label}
                      </span>

                      <p className="whitespace-pre-wrap break-words text-[13px] leading-6 text-gray-600">
                        {notification.message}
                      </p>

                      <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-gray-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock size={12} />
                          {getRelativeTime(notification.created_at)}
                        </span>

                        <span>
                          {formatDate(notification.created_at)}
                        </span>

                        {actionUrl && (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                            View details
                            <ChevronRight size={13} />
                          </span>
                        )}
                      </div>
                    </button>

                    {/* Mark as Read */}
                    {unread && (
                      <button
                        type="button"
                        title="Mark as read"
                        aria-label={`Mark ${notification.title} as read`}
                        onClick={() => void markAsRead(notification.id)}
                        className="flex h-9 w-9 shrink-0 items-center justify-center self-start rounded-lg text-gray-400 transition hover:bg-emerald-100 hover:text-emerald-800"
                      >
                        <Check size={17} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Footer */}
          {!loading && notifications.length > 0 && (
            <div className="border-t border-gray-100 bg-gray-50/70 px-5 py-3">
              <p className="text-center text-[11px] text-gray-400">
                Your notifications are private and belong to your account.
              </p>
            </div>
          )}
        </section>

        {/* Page Footer */}
        <div className="mt-5 flex items-center justify-center gap-2 text-[11px] text-gray-400">
          <Bell size={12} />
          <span>Monietar notification centre</span>
        </div>
      </div>
    </main>
  );
}
