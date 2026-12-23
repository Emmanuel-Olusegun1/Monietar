
'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  Activity,
  BarChart3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  Wallet,
  X,
} from 'lucide-react';

import {
  usePathname,
  useRouter,
} from 'next/navigation';

import Link from 'next/link';

import { createClient } from '@/lib/supabase/client';

import type { ReactNode } from 'react';

type Module =
  | 'overview'
  | 'cash_vault'
  | 'inventory'
  | 'sales'
  | 'transactions'
  | 'reports';

type Permission = {
  module: Module;
  can_view: boolean;
};

type NavigationItem = {
  label: string;
  href: string;
  module: Module;
  icon: typeof LayoutDashboard;
};

const NAVIGATION: NavigationItem[] = [
  {
    label: 'Overview',
    href: '/assistant/overview',
    module: 'overview',
    icon: LayoutDashboard,
  },
  {
    label: 'Cash Vault',
    href: '/assistant/cash-vault',
    module: 'cash_vault',
    icon: Wallet,
  },
  {
    label: 'Inventory',
    href: '/assistant/inventory',
    module: 'inventory',
    icon: Package,
  },
  {
    label: 'Sales',
    href: '/assistant/sales',
    module: 'sales',
    icon: Receipt,
  },
  {
    label: 'Transactions',
    href: '/assistant/transactions',
    module: 'transactions',
    icon: Activity,
  },
  {
    label: 'Reports',
    href: '/assistant/reports',
    module: 'reports',
    icon: BarChart3,
  },
];

function getDisplayName(
  metadata: Record<string, unknown>,
  email?: string
) {
  const name =
    metadata.display_name ||
    metadata.full_name ||
    metadata.name;

  if (typeof name === 'string' && name.trim()) {
    return name.trim();
  }

  const first =
    typeof metadata.first_name === 'string'
      ? metadata.first_name.trim()
      : '';

  const last =
    typeof metadata.last_name === 'string'
      ? metadata.last_name.trim()
      : '';

  if (first || last) {
    return `${first} ${last}`.trim();
  }

  return email?.split('@')[0] || 'Assistant';
}

