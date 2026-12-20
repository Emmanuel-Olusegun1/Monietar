
'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  Bell,
  BellRing,
  Check,
  CheckCheck,
  ChevronRight,
  FileText,
  RefreshCw,
  Wallet,
  AlertCircle,
  Inbox,
  CalendarDays,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

const BUSINESS_TIME_ZONE = 'Africa/Lagos';

type NotificationRecord = {
  id: string;
  user_id: string;
  title: string;
  message: string;
  category: string | null;
  action_url: string | null;
  read_at: string | null;
  created_at: string;
};

type FilterType = 'all' | 'unread' | 'read';

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return 'Date unavailable';

  return new Intl.DateTimeFormat('en-NG', {
    timeZone: BUSINESS_TIME_ZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function formatTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat('en-NG', {
    timeZone: BUSINESS_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function getRelativeTime(value: string) {
  const date = new Date(value);
  const timestamp = date.getTime();

  if (Number.isNaN(timestamp)) return '';

  const difference = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(difference / 60000);

  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);

  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);

  if (days < 7) return `${days}d ago`;

  return formatDate(value);
}

function isWeeklyReport(notification: NotificationRecord) {
  return notification.category === 'weekly_financial_summary';
}

function getNotificationDestination(
  notification: NotificationRecord
) {
  const actionUrl = notification.action_url?.trim();

  // Only allow internal application routes.
  if (
    actionUrl &&
    actionUrl.startsWith('/') &&
    !actionUrl.startsWith('//')
  ) {
    return actionUrl;
  }

  if (isWeeklyReport(notification)) {
    return '/dashboard/reports';
  }

  return null;
}

function getNotificationIcon(notification: NotificationRecord) {
  if (isWeeklyReport(notification)) return FileText;

  if (
    notification.category?.toLowerCase().includes('payment') ||
    notification.category?.toLowerCase().includes('billing')
  ) {
    return Wallet;
  }

  return Bell;
}

function getCategoryLabel(notification: NotificationRecord) {
  if (isWeeklyReport(notification)) return 'Weekly financial report';

  if (!notification.category) return 'Notification';

  return notification.category
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function WeeklyReportMessage({
  message,
}: {
  message: string;
}) {
  const lines = message
    .replace(/\r\n/g, '\n')
    .split('\n');

  const isHeading = (line: string) =>
    [
      'WEEKLY FINANCIAL REPORT',
      'REPORTING PERIOD',
      'FINANCIAL PERFORMANCE',
      'TRANSACTION ACTIVITY',
      'REPORT DETAILS',
    ].includes(line.trim().toUpperCase());

  const isDivider = (line: string) =>
    /^={3,}$/.test(line.trim());

  return (
    <div className="space-y-1">
      {lines.map((line, index) => {
        const trimmed = line.trim();

        if (!trimmed) {
          return <div key={index} className="h-2" />;
        }

        if (isDivider(trimmed)) {
          return (
            <div
              key={index}
              className="my-3 border-t border-gray-200"
            />
          );
        }

        if (isHeading(trimmed)) {
          return (
            <p
              key={index}
              className={
                trimmed === 'WEEKLY FINANCIAL REPORT'
                  ? 'mb-3 text-sm font-bold tracking-wide text-emerald-900'
                  : 'pt-3 text-xs font-bold uppercase tracking-wider text-gray-500'
              }
            >
              {trimmed}
            </p>
          );
        }

        const separatorIndex = trimmed.indexOf(':');

        if (separatorIndex > 0) {
          const label = trimmed.slice(0, separatorIndex);
          const value = trimmed.slice(separatorIndex + 1).trim();

          return (
            <div
              key={index}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-1 text-sm"
            >
              <span className="text-gray-600">{label}</span>
              <span className="font-semibold text-gray-900">
                {value}
              </span>
            </div>
          );
        }

        return (
          <p
            key={index}
            className="text-sm leading-6 text-gray-600"
          >
            {trimmed}
          </p>
        );
      })}
    </div>
  );
}

export default function NotificationsPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [notifications, setNotifications] = useState<
    NotificationRecord[]
  >([]);
  const [filter, setFilter] = useState<FilterType>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [userId, setUserId] = useState<string | null>(null);

  const fetchNotifications = useCallback(
    async (showRefresh = false) => {
      if (showRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError('');

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;

        if (!user) {
          router.replace('/login');
          return;
        }

        setUserId(user.id);

        const { data, error: queryError } = await supabase
          .from('notifications')
          .select(
            'id,user_id,title,message,category,action_url,read_at,created_at'
          )
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });

        if (queryError) throw queryError;

        setNotifications((data ?? []) as NotificationRecord[]);
      } catch (err) {
        console.error('Failed to load notifications:', err);

        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load notifications. Please try again.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [router, supabase]
  );

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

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
  }, [filter, notifications]);

  const markAsRead = async (notificationId: string) => {
    if (!userId) return;

    const notification = notifications.find(
      (item) => item.id === notificationId
    );

    if (!notification || notification.read_at) return;

    const previousNotifications = notifications;
    const readAt = new Date().toISOString();

    setUpdatingId(notificationId);

    // Update the interface immediately.
    setNotifications((current) =>
      current.map((item) =>
        item.id === notificationId
          ? { ...item, read_at: readAt }
          : item
      )
    );

    try {
      const { error: updateError } = await supabase
        .from('notifications')
        .update({ read_at: readAt })
        .eq('id', notificationId)
        .eq('user_id', userId)
        .is('read_at', null);

      if (updateError) throw updateError;
    } catch (err) {
      console.error('Failed to mark notification as read:', err);
      setNotifications(previousNotifications);
      setError('Unable to update this notification. Please try again.');
    } finally {
      setUpdatingId(null);
    }
  };

  const markAllAsRead = async () => {
    if (!userId || unreadCount === 0 || markingAll) return;

    const previousNotifications = notifications;
    const readAt = new Date().toISOString();

    setMarkingAll(true);
    setError('');

    setNotifications((current) =>
      current.map((item) =>
        item.read_at ? item : { ...item, read_at: readAt }
      )
    );

    try {
      const { error: updateError } = await supabase
        .from('notifications')
        .update({ read_at: readAt })
        .eq('user_id', userId)
        .is('read_at', null);

      if (updateError) throw updateError;
    } catch (err) {
      console.error('Failed to mark all notifications as read:', err);
      setNotifications(previousNotifications);
      setError('Unable to mark all notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const openNotification = async (
    notification: NotificationRecord
  ) => {
    if (!notification.read_at) {
      await markAsRead(notification.id);
    }

    const destination = getNotificationDestination(notification);

    if (destination) {
      router.push(destination);
    }
  };

  const filters: {
    label: string;
    value: FilterType;
    count: number;
  }[] = [
    { label: 'All', value: 'all', count: notifications.length },
    { label: 'Unread', value: 'unread', count: unreadCount },
    { label: 'Read', value: 'read', count: readCount },
  ];

  return (
    <main className="min-h-screen bg-[#f1f1f1]">
      <div className="mx-auto max-w-[1600px] px-5 py-6 sm:px-8 lg:px-10 lg:py-8">
        {/* Page heading */}
        <div className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">
              <BellRing size={15} />
              Your updates
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-gray-950 sm:text-4xl">
              Notifications
            </h1>

            <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600 sm:text-base">
              Stay informed about your business activity, financial
              reports, and important updates from Monietar.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => fetchNotifications(true)}
              disabled={refreshing || loading}
              className="inline-flex items-center justify-center gap-2 border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:border-emerald-700 hover:text-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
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
              className="inline-flex items-center justify-center gap-2 bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
            >
              <CheckCheck size={16} />
              {markingAll ? 'Updating...' : 'Mark all as read'}
            </button>
          </div>
        </div>

        {/* Summary cards */}
        <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="border border-gray-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-gray-500">
                Total notifications
              </p>
              <div className="flex h-9 w-9 items-center justify-center bg-gray-100 text-gray-700">
                <Inbox size={18} />
              </div>
            </div>
            <p className="mt-4 text-3xl font-bold tabular-nums text-gray-950">
              {loading ? '—' : notifications.length}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              All your notifications
            </p>
          </div>

          <div className="border border-gray-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-gray-500">
                Unread
              </p>
              <div className="flex h-9 w-9 items-center justify-center bg-emerald-50 text-emerald-800">
                <BellRing size={18} />
              </div>
            </div>
            <p className="mt-4 text-3xl font-bold tabular-nums text-emerald-900">
              {loading ? '—' : unreadCount}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Awaiting your attention
            </p>
          </div>

          <div className="border border-gray-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-gray-500">
                Read
              </p>
              <div className="flex h-9 w-9 items-center justify-center bg-gray-100 text-gray-700">
                <Check size={18} />
              </div>
            </div>
            <p className="mt-4 text-3xl font-bold tabular-nums text-gray-950">
              {loading ? '—' : readCount}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Notifications already viewed
            </p>
          </div>
        </section>

        {/* Error message */}
        {error && (
          <div className="mb-6 flex items-start gap-3 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <AlertCircle size={18} className="mt-0.5 shrink-0" />
            <div className="flex-1">{error}</div>
            <button
              type="button"
              onClick={() => setError('')}
              className="font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Notifications list */}
        <section className="border border-gray-200 bg-white">
          <div className="flex flex-col justify-between gap-4 border-b border-gray-200 p-5 sm:flex-row sm:items-center sm:px-6">
            <div>
              <h2 className="text-lg font-bold text-gray-950">
                Your notifications
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                Updates and reports related to your business.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1 border border-gray-200 bg-gray-50 p-1">
              {filters.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setFilter(item.value)}
                  className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold transition ${
                    filter === item.value
                      ? 'bg-emerald-900 text-white'
                      : 'text-gray-600 hover:bg-white hover:text-gray-900'
                  }`}
                >
                  {item.label}
                  <span
                    className={`tabular-nums ${
                      filter === item.value
                        ? 'text-emerald-100'
                        : 'text-gray-400'
                    }`}
                  >
                    {loading ? '—' : item.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="space-y-4 p-6">
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="animate-pulse border-b border-gray-100 pb-5 last:border-0"
                >
                  <div className="flex gap-4">
                    <div className="h-10 w-10 shrink-0 bg-gray-100" />
                    <div className="flex-1 space-y-3">
                      <div className="h-3 w-1/3 bg-gray-100" />
                      <div className="h-3 w-2/3 bg-gray-100" />
                      <div className="h-3 w-1/4 bg-gray-100" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : filteredNotifications.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-16 text-center">
              <div className="flex h-16 w-16 items-center justify-center bg-gray-100 text-gray-400">
                <Bell size={27} />
              </div>

              <h3 className="mt-5 text-base font-bold text-gray-900">
                {filter === 'unread'
                  ? 'You are all caught up'
                  : filter === 'read'
                    ? 'No read notifications yet'
                    : 'No notifications yet'}
              </h3>

              <p className="mt-2 max-w-md text-sm leading-6 text-gray-500">
                {filter === 'unread'
                  ? 'There are no unread notifications at the moment. New updates will appear here.'
                  : filter === 'read'
                    ? 'Notifications you have opened will appear here.'
                    : 'When Monietar has an update or a financial report for you, it will appear here.'}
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
            <div className="divide-y divide-gray-100">
              {filteredNotifications.map((notification) => {
                const Icon = getNotificationIcon(notification);
                const weeklyReport = isWeeklyReport(notification);
                const destination =
                  getNotificationDestination(notification);

                return (
                  <article
                    key={notification.id}
                    className={`p-5 transition sm:px-6 ${
                      !notification.read_at
                        ? 'bg-emerald-50/30'
                        : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-4">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center ${
                          weeklyReport
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        <Icon size={20} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-bold text-gray-950">
                                {notification.title}
                              </h3>

                              {!notification.read_at && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-700" />
                                  Unread
                                </span>
                              )}
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                              <span>
                                {getCategoryLabel(notification)}
                              </span>
                              <span className="flex items-center gap-1">
                                <CalendarDays size={12} />
                                {formatDate(notification.created_at)}
                              </span>
                              <span>
                                {formatTime(notification.created_at)}
                              </span>
                              <span className="text-gray-400">
                                {getRelativeTime(notification.created_at)}
                              </span>
                            </div>
                          </div>

                          {destination && (
                            <button
                              type="button"
                              onClick={() =>
                                openNotification(notification)
                              }
                              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-800 transition hover:text-emerald-950"
                            >
                              Open
                              <ChevronRight size={14} />
                            </button>
                          )}
                        </div>

                        {weeklyReport ? (
                          <div className="mt-4 border border-gray-200 bg-white p-4 sm:p-5">
                            <WeeklyReportMessage
                              message={notification.message}
                            />

                            <div className="mt-5 border-t border-gray-200 pt-4">
                              <button
                                type="button"
                                onClick={() =>
                                  openNotification(notification)
                                }
                                className="inline-flex items-center gap-2 bg-emerald-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-800"
                              >
                                <FileText size={14} />
                                View financial reports
                                <ChevronRight size={14} />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-gray-600">
                            {notification.message}
                          </p>
                        )}

                        <div className="mt-4 flex flex-wrap items-center gap-4">
                          {!notification.read_at && (
                            <button
                              type="button"
                              onClick={() =>
                                markAsRead(notification.id)
                              }
                              disabled={updatingId === notification.id}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 transition hover:text-emerald-800 disabled:opacity-50"
                            >
                              <Check size={14} />
                              {updatingId === notification.id
                                ? 'Updating...'
                                : 'Mark as read'}
                            </button>
                          )}

                          {notification.read_at && (
                            <span className="inline-flex items-center gap-1.5 text-xs text-gray-400">
                              <CheckCheck size={14} />
                              Read
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {!loading && notifications.length > 0 && (
            <div className="border-t border-gray-200 bg-gray-50 px-5 py-3 sm:px-6">
              <p className="text-xs text-gray-500">
                Showing {filteredNotifications.length} of{' '}
                {notifications.length} notifications.
              </p>
            </div>
          )}
        </section>

        <p className="mt-5 text-xs leading-5 text-gray-400">
          Notification dates and times are displayed in West Africa
          Time (WAT).
        </p>
      </div>
    </main>
  );
}
