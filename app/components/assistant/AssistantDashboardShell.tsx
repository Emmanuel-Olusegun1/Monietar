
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
  Plus,
  Receipt,
  Wallet,
} from 'lucide-react';

import {
  usePathname,
  useRouter,
} from 'next/navigation';

import Link from 'next/link';
import Image from 'next/image';
import type { ReactNode } from 'react';

import { createClient } from '@/lib/supabase/client';
import { listUserOfflineEntries } from '@/lib/offline/store';
import { ConfirmModal } from '@/app/components/dashboard/ConfirmModal';
import { useSidebar } from '@/context/SidebarContext';

import type {
  AssistantAccessContext,
  AssistantModule,
} from '@/lib/assistant/access';

type Permission = Pick<
  AssistantAccessContext['permissions'][number],
  'module' | 'can_view' | 'can_create'
>;

type NavigationItem = {
  label: string;
  href: string;
  module: AssistantModule;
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
    label: 'Transactions',
    href: '/assistant/transactions',
    module: 'transactions',
    icon: Activity,
  },
  {
    label: 'Cash Vault',
    href: '/assistant/cash-vault',
    module: 'cash_vault',
    icon: Wallet,
  },
  {
    label: 'Sales',
    href: '/assistant/sales',
    module: 'sales',
    icon: Receipt,
  },
  {
    label: 'Inventory',
    href: '/assistant/inventory',
    module: 'inventory',
    icon: Package,
  },
  {
    label: 'Reports',
    href: '/assistant/reports',
    module: 'reports',
    icon: BarChart3,
  },
];

