
'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, ChevronDown, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import {
  sidebarNavigation,
  type Plan as SidebarPlan,
} from '@/config/sidebar.config';

import { useSidebar } from '@/context/SidebarContext';
import { createClient } from '@/lib/supabase/client';

type Plan =
  | 'RETAIL_STARTER'
  | 'GROWING_MERCHANT'
  | 'BORDERLESS_PRO';

type PlanConfig = {
  name: string;
};

const PLAN_CONFIG: Record<Plan, PlanConfig> = {
  RETAIL_STARTER: {
    name: 'Retail Starter',
  },

  GROWING_MERCHANT: {
    name: 'Growing Merchant',
  },

  BORDERLESS_PRO: {
    name: 'Borderless Pro',
  },
};

const NOTIFICATIONS_HREF = '/dashboard/notifications';

const normalizePlan = (value: unknown): Plan => {
  if (typeof value !== 'string') {
    return 'RETAIL_STARTER';
  }

  const normalized = value
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');

  switch (normalized) {
    case 'GROWING_MERCHANT':
      return 'GROWING_MERCHANT';

    case 'BORDERLESS_PRO':
      return 'BORDERLESS_PRO';

    case 'RETAIL_STARTER':
    case 'FREE':
    default:
      return 'RETAIL_STARTER';
  }
};

const getUserName = (
  user: {
    user_metadata?: Record<string, unknown>;
    email?: string;
  } | null
) => {
  if (!user) {
    return 'Account';
  }

  const metadata = user.user_metadata || {};

  const possibleNames = [
    metadata.full_name,
    metadata.name,
    metadata.display_name,
    metadata.first_name,
  ];

  for (const value of possibleNames) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }

  if (user.email) {
    const emailName = user.email.split('@')[0];

    if (emailName) {
      return emailName
        .replace(/[.\_-]+/g, ' ')
        .replace(/\b\w/g, (letter) => letter.toUpperCase());
    }
  }

  return 'Account';
};

