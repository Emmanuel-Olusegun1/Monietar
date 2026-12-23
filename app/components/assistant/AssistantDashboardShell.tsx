
'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

type PermissionModule =
  | 'overview'
  | 'cash_vault'
  | 'inventory'
  | 'sales'
  | 'transactions'
  | 'reports';

type ModulePermission = {
  module: PermissionModule;
  can_view: boolean;
  can_create: boolean;
  can_update: boolean;
  can_delete: boolean;
};

type AssistantContext = {
  assistant: {
    id: string;
    email: string | null;
    name: string;
    first_name: string | null;
    last_name: string | null;
    role: string;
  };
  business: {
    id: string;
    owner_id: string;
    name: string;
    legal_name: string | null;
    industry: string | null;
    email: string | null;
    phone: string | null;
    logo_url: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
    country: string | null;
    currency: string | null;
    timezone: string | null;
  };
  permissions: ModulePermission[];
  cash_vault_ids: string[];
};

type ApiResponse = {
  success: boolean;
  message?: string;
  assistant?: AssistantContext['assistant'];
  business?: AssistantContext['business'];
  permissions?: ModulePermission[];
  cash_vault_ids?: string[];
};

type AssistantDashboardShellProps = {
  children: ReactNode;
};

const NAVIGATION: {
  module: PermissionModule;
  label: string;
  href: string;
  icon: string;
}[] = [
  {
    module: 'overview',
    label: 'Overview',
    href: '/assistant/overview',
    icon: '⌂',
  },
  {
    module: 'cash_vault',
    label: 'Cash Vault',
    href: '/assistant/cash-vault',
    icon: '₦',
  },
  {
    module: 'inventory',
    label: 'Inventory',
    href: '/assistant/inventory',
    icon: '▤',
  },
  {
    module: 'sales',
    label: 'Sales',
    href: '/assistant/sales',
    icon: '↗',
  },
  {
    module: 'transactions',
    label: 'Transactions',
    href: '/assistant/transactions',
    icon: '⇄',
  },
  {
    module: 'reports',
    label: 'Reports',
    href: '/assistant/reports',
    icon: '▥',
  },
];

export default function AssistantDashboardShell({
  children,
}: AssistantDashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const [context, setContext] = useState<AssistantContext | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const loadContext = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const response = await fetch('/api/assistant/context', {
        method: 'GET',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
        },
      });

      const result = (await response.json()) as ApiResponse;

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Unable to load your assistant dashboard.'
        );
      }

      if (
        !result.assistant ||
        !result.business ||
        !Array.isArray(result.permissions) ||
        !Array.isArray(result.cash_vault_ids)
      ) {
        throw new Error(
          'The assistant dashboard returned incomplete account information.'
        );
      }

      setContext({
        assistant: result.assistant,
        business: result.business,
        permissions: result.permissions,
        cash_vault_ids: result.cash_vault_ids,
      });
    } catch (err) {
      console.error('[Assistant Dashboard] Context loading failed:', err);

      setContext(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Something went wrong while loading your dashboard.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadContext();
  }, [loadContext, retryCount]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const hasPermission = (module: PermissionModule) => {
    return (
      context?.permissions.find(
        (permission) => permission.module === module
      )?.can_view === true
    );
  };

  const visibleNavigation = NAVIGATION.filter((item) => {
    if (!hasPermission(item.module)) {
      return false;
    }

    if (
      item.module === 'cash_vault' &&
      context?.cash_vault_ids.length === 0
    ) {
      return false;
    }

    return true;
  });

  const initials = context?.assistant.name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('') || 'A';

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f1f1f1] px-4">
        <div className="text-center">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-emerald-100 border-t-emerald-600" />
          <p className="mt-4 text-sm font-medium text-gray-600">
            Loading your workspace...
          </p>
        </div>
      </div>
    );
  }

  if (!context || error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f1f1f1] px-4">
        <div className="w-full max-w-md border border-gray-200 bg-white p-7 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-xl text-red-600">
            !
          </div>

          <h1 className="mt-4 text-lg font-semibold text-gray-900">
            Unable to access your workspace
          </h1>

          <p className="mt-2 text-sm leading-6 text-gray-500">
            {error || 'Your assistant account could not be verified.'}
          </p>

          <button
            type="button"
            onClick={() => setRetryCount((count) => count + 1)}
            className="mt-6 inline-flex items-center justify-center bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f1f1f1]">
      {/* Mobile backdrop */}
      {mobileMenuOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[270px] flex-col border-r border-gray-200 bg-white transition-transform duration-300 ${
          mobileMenuOpen
            ? 'translate-x-0'
            : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand */}
        <div className="flex h-[72px] items-center justify-between border-b border-gray-100 px-6">
          <Link
            href="/assistant/overview"
            className="flex items-center gap-2"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-lg font-bold text-white">
              M
            </div>

            <div>
              <p className="text-lg font-bold tracking-tight text-gray-900">
                Monietar
              </p>
              <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-gray-400">
                Assistant Workspace
              </p>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
            className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 lg:hidden"
          >
            ✕
          </button>
        </div>

        {/* Business identity */}
        <div className="mx-4 mt-5 rounded-lg border border-gray-100 bg-gray-50 p-3">
          <div className="flex items-center gap-3">
            {context.business.logo_url ? (
              <img
                src={context.business.logo_url}
                alt=""
                className="h-10 w-10 rounded-lg border border-gray-200 bg-white object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-100 font-bold text-emerald-700">
                {context.business.name.charAt(0).toUpperCase()}
              </div>
            )}

            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-gray-900">
                {context.business.name}
              </p>
              <p className="text-xs text-gray-500">
                {context.assistant.role}
              </p>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-gray-400">
            Workspace
          </p>

          <nav className="space-y-1">
            {visibleNavigation.map((item) => {
              const isActive =
                pathname === item.href ||
                pathname.startsWith(`${item.href}/`);

              return (
                <Link
                  key={item.module}
                  href={item.href}
                  className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium transition ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-lg text-base ${
                      isActive
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {item.icon}
                  </span>

                  {item.label}
                </Link>
              );
            })}

            {visibleNavigation.length === 0 && (
              <p className="rounded-lg bg-gray-50 px-3 py-4 text-xs leading-5 text-gray-500">
                No workspace modules have been assigned to your account yet.
              </p>
            )}
          </nav>
        </div>

        {/* Assistant identity */}
        <div className="border-t border-gray-100 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-700">
              {initials}
            </div>

            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-gray-900">
                {context.assistant.name}
              </p>
              <p className="truncate text-xs text-gray-500">
                {context.assistant.email}
              </p>
            </div>
          </div>

          <div className="mt-3 rounded-lg bg-gray-50 px-3 py-2">
            <p className="text-[10px] font-medium uppercase tracking-wider text-gray-400">
              Assigned role
            </p>
            <p className="mt-0.5 text-xs font-semibold text-gray-700">
              {context.assistant.role}
            </p>
          </div>
        </div>
      </aside>

      {/* Main area */}
      <div className="min-h-screen lg:ml-[270px]">
        <header className="sticky top-0 z-30 flex h-[72px] items-center justify-between border-b border-gray-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 lg:hidden"
            >
              ☰
            </button>

            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-gray-900">
                {context.business.name}
              </p>
              <p className="text-xs text-gray-500">
                Assistant Workspace
              </p>
            </div>
          </div>

          <div className="ml-3 flex shrink-0 items-center gap-3">
            <span className="hidden rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 sm:inline-flex">
              {context.assistant.role}
            </span>

            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700">
              {initials}
            </div>
          </div>
        </header>

        <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