export default function AssistantDashboardShell({
  children,
}: {
  children: ReactNode;
}) {
  // Keep one Supabase client instance for this component.
  const supabase = useMemo(() => createClient(), []);

  const pathname = usePathname();
  const router = useRouter();

  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [businessName, setBusinessName] = useState('');
  const [assistantName, setAssistantName] = useState('Assistant');
  const [email, setEmail] = useState('');

  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accessError, setAccessError] = useState('');

  const loadAccess = useCallback(async () => {
    setLoading(true);
    setAccessError('');

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;

      if (!user) {
        router.replace('/auth/login');
        return;
      }

      const metadata = (user.user_metadata || {}) as Record<
        string,
        unknown
      >;

      setAssistantName(getDisplayName(metadata, user.email));
      setEmail(user.email || '');

      if (metadata.account_type !== 'team_assistant') {
        router.replace('/dashboard/overview');
        return;
      }

      const { data: memberships, error: membershipError } =
        await supabase
          .from('business_members')
          .select('business_id, is_owner, accepted_at')
          .eq('user_id', user.id)
          .eq('is_owner', false)
          .not('accepted_at', 'is', null)
          .limit(2);

      if (membershipError) throw membershipError;

      if (!memberships?.length) {
        throw new Error(
          'Your assistant account does not have an accepted business membership.'
        );
      }

      if (memberships.length > 1) {
        throw new Error(
          'Your account has multiple business memberships. Please contact the business owner.'
        );
      }

      const businessId = memberships[0].business_id;

      const { data: business, error: businessError } =
        await supabase
          .from('businesses')
          .select('id, name, is_active')
          .eq('id', businessId)
          .eq('is_active', true)
          .maybeSingle();

      if (businessError) throw businessError;

      if (!business) {
        throw new Error(
          'The business workspace is no longer active.'
        );
      }

      const { data: permissionRows, error: permissionError } =
        await supabase
          .from('business_member_permissions')
          .select('module, can_view')
          .eq('business_id', businessId)
          .eq('member_user_id', user.id);

      if (permissionError) throw permissionError;

      const loadedPermissions = (
        permissionRows || []
      ) as Permission[];

      setBusinessName(business.name || 'Business workspace');
      setPermissions(loadedPermissions);

      const overviewAllowed = loadedPermissions.some(
        (permission) =>
          permission.module === 'overview' &&
          permission.can_view
      );

      if (!overviewAllowed) {
        throw new Error(
          'Your business owner has not granted you access to the Overview.'
        );
      }

      const currentItem = NAVIGATION.find(
        (item) => item.href === pathname
      );

      if (currentItem) {
        const allowed = loadedPermissions.some(
          (permission) =>
            permission.module === currentItem.module &&
            permission.can_view
        );

        if (!allowed) {
          router.replace('/assistant/overview');
        }
      }

      if (pathname.startsWith('/assistant/cash-vault')) {
        const canViewVault = loadedPermissions.some(
          (permission) =>
            permission.module === 'cash_vault' &&
            permission.can_view
        );

        if (canViewVault) {
          const {
            data: assignments,
            error: assignmentError,
          } = await supabase
            .from('cash_vault_access')
            .select('cash_vault_id')
            .eq('business_id', businessId)
            .eq('member_user_id', user.id);

          if (assignmentError) throw assignmentError;

          if (!assignments?.length) {
            router.replace('/assistant/overview');
          }
        }
      }
    } catch (error) {
      console.error(
        'Assistant dashboard access error:',
        error
      );

      setAccessError(
        error instanceof Error
          ? error.message
          : 'Unable to verify your workspace access.'
      );
    } finally {
      setLoading(false);
    }
  }, [supabase, router, pathname]);

  useEffect(() => {
    loadAccess();
  }, [loadAccess]);

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
  }, [pathname]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();

    router.replace('/auth/login');
    router.refresh();
  };

  const visibleNavigation = NAVIGATION.filter((item) =>
    permissions.some(
      (permission) =>
        permission.module === item.module &&
        permission.can_view
    )
  );

  const sidebarWidth = collapsed
    ? 'lg:w-[76px]'
    : 'lg:w-[260px]';

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-gray-200 border-t-emerald-800" />

          <p className="mt-4 text-xs text-gray-400">
            Preparing your workspace...
          </p>
        </div>
      </div>
    );
  }

  if (accessError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="w-full max-w-md border border-gray-200 bg-white p-7">
          <div className="flex h-10 w-10 items-center justify-center bg-red-50 text-red-700">
            <ClipboardList size={19} />
          </div>

          <h1 className="mt-5 text-lg font-semibold text-gray-900">
            Workspace unavailable
          </h1>

          <p className="mt-2 text-sm leading-6 text-gray-500">
            {accessError}
          </p>

          <button
            type="button"
            onClick={handleSignOut}
            className="mt-6 flex w-full items-center justify-center gap-2 bg-emerald-900 px-4 py-3 text-sm font-medium text-white transition hover:bg-emerald-800"
          >
            <LogOut size={15} />
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col border-r border-gray-200 bg-white transition-all duration-200 ${
          sidebarWidth
        } ${
          mobileOpen
            ? 'translate-x-0'
            : '-translate-x-full lg:translate-x-0'
        } ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-[260px]'
        }`}
      >
        <div className="flex h-[64px] items-center justify-between border-b border-gray-100 px-5">
          <Link
            href="/assistant/overview"
            className="flex min-w-0 items-center gap-2.5"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center bg-emerald-900 text-white">
              <Activity size={17} />
            </div>

            {!collapsed && (
              <div className="min-w-0">
                <p className="text-base font-semibold tracking-tight text-gray-900">
                  Monietar
                </p>

                <p className="text-[9px] uppercase tracking-[0.14em] text-emerald-800">
                  Assistant workspace
                </p>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="text-gray-400 hover:text-gray-700 lg:hidden"
            aria-label="Close sidebar"
          >
            <X size={19} />
          </button>
        </div>

        <div className="border-b border-gray-100 px-4 py-4">
          {!collapsed && (
            <>
              <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-gray-400">
                Workspace
              </p>

              <p className="mt-1 truncate text-sm font-semibold text-gray-800">
                {businessName}
              </p>

              <p className="mt-1 text-[10px] text-gray-400">
                Shared business account
              </p>
            </>
          )}
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5">
          {!collapsed && (
            <p className="mb-3 px-3 text-[9px] font-semibold uppercase tracking-[0.14em] text-gray-400">
              Main menu
            </p>
          )}

          {visibleNavigation.map((item) => {
            const Icon = item.icon;

            const active =
              pathname === item.href ||
              pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.module}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={`flex items-center gap-3 px-3 py-3 text-sm transition ${
                  active
                    ? 'bg-emerald-50 font-medium text-emerald-900'
                    : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'
                }`}
              >
                <Icon size={17} strokeWidth={1.8} />

                {!collapsed && <span>{item.label}</span>}

                {active && !collapsed && (
                  <span className="ml-auto h-1.5 w-1.5 bg-emerald-800" />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-gray-100 p-3">
          <button
            type="button"
            onClick={() =>
              setCollapsed((current) => !current)
            }
            className="hidden w-full items-center justify-center gap-2 px-3 py-3 text-xs text-gray-400 transition hover:bg-gray-50 hover:text-gray-700 lg:flex"
          >
            {collapsed ? (
              <ChevronRight size={16} />
            ) : (
              <>
                <ChevronLeft size={16} />
                Collapse sidebar
              </>
            )}
          </button>

          <div className="mt-1 flex items-center gap-3 px-3 py-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-900">
              {assistantName.charAt(0).toUpperCase()}
            </div>

            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-gray-800">
                  {assistantName}
                </p>

                <p className="truncate text-[10px] text-gray-400">
                  Assistant
                </p>
              </div>
            )}
          </div>
        </div>
      </aside>

      <div
        className={`min-h-screen transition-all duration-200 ${
          collapsed ? 'lg:ml-[76px]' : 'lg:ml-[260px]'
        }`}
      >
        <header className="sticky top-0 z-30 flex h-[64px] items-center justify-between border-b border-gray-200 bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="text-gray-500 hover:text-gray-900 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu size={21} />
            </button>

            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-gray-900">
                {NAVIGATION.find(
                  (item) => item.href === pathname
                )?.label || 'Assistant workspace'}
              </p>

              <p className="hidden truncate text-[10px] text-gray-400 sm:block">
                {businessName}
              </p>
            </div>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setMenuOpen((current) => !current)
              }
              className="flex items-center gap-2 border border-gray-200 px-2.5 py-2 transition hover:bg-gray-50"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-900">
                {assistantName.charAt(0).toUpperCase()}
              </div>

              <span className="hidden max-w-[130px] truncate text-xs font-medium text-gray-700 sm:block">
                {assistantName}
              </span>

              <ChevronDown
                size={14}
                className="text-gray-400"
              />
            </button>

            {menuOpen && (
              <>
                <button
                  type="button"
                  aria-label="Close account menu"
                  onClick={() => setMenuOpen(false)}
                  className="fixed inset-0 z-40 cursor-default"
                />

                <div className="absolute right-0 top-full z-50 mt-2 w-64 border border-gray-200 bg-white py-2 shadow-lg">
                  <div className="border-b border-gray-100 px-4 py-3">
                    <p className="truncate text-sm font-semibold text-gray-800">
                      {assistantName}
                    </p>

                    <p className="mt-1 truncate text-xs text-gray-400">
                      {email}
                    </p>

                    <p className="mt-2 text-[10px] font-medium uppercase tracking-[0.12em] text-emerald-800">
                      Team assistant
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left text-xs text-red-600 transition hover:bg-red-50"
                  >
                    <LogOut size={15} />
                    Sign out
                  </button>
                </div>
              </>
            )}
          </div>
        </header>

        <main className="min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}