const getInitials = (name: string) => {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) {
    return 'AC';
  }

  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();

  const {
    collapsed,
    mobileOpen,
    setMobileOpen,
  } = useSidebar();

  const [userName, setUserName] = useState('Account');

  const [plan, setPlan] = useState<Plan>('RETAIL_STARTER');

  const [loadingUser, setLoadingUser] = useState(true);

  useEffect(() => {
    let mounted = true;

    const supabase = createClient();

    const loadUser = async () => {
      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (!mounted) {
          return;
        }

        if (authError || !user) {
          setUserName('Account');
          setPlan('RETAIL_STARTER');
          return;
        }

        setUserName(getUserName(user));

        // The subscriptions table is the source of truth
        // for the user's current paid plan.
        const {
          data: subscription,
          error: subscriptionError,
        } = await supabase
          .from('subscriptions')
          .select('plan')
          .eq('user_id', user.id)
          .eq('status', 'active')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (subscriptionError) {
          console.error(
            'Failed to fetch user subscription:',
            subscriptionError
          );

          if (mounted) {
            setPlan('RETAIL_STARTER');
          }

          return;
        }

        if (mounted) {
          setPlan(
            subscription
              ? normalizePlan(subscription.plan)
              : 'RETAIL_STARTER'
          );
        }
      } catch (error) {
        console.error('Failed to load sidebar user:', error);

        if (mounted) {
          setUserName('Account');
          setPlan('RETAIL_STARTER');
        }
      } finally {
        if (mounted) {
          setLoadingUser(false);
        }
      }
    };

    void loadUser();

    return () => {
      mounted = false;
    };
  }, []);

  const planConfig = PLAN_CONFIG[plan];

  const initials = getInitials(userName);

  // Convert the subscription plan into the sidebar
  // configuration's lowercase plan format.
  const sidebarPlan = plan
    .toLowerCase()
    .replace(/_/g, '-') as SidebarPlan;

  // Only display navigation items available on the
  // user's current subscription plan.
  const visibleNavigation = sidebarNavigation
    .map((section) => ({
      ...section,
      items: section.items.filter((item) =>
        item.plans.includes(sidebarPlan)
      ),
    }))
    .filter((section) => section.items.length > 0);

  const handleNavigate = (href: string) => {
    setMobileOpen(false);
    router.push(href);
  };

  const isNotificationsActive =
    pathname === NOTIFICATIONS_HREF ||
    pathname.startsWith(`${NOTIFICATIONS_HREF}/`);

  // Prevent a duplicate Notifications link if it is
  // already present in the sidebar configuration.
  const hasNotificationsLink = sidebarNavigation.some((section) =>
    section.items.some(
      (item) => item.href === NOTIFICATIONS_HREF
    )
  );

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/30 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed inset-y-0 left-0 z-50
          flex flex-col
          border-r border-gray-200
          bg-[#f1f1f1]
          transition-all duration-300 ease-in-out
          ${collapsed ? 'w-[76px]' : 'w-[270px]'}
          ${
            mobileOpen
              ? 'translate-x-0'
              : '-translate-x-full'
          }
          lg:translate-x-0
        `}
      >
        {/* Mobile Close */}
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          className="
            absolute right-4 top-4 z-10
            rounded-md p-2
            text-gray-500
            transition-colors
            hover:bg-white hover:text-gray-900
            lg:hidden
          "
        >
          <X size={19} strokeWidth={1.8} />
        </button>

        {/* Logo */}
        <div
          className={`
            border-b border-gray-200
            transition-all duration-300
            ${collapsed ? 'px-3 py-5' : 'px-5 py-5'}
          `}
        >
          <Link
            href="/dashboard/overview"
            onClick={(event) => {
              event.preventDefault();
              handleNavigate('/dashboard/overview');
            }}
            className="flex items-center justify-center"
          >
            <Image
              src="https://res.cloudinary.com/dzibfknxq/image/upload/v1768783064/Artboard_23_hn5kno.png"
              alt="Monietar"
              width={122}
              height={42}
              priority
              className="shrink-0"
            />
          </Link>
        </div>

        {/* Navigation */}
        <nav
          className={`
            flex-1 overflow-y-auto
            py-6
            transition-all
            ${collapsed ? 'px-2' : 'px-4'}
          `}
        >
          {visibleNavigation.map((section) => (
            <div
              key={section.title}
              className="mb-7 last:mb-0"
            >
              {!collapsed && (
                <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-gray-400">
                  {section.title}
                </p>
              )}

              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const Icon = item.icon;

                  const active =
                    pathname === item.href ||
                    pathname.startsWith(`${item.href}/`);

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={collapsed ? item.name : undefined}
                      onClick={(event) => {
                        event.preventDefault();
                        handleNavigate(item.href);
                      }}
                      className={`
                        group flex min-h-[42px] items-center
                        border
                        transition-colors duration-150
                        ${
                          collapsed
                            ? 'justify-center px-0'
                            : 'justify-between px-3'
                        }
                        ${
                          active
                            ? 'border-emerald-900 bg-emerald-900 text-white'
                            : 'border-transparent text-gray-600 hover:border-gray-200 hover:bg-white hover:text-gray-900'
                        }
                      `}
                    >
                      <div
                        className={`
                          flex items-center
                          ${collapsed ? '' : 'gap-3'}
                        `}
                      >
                        <Icon
                          size={18}
                          strokeWidth={active ? 2 : 1.7}
                          className="shrink-0"
                        />

                        {!collapsed && (
                          <span
                            className={`
                              text-[13px]
                              ${active ? 'font-medium' : 'font-normal'}
                            `}
                          >
                            {item.name}
                          </span>
                        )}
                      </div>

                      {!collapsed && item.badge && (
                        <span
                          className={`
                            rounded-full px-2 py-0.5
                            text-[9px] font-semibold
                            ${
                              active
                                ? 'bg-white/15 text-white'
                                : 'bg-emerald-50 text-emerald-800'
                            }
                          `}
                        >
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Notifications */}
          {!hasNotificationsLink && (
            <div className="mb-7">
              {!collapsed && (
                <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-gray-400">
                  Updates
                </p>
              )}

              <Link
                href={NOTIFICATIONS_HREF}
                title={collapsed ? 'Notifications' : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  handleNavigate(NOTIFICATIONS_HREF);
                }}
                className={`
                  group flex min-h-[42px] items-center
                  border transition-colors duration-150
                  ${
                    collapsed
                      ? 'justify-center px-0'
                      : 'justify-between px-3'
                  }
                  ${
                    isNotificationsActive
                      ? 'border-emerald-900 bg-emerald-900 text-white'
                      : 'border-transparent text-gray-600 hover:border-gray-200 hover:bg-white hover:text-gray-900'
                  }
                `}
              >
                <div
                  className={`
                    flex items-center
                    ${collapsed ? '' : 'gap-3'}
                  `}
                >
                  <Bell
                    size={18}
                    strokeWidth={isNotificationsActive ? 2 : 1.7}
                    className="shrink-0"
                  />

                  {!collapsed && (
                    <span
                      className={`
                        text-[13px]
                        ${isNotificationsActive ? 'font-medium' : 'font-normal'}
                      `}
                    >
                      Notifications
                    </span>
                  )}
                </div>
              </Link>
            </div>
          )}
        </nav>

        {/* User / Plan */}
        <div
          className={`
            border-t border-gray-200
            transition-all
            ${collapsed ? 'p-3' : 'p-4'}
          `}
        >
          <Link
            href="/dashboard/settings"
            onClick={(event) => {
              event.preventDefault();
              handleNavigate('/dashboard/settings');
            }}
            className={`
              flex w-full items-center
              transition-colors
              hover:bg-white
              ${
                collapsed
                  ? 'justify-center p-2'
                  : 'justify-between px-2 py-2'
              }
            `}
          >
            <div
              className={`
                flex items-center
                ${collapsed ? '' : 'gap-3'}
              `}
            >
              {/* Avatar */}
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-900 text-xs font-semibold text-white">
                {loadingUser ? '...' : initials}
              </div>

              {!collapsed && (
                <div className="min-w-0 text-left">
                  <h4 className="truncate text-[13px] font-medium text-gray-900">
                    {loadingUser ? 'Loading...' : userName}
                  </h4>

                  <p className="mt-0.5 truncate text-[11px] text-gray-400">
                    {planConfig.name}
                  </p>
                </div>
              )}
            </div>

            {!collapsed && (
              <ChevronDown
                size={16}
                strokeWidth={1.7}
                className="shrink-0 text-gray-400"
              />
            )}
          </Link>

          {/* Current launch features */}
          {!collapsed && (
            <div className="mt-3 px-2">
              <p className="text-[10px] leading-4 text-gray-400">
                Manual money records and bank statement imports
              </p>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}