const NAVIGATION_GROUPS: {
  title: string;
  modules: AssistantModule[];
}[] = [
  { title: 'MAIN', modules: ['overview'] },
  { title: 'FINANCE', modules: ['transactions', 'cash_vault'] },
  { title: 'BUSINESS', modules: ['sales', 'inventory'] },
  { title: 'INSIGHTS', modules: ['reports'] },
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
  initialAccess,
}: {
  children: ReactNode;
  initialAccess: AssistantAccessContext;
}) {
  const supabase = useMemo(() => createClient(), []);

  const pathname = usePathname();
  const router = useRouter();
  const {
    collapsed,
    setCollapsed,
    mobileOpen,
    setMobileOpen,
  } = useSidebar();

  const [permissions, setPermissions] = useState<Permission[]>(
    () =>
      initialAccess.permissions.map((permission) => ({
        module: permission.module,
        can_view: permission.can_view,
        can_create: permission.can_create,
      }))
  );

  const [businessName] = useState(
    initialAccess.businessName || 'Business workspace'
  );

  const [assistantName, setAssistantName] = useState('Assistant');
  const [email, setEmail] = useState('');

  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutBlockMessage, setSignOutBlockMessage] = useState<
    string | null
  >(null);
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
        router.replace('/auth/signin');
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

      // Membership, business status and permissions have already
      // been verified securely by the server layout.
      const loadedPermissions: Permission[] =
        initialAccess.permissions.map((permission) => ({
          module: permission.module,
          can_view: permission.can_view,
          can_create: permission.can_create,
        }));

      setPermissions(loadedPermissions);

      const currentItem = NAVIGATION.find(
        (item) =>
          pathname === item.href ||
          pathname.startsWith(`${item.href}/`)
      );

      if (currentItem) {
        const allowed = loadedPermissions.some(
          (permission) =>
            permission.module === currentItem.module &&
            permission.can_view
        );

        if (!allowed) {
          const firstAllowedItem = NAVIGATION.find((item) =>
            loadedPermissions.some(
              (permission) =>
                permission.module === item.module &&
                permission.can_view
            )
          );

          router.replace(firstAllowedItem?.href ?? '/auth/signin');
          return;
        }
      }

      // Do not redirect assistants merely because they have no
      // Cash Vault assignment. The Cash Vault page should render
      // its own empty state when no vault is assigned.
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
  }, [
    supabase,
    router,
    pathname,
    initialAccess,
  ]);

  useEffect(() => {
    loadAccess();
  }, [loadAccess]);

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
  }, [pathname]);

  const handleSignOut = async () => {
    if (signingOut) return;

    setSigningOut(true);

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      if (session?.user) {
        const entries = await listUserOfflineEntries(session.user.id);
        const pending = entries.filter(
          (entry) => entry.status !== 'synced',
        ).length;

        if (pending > 0) {
          setSignOutBlockMessage(
            `${pending} ${pending === 1 ? 'entry is' : 'entries are'} still waiting to sync. Connect to the internet and sync them before signing out.`,
          );
          return;
        }
      }

      const { error: signOutError } = await supabase.auth.signOut();

      if (signOutError) throw signOutError;

      router.replace('/auth/signin');
      router.refresh();
    } catch (error) {
      console.error('Could not safely sign out:', error);
      setSignOutBlockMessage(
        'We could not verify your offline entries. Please try again when your saved entries can be checked.',
      );
    } finally {
      setSigningOut(false);
    }
  };

  const openSignOutConfirmation = async () => {
    setSignOutBlockMessage(null);

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      if (session?.user) {
        const entries = await listUserOfflineEntries(session.user.id);
        const pending = entries.filter(
          (entry) => entry.status !== 'synced',
        ).length;

        if (pending > 0) {
          setSignOutBlockMessage(
            `${pending} ${pending === 1 ? 'entry is' : 'entries are'} still waiting to sync. Connect to the internet and sync them before signing out.`,
          );
        }
      }
    } catch (error) {
      console.error('Could not check entries waiting to sync:', error);
      setSignOutBlockMessage(
        'We could not verify your offline entries. Signing out is disabled until the queue can be checked.',
      );
    }

    setShowSignOutConfirm(true);
  };

  const visibleNavigation = NAVIGATION.filter((item) =>
    permissions.some(
      (permission) =>
        permission.module === item.module &&
        permission.can_view,
    ),
  );
  const visibleGroups = NAVIGATION_GROUPS.map((group) => ({
    ...group,
    items: group.modules
      .map((module) =>
        visibleNavigation.find((item) => item.module === module),
      )
      .filter(
        (item): item is NavigationItem => Boolean(item),
      ),
  })).filter((group) => group.items.length > 0);
  const homeHref = visibleNavigation[0]?.href ?? '/auth/signin';

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f1f1f1]">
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
      <div className="flex min-h-screen items-center justify-center bg-[#f1f1f1] px-4">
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
            onClick={() => void openSignOutConfirmation()}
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
    <div className="min-h-screen bg-[#f1f1f1]">
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/30 lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r border-gray-200 bg-[#f1f1f1] transition-all duration-300 ${
          collapsed ? 'w-[76px]' : 'w-[270px]'
        } ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } lg:translate-x-0`}
      >
        <div
          className={`border-b border-gray-200 transition-all duration-300 ${
            collapsed ? 'px-3 py-5' : 'px-5 py-5'
          }`}
        >
          <Link
            href={homeHref}
            onClick={() => setMobileOpen(false)}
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

        <nav
          className={`flex-1 overflow-y-auto py-6 transition-all ${
            collapsed ? 'px-2' : 'px-4'
          }`}
        >
          {visibleGroups.map((group) => (
            <div key={group.title} className="mb-7 last:mb-0">
              {!collapsed && (
                <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-gray-400">
                  {group.title}
                </p>
              )}

              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active =
                    pathname === item.href ||
                    pathname.startsWith(`${item.href}/`);

                  return (
                    <Link
                      key={item.module}
                      href={item.href}
                      title={collapsed ? item.label : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={`group flex min-h-[42px] items-center border transition-colors duration-150 ${
                        collapsed
                          ? 'justify-center px-0'
                          : 'justify-between px-3'
                      } ${
                        active
                          ? 'border-emerald-900 bg-emerald-900 text-white'
                          : 'border-transparent text-gray-600 hover:border-gray-200 hover:bg-white hover:text-gray-900'
                      }`}
                    >
                      <div
                        className={`flex items-center ${
                          collapsed ? '' : 'gap-3'
                        }`}
                      >
                        <Icon
                          size={18}
                          strokeWidth={active ? 2 : 1.7}
                          className="shrink-0"
                        />
                        {!collapsed && (
                          <span
                            className={`text-[13px] ${
                              active ? 'font-medium' : 'font-normal'
                            }`}
                          >
                            {item.label}
                          </span>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div
          className={`border-t border-gray-200 transition-all ${
            collapsed ? 'p-3' : 'p-4'
          }`}
        >
          <button
            type="button"
            onClick={() => setCollapsed((current) => !current)}
            className="hidden w-full items-center justify-center gap-2 px-3 py-3 text-xs text-gray-400 transition hover:bg-white hover:text-gray-700 lg:flex"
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

          <div
            className={`mt-3 flex items-center ${
              collapsed ? 'justify-center' : 'gap-3 px-2 py-2'
            }`}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-900 text-xs font-semibold text-white">
              {assistantName.charAt(0).toUpperCase()}
            </div>

            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-gray-900">
                  {assistantName}
                </p>

                <p className="mt-0.5 truncate text-[11px] text-gray-400">
                  Team assistant · {businessName}
                </p>
              </div>
            )}
          </div>
        </div>
      </aside>

      <div
        className={`min-h-screen transition-[margin-left] duration-300 ease-in-out ${
          collapsed ? 'lg:ml-[76px]' : 'lg:ml-[270px]'
        }`}
      >
        <header className="fixed inset-x-0 top-0 z-40 w-full border-b border-gray-200 bg-[#f1f1f1]/95 backdrop-blur">
          <div className="flex h-[72px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation"
                aria-expanded={mobileOpen}
                className="flex h-10 w-10 shrink-0 items-center justify-center border border-gray-200 bg-white text-gray-700 transition-colors hover:bg-gray-50 lg:hidden"
              >
                <Menu size={19} strokeWidth={1.8} />
              </button>

              <div className="min-w-0">
                <h1 className="truncate text-lg font-semibold tracking-tight text-gray-900 sm:text-xl">
                  {NAVIGATION.find(
                    (item) =>
                      pathname === item.href ||
                      pathname.startsWith(`${item.href}/`)
                  )?.label || 'Assistant workspace'}
                </h1>

                <p className="hidden text-xs text-gray-400 sm:block">
                  {businessName} · A clearer view of your business.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              {permissions.some(
                (permission) =>
                  permission.module === 'sales' &&
                  permission.can_create,
              ) && (
                <button
                  type="button"
                  onClick={() => router.push('/assistant/sales')}
                  className="inline-flex h-10 items-center justify-center gap-2 bg-emerald-900 px-3 text-xs font-medium text-white transition-colors hover:bg-emerald-800 sm:px-4"
                  title="Record a sale"
                >
                  <Plus size={15} strokeWidth={1.9} />
                  <span className="hidden sm:inline">Record sale</span>
                </button>
              )}

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((current) => !current)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  aria-label="Open account menu"
                  className="flex h-10 items-center gap-2 border border-gray-200 bg-white px-2 transition-colors hover:bg-gray-50 sm:px-3"
                >
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-900 text-[10px] font-semibold text-white">
                    {assistantName.charAt(0).toUpperCase()}
                  </div>

                  <div className="hidden min-w-0 text-left lg:block">
                    <p className="max-w-[120px] truncate text-xs font-medium text-gray-900">
                      {assistantName}
                    </p>
                    <p className="text-[10px] text-gray-400">Assistant</p>
                  </div>

                  <ChevronDown
                    size={14}
                    className={`hidden text-gray-400 transition-transform lg:block ${
                      menuOpen ? 'rotate-180' : ''
                    }`}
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

                    <div
                      role="menu"
                      className="absolute right-0 top-[calc(100%+8px)] z-50 w-[250px] border border-gray-200 bg-white shadow-[0_12px_35px_rgba(0,0,0,0.08)]"
                    >
                      <div className="border-b border-gray-200 px-4 py-4">
                        <p className="truncate text-sm font-medium text-gray-900">
                          {assistantName}
                        </p>

                        <p className="mt-1 truncate text-[11px] text-gray-400">
                          {email}
                        </p>

                        <p className="mt-2 text-[10px] font-medium uppercase tracking-[0.12em] text-emerald-800">
                          Team assistant
                        </p>
                      </div>

                      <div className="border-t border-gray-200 p-2">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuOpen(false);
                            void openSignOutConfirmation();
                          }}
                          disabled={signingOut}
                          className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-[13px] text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                        >
                          <LogOut size={16} strokeWidth={1.7} />
                          {signingOut ? 'Signing out...' : 'Sign out'}
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
          </div>
        </header>

        <main className="min-w-0 pt-[72px]">
          {children}
        </main>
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
    </div>
  );
}
