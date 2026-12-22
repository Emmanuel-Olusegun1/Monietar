
'use client';

import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Crown,
  Mail,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  Wallet,
  X,
  Loader2,
  LockKeyhole,
  UserPlus,
  Building2,
  CircleHelp,
  Trash2,
  Eye,
  Pencil,
  FilePlus2,
  FileX,
  Settings2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

const MODULES = [
  { key: 'overview', label: 'Overview' },
  { key: 'cash_vault', label: 'Cash Vault' },
  { key: 'inventory', label: 'Inventory' },
  { key: 'sales', label: 'Sales' },
  { key: 'transactions', label: 'Transactions' },
  { key: 'reports', label: 'Reports' },
] as const;

type ModuleKey = (typeof MODULES)[number]['key'];

type ModulePermission = {
  module: ModuleKey;
  can_view: boolean;
  can_create: boolean;
  can_update: boolean;
  can_delete: boolean;
};

type PermissionAction =
  | 'can_view'
  | 'can_create'
  | 'can_update'
  | 'can_delete';

type AssistantRole =
  | 'Shop Attendant'
  | 'Cashier'
  | 'Inventory Manager'
  | 'Accountant'
  | 'Manager'
  | 'Custom';

const ROLES: AssistantRole[] = [
  'Shop Attendant',
  'Cashier',
  'Inventory Manager',
  'Accountant',
  'Manager',
  'Custom',
];

const ACTIONS: {
  key: PermissionAction;
  label: string;
  icon: typeof Eye;
}[] = [
  { key: 'can_view', label: 'View', icon: Eye },
  { key: 'can_create', label: 'Create', icon: FilePlus2 },
  { key: 'can_update', label: 'Update', icon: Pencil },
  { key: 'can_delete', label: 'Delete', icon: FileX },
];

type TeamMember = {
  id: string;
  user_id: string;
  name: string;
  email: string;
  role: string;
  accepted_at: string | null;
  created_at: string;
  vaults: {
    id: string;
    name: string;
    currency: string;
  }[];
  permissions: ModulePermission[];
};

type TeamInvitation = {
  id: string;
  email: string;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  assistant_role?: string;
  created_at: string;
  expires_at: string;
};

type CashVault = {
  id: string;
  name: string;
  currency: string;
};

type TeamData = {
  business: {
    id: string;
    name: string;
  };
  members: TeamMember[];
  invitations: TeamInvitation[];
  vaults: CashVault[];
  plan: string;
};

const EMPTY_DATA: TeamData = {
  business: { id: '', name: '' },
  members: [],
  invitations: [],
  vaults: [],
  plan: '',
};

function createDefaultPermissions(): ModulePermission[] {
  return MODULES.map(({ key }) => ({
    module: key,
    can_view: false,
    can_create: false,
    can_update: false,
    can_delete: false,
  }));
}

function normalizePermissions(
  permissions?: Partial<ModulePermission>[] | null,
): ModulePermission[] {
  const defaults = createDefaultPermissions();

  return defaults.map((defaultPermission) => {
    const existing = permissions?.find(
      (permission) => permission.module === defaultPermission.module,
    );

    return {
      module: defaultPermission.module,
      can_view: existing?.can_view === true,
      can_create: existing?.can_create === true,
      can_update: existing?.can_update === true,
      can_delete: existing?.can_delete === true,
    };
  });
}

function createRolePermissions(role: AssistantRole): ModulePermission[] {
  const permissions = createDefaultPermissions();

  const grant = (
    module: ModuleKey,
    actions: PermissionAction[],
  ) => {
    const permission = permissions.find((item) => item.module === module);

    if (!permission) return;

    actions.forEach((action) => {
      permission[action] = true;
    });
  };

  const view: PermissionAction[] = ['can_view'];
  const create: PermissionAction[] = ['can_view', 'can_create'];
  const edit: PermissionAction[] = [
    'can_view',
    'can_create',
    'can_update',
  ];
  const full: PermissionAction[] = [
    'can_view',
    'can_create',
    'can_update',
    'can_delete',
  ];

  switch (role) {
    case 'Shop Attendant':
      grant('overview', view);
      grant('inventory', view);
      grant('sales', create);
      grant('transactions', create);
      break;

    case 'Cashier':
      grant('overview', view);
      grant('cash_vault', view);
      grant('sales', create);
      grant('transactions', create);
      break;

    case 'Inventory Manager':
      grant('overview', view);
      grant('inventory', full);
      grant('sales', view);
      grant('transactions', view);
      grant('reports', view);
      break;

    case 'Accountant':
      grant('overview', view);
      grant('cash_vault', view);
      grant('sales', view);
      grant('transactions', edit);
      grant('reports', view);
      break;

    case 'Manager':
      MODULES.forEach(({ key }) => grant(key, full));
      break;

    case 'Custom':
    default:
      break;
  }

  return permissions;
}

function getRoleDescription(role: AssistantRole) {
  const descriptions: Record<AssistantRole, string> = {
    'Shop Attendant':
      'Can view relevant business information and record sales and transactions.',
    Cashier:
      'Can record sales and transactions and view Cash Vault information. Vault assignment is managed separately.',
    'Inventory Manager':
      'Can manage inventory while viewing sales, transactions, reports, and overview information.',
    Accountant:
      'Can view financial information and create or update transactions.',
    Manager:
      'Has all operational permissions across the six modules, but cannot manage ownership, subscriptions, or team administration.',
    Custom:
      'Start with no permissions and choose exactly what this assistant can access.',
  };

  return descriptions[role];
}

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function formatDate(value: string | null) {
  if (!value) return 'Not available';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return 'Not available';

  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function getInvitationStatus(invitation: TeamInvitation) {
  if (
    invitation.status === 'pending' &&
    new Date(invitation.expires_at).getTime() <= Date.now()
  ) {
    return 'expired';
  }

  return invitation.status;
}

function MetricCard({
  label,
  value,
  description,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  description: string;
  icon: typeof Users;
}) {
  return (
    <div className="border border-gray-200 bg-white p-5">
      <div className="mb-5 flex items-start justify-between">
        <div className="flex h-10 w-10 items-center justify-center border border-gray-200 bg-[#f8f8f8]">
          <Icon size={18} strokeWidth={1.7} className="text-emerald-900" />
        </div>
      </div>

      <p className="text-sm text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-gray-950">
        {value}
      </p>
      <p className="mt-2 text-xs text-gray-500">{description}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    active: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    pending: 'border-amber-200 bg-amber-50 text-amber-800',
    accepted: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    expired: 'border-gray-200 bg-gray-100 text-gray-600',
    revoked: 'border-red-200 bg-red-50 text-red-700',
  };

  return (
    <span
      className={`inline-flex items-center border px-2.5 py-1 text-xs font-medium capitalize ${
        styles[status] ?? styles.expired
      }`}
    >
      <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-current" />
      {status}
    </span>
  );
}

function PermissionMatrix({
  permissions,
  onToggle,
  onToggleModule,
}: {
  permissions: ModulePermission[];
  onToggle: (module: ModuleKey, action: PermissionAction) => void;
  onToggleModule: (module: ModuleKey, enabled: boolean) => void;
}) {
  return (
    <div className="overflow-x-auto border border-gray-200">
      <table className="w-full min-w-[620px] text-left">
        <thead>
          <tr className="border-b border-gray-200 bg-[#fafafa]">
            <th className="px-4 py-3 text-xs font-medium text-gray-500">
              Module
            </th>

            {ACTIONS.map((action) => (
              <th
                key={action.key}
                className="px-3 py-3 text-center text-xs font-medium text-gray-500"
              >
                {action.label}
              </th>
            ))}

            <th className="px-3 py-3 text-right text-xs font-medium text-gray-500">
              All
            </th>
          </tr>
        </thead>

        <tbody>
          {MODULES.map((module) => {
            const permission = permissions.find(
              (item) => item.module === module.key,
            );

            const allEnabled = ACTIONS.every(
              (action) => permission?.[action.key] === true,
            );

            return (
              <tr
                key={module.key}
                className="border-b border-gray-100 last:border-0 hover:bg-gray-50/70"
              >
                <td className="px-4 py-3">
                  <span className="text-sm font-medium text-gray-800">
                    {module.label}
                  </span>
                </td>

                {ACTIONS.map((action) => {
                  const checked = permission?.[action.key] === true;

                  return (
                    <td
                      key={action.key}
                      className="px-3 py-3 text-center"
                    >
                      <label className="inline-flex cursor-pointer items-center justify-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            onToggle(module.key, action.key)
                          }
                          aria-label={`${action.label} permission for ${module.label}`}
                          className="h-4 w-4 accent-emerald-900"
                        />
                      </label>
                    </td>
                  );
                })}

                <td className="px-3 py-3 text-right">
                  <button
                    type="button"
                    onClick={() =>
                      onToggleModule(module.key, !allEnabled)
                    }
                    className="text-xs font-medium text-emerald-900 hover:underline"
                  >
                    {allEnabled ? 'Clear' : 'All'}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function TeamManagementPage() {
  const [data, setData] = useState<TeamData>(EMPTY_DATA);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'members' | 'invitations'>(
    'members',
  );

  const [search, setSearch] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] =
    useState<AssistantRole>('Shop Attendant');
  const [invitePermissions, setInvitePermissions] = useState<
    ModulePermission[]
  >(() => createRolePermissions('Shop Attendant'));
  const [sendingInvite, setSendingInvite] = useState(false);

  const [selectedMember, setSelectedMember] = useState<TeamMember | null>(
    null,
  );
  const [assignmentOpen, setAssignmentOpen] = useState(false);
  const [selectedVaultIds, setSelectedVaultIds] = useState<string[]>([]);
  const [selectedPermissions, setSelectedPermissions] = useState<
    ModulePermission[]
  >(createDefaultPermissions);
  const [savingAssignments, setSavingAssignments] = useState(false);

  const [deletingInvitationId, setDeletingInvitationId] = useState<
    string | null
  >(null);

  const loadTeam = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError(null);

    try {
      const response = await fetch('/api/team', {
        method: 'GET',
        cache: 'no-store',
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || 'We could not load your team.');
      }

      setData({
        ...EMPTY_DATA,
        ...result,
        members: (result.members ?? []).map((member: TeamMember) => ({
          ...member,
          vaults: member.vaults ?? [],
          permissions: normalizePermissions(member.permissions),
        })),
        invitations: result.invitations ?? [],
        vaults: result.vaults ?? [],
      });
    } catch (loadError) {
      console.error('Team data loading failed:', loadError);

      setError(
        loadError instanceof Error
          ? loadError.message
          : 'We could not load your team.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  const pendingInvitations = useMemo(
    () =>
      data.invitations.filter(
        (item) => getInvitationStatus(item) === 'pending',
      ),
    [data.invitations],
  );

  const expiredInvitations = useMemo(
    () =>
      data.invitations.filter(
        (item) => getInvitationStatus(item) === 'expired',
      ),
    [data.invitations],
  );

  const filteredMembers = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return data.members;

    return data.members.filter(
      (member) =>
        member.name.toLowerCase().includes(query) ||
        member.email.toLowerCase().includes(query) ||
        member.role.toLowerCase().includes(query),
    );
  }, [data.members, search]);

  const filteredInvitations = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return data.invitations;

    return data.invitations.filter((invitation) =>
      `${invitation.email} ${invitation.assistant_role ?? ''}`
        .toLowerCase()
        .includes(query),
    );
  }, [data.invitations, search]);

  function openInviteModal() {
    setError(null);
    setInviteEmail('');
    setInviteRole('Shop Attendant');
    setInvitePermissions(createRolePermissions('Shop Attendant'));
    setInviteOpen(true);
  }

  function changeInviteRole(role: AssistantRole) {
    setInviteRole(role);
    setInvitePermissions(createRolePermissions(role));
  }

  function toggleInvitePermission(
    module: ModuleKey,
    action: PermissionAction,
  ) {
    setInvitePermissions((current) =>
      current.map((permission) =>
        permission.module === module
          ? {
              ...permission,
              [action]: !permission[action],
            }
          : permission,
      ),
    );
  }

  function toggleInviteModuleActions(
    module: ModuleKey,
    enabled: boolean,
  ) {
    setInvitePermissions((current) =>
      current.map((permission) =>
        permission.module === module
          ? {
              ...permission,
              can_view: enabled,
              can_create: enabled,
              can_update: enabled,
              can_delete: enabled,
            }
          : permission,
      ),
    );
  }

  async function sendInvitation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const email = inviteEmail.trim().toLowerCase();

    if (!email) return;

    setSendingInvite(true);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch('/api/team/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          role: inviteRole,
          permissions: normalizePermissions(invitePermissions),
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || 'The invitation could not be sent.');
      }

      setInviteEmail('');
      setInviteOpen(false);
      setNotice(
        `An invitation has been sent to ${email} with the ${inviteRole} role.`,
      );

      await loadTeam(true);
    } catch (inviteError) {
      setError(
        inviteError instanceof Error
          ? inviteError.message
          : 'The invitation could not be sent.',
      );
    } finally {
      setSendingInvite(false);
    }
  }

  function openAssignments(member: TeamMember) {
    setSelectedMember(member);
    setSelectedVaultIds(member.vaults.map((vault) => vault.id));
    setSelectedPermissions(normalizePermissions(member.permissions));
    setAssignmentOpen(true);
  }

  function toggleVault(vaultId: string) {
    setSelectedVaultIds((current) =>
      current.includes(vaultId)
        ? current.filter((id) => id !== vaultId)
        : [...current, vaultId],
    );
  }

  function togglePermission(
    module: ModuleKey,
    action: PermissionAction,
  ) {
    setSelectedPermissions((current) =>
      current.map((permission) =>
        permission.module === module
          ? {
              ...permission,
              [action]: !permission[action],
            }
          : permission,
      ),
    );
  }

  function toggleModuleActions(
    module: ModuleKey,
    enabled: boolean,
  ) {
    setSelectedPermissions((current) =>
      current.map((permission) =>
        permission.module === module
          ? {
              ...permission,
              can_view: enabled,
              can_create: enabled,
              can_update: enabled,
              can_delete: enabled,
            }
          : permission,
      ),
    );
  }

  async function saveAssignments() {
    if (!selectedMember) return;

    setSavingAssignments(true);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch('/api/team/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          member_user_id: selectedMember.user_id,
          cash_vault_ids: selectedVaultIds,
          permissions: selectedPermissions,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message || 'Could not update assistant permissions.',
        );
      }

      setAssignmentOpen(false);
      setSelectedMember(null);
      setNotice(
        'Assistant permissions and Cash Vault access have been updated.',
      );

      await loadTeam(true);
    } catch (assignmentError) {
      setError(
        assignmentError instanceof Error
          ? assignmentError.message
          : 'Could not update assistant permissions.',
      );
    } finally {
      setSavingAssignments(false);
    }
  }

  async function deleteExpiredInvitation(invitation: TeamInvitation) {
    const status = getInvitationStatus(invitation);

    if (status !== 'expired') return;

    const confirmed = window.confirm(
      `Delete the expired invitation for ${invitation.email}? This action cannot be undone.`,
    );

    if (!confirmed) return;

    setDeletingInvitationId(invitation.id);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch('/api/team/invitations', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invitation_id: invitation.id,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message || 'Could not delete the expired invitation.',
        );
      }

      setNotice(
        `The expired invitation for ${invitation.email} has been deleted. You can invite this email again.`,
      );

      await loadTeam(true);
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : 'Could not delete the expired invitation.',
      );
    } finally {
      setDeletingInvitationId(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#f1f1f1] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1600px]">
        <div className="mb-7 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-3 flex items-center gap-2">
              <Users size={15} className="text-emerald-900" />
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-900">
                Business management
              </p>
            </div>

            <h1 className="text-2xl font-semibold tracking-tight text-gray-950 sm:text-3xl">
              Team Management
            </h1>

            <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-500">
              Manage your team, invite assistants, and control which business
              modules and Cash Vaults they can access.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => loadTeam(true)}
              disabled={refreshing || loading}
              className="inline-flex h-11 items-center justify-center gap-2 border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
            >
              <RefreshCw
                size={15}
                className={refreshing ? 'animate-spin' : ''}
              />
              Refresh
            </button>

            <button
              type="button"
              onClick={openInviteModal}
              className="inline-flex h-11 items-center justify-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white transition hover:bg-emerald-800"
            >
              <Plus size={16} />
              Invite assistant
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-5 flex items-start justify-between gap-3 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {notice && (
          <div className="mb-5 flex items-start justify-between gap-3 border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <div className="flex items-center gap-2">
              <Check size={16} />
              <p>{notice}</p>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notice"
            >
              <X size={16} />
            </button>
          </div>
        )}

        <div className="mb-6 flex flex-col gap-4 border border-gray-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center border border-gray-200 bg-[#f8f8f8]">
              <Building2 size={19} className="text-emerald-900" />
            </div>
            <div>
              <p className="text-xs text-gray-500">Your business</p>
              <p className="mt-0.5 text-sm font-semibold text-gray-950">
                {loading
                  ? 'Loading business...'
                  : data.business.name || 'Your business'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start border border-emerald-200 bg-emerald-50 px-3 py-2 sm:self-auto">
            <Crown size={15} className="text-emerald-800" />
            <span className="text-xs font-medium capitalize text-emerald-900">
              {data.plan
                ? data.plan.replace(/_/g, ' ')
                : 'Eligible subscription required'}
            </span>
          </div>
        </div>

        <div className="mb-7 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <MetricCard
            label="Team members"
            value={loading ? '—' : data.members.length}
            description="Assistants with accepted access"
            icon={Users}
          />

          <MetricCard
            label="Pending invitations"
            value={loading ? '—' : pendingInvitations.length}
            description="Invitations awaiting acceptance"
            icon={Mail}
          />

          <MetricCard
            label="Available Cash Vaults"
            value={loading ? '—' : data.vaults.length}
            description="Vaults available for team assignment"
            icon={Wallet}
          />
        </div>

        <div className="mb-7 grid grid-cols-1 gap-4 lg:grid-cols-[1.5fr_1fr]">
          <section className="border border-gray-200 bg-white p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center border border-gray-200 bg-[#f8f8f8]">
                <ShieldCheck size={19} className="text-emerald-900" />
              </div>

              <div>
                <h2 className="text-sm font-semibold text-gray-950">
                  Role-based permissions
                </h2>
                <p className="mt-1 text-sm leading-6 text-gray-500">
                  Choose a role when inviting an assistant. Each role provides
                  a starting permission set that you can customize before
                  sending the invitation.
                </p>
              </div>
            </div>
          </section>

          <section className="border border-gray-200 bg-white p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center border border-gray-200 bg-[#f8f8f8]">
                <LockKeyhole size={18} className="text-emerald-900" />
              </div>

              <div>
                <h2 className="text-sm font-semibold text-gray-950">
                  Owner permissions
                </h2>
                <p className="mt-1 text-sm leading-6 text-gray-500">
                  Only you can manage team membership, subscriptions, business
                  settings, and ownership. Manager access does not include
                  owner-level administration.
                </p>
              </div>
            </div>
          </section>
        </div>

        <section className="border border-gray-200 bg-white">
          <div className="flex flex-col gap-4 border-b border-gray-200 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <h2 className="text-base font-semibold text-gray-950">
                Your team
              </h2>
              <p className="mt-1 text-xs text-gray-500">
                Manage assistants and their access to your business.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="flex h-10 items-center gap-2 border border-gray-200 bg-white px-3">
                <Search size={15} className="text-gray-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search team..."
                  className="w-full bg-transparent text-sm text-gray-800 outline-none placeholder:text-gray-400 sm:w-48"
                />
              </div>

              <div className="flex border border-gray-200 p-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('members')}
                  className={`px-3 py-2 text-xs font-medium transition ${
                    activeTab === 'members'
                      ? 'bg-emerald-900 text-white'
                      : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  Members
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('invitations')}
                  className={`px-3 py-2 text-xs font-medium transition ${
                    activeTab === 'invitations'
                      ? 'bg-emerald-900 text-white'
                      : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  Invitations
                  {pendingInvitations.length > 0 && (
                    <span className="ml-2 rounded-full bg-white/20 px-1.5 py-0.5">
                      {pendingInvitations.length}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="flex min-h-64 items-center justify-center">
              <div className="flex items-center gap-3 text-sm text-gray-500">
                <Loader2 size={18} className="animate-spin text-emerald-900" />
                Loading team information...
              </div>
            </div>
          ) : activeTab === 'members' ? (
            filteredMembers.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left">
                  <thead>
                    <tr className="border-b border-gray-200 bg-[#fafafa]">
                      <th className="px-6 py-3 text-xs font-medium text-gray-500">
                        Team member
                      </th>
                      <th className="px-6 py-3 text-xs font-medium text-gray-500">
                        Role
                      </th>
                      <th className="px-6 py-3 text-xs font-medium text-gray-500">
                        Module access
                      </th>
                      <th className="px-6 py-3 text-xs font-medium text-gray-500">
                        Cash Vaults
                      </th>
                      <th className="px-6 py-3 text-xs font-medium text-gray-500">
                        Joined
                      </th>
                      <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                        Action
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredMembers.map((member) => {
                      const enabledModules = normalizePermissions(
                        member.permissions,
                      ).filter((permission) => permission.can_view).length;

                      return (
                        <tr
                          key={member.id}
                          className="border-b border-gray-100 last:border-0 hover:bg-gray-50/70"
                        >
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-emerald-100 bg-emerald-50 text-xs font-semibold text-emerald-900">
                                {getInitials(member.name || member.email)}
                              </div>
                              <div>
                                <p className="text-sm font-medium text-gray-900">
                                  {member.name || 'Team assistant'}
                                </p>
                                <p className="mt-0.5 text-xs text-gray-500">
                                  {member.email}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="px-6 py-4 text-sm text-gray-600">
                            {member.role || 'Custom'}
                          </td>

                          <td className="px-6 py-4">
                            <span className="text-sm font-medium text-gray-800">
                              {enabledModules} of {MODULES.length}
                            </span>
                            <p className="mt-0.5 text-xs text-gray-400">
                              Modules enabled
                            </p>
                          </td>

                          <td className="px-6 py-4">
                            <div className="flex flex-wrap gap-1.5">
                              {member.vaults?.length ? (
                                member.vaults.map((vault) => (
                                  <span
                                    key={vault.id}
                                    className="border border-gray-200 bg-gray-50 px-2 py-1 text-xs text-gray-600"
                                  >
                                    {vault.name}
                                  </span>
                                ))
                              ) : (
                                <span className="text-xs text-gray-400">
                                  No vault assigned
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-6 py-4 text-xs text-gray-500">
                            {formatDate(member.accepted_at)}
                          </td>

                          <td className="px-6 py-4 text-right">
                            <button
                              type="button"
                              onClick={() => openAssignments(member)}
                              className="inline-flex items-center gap-2 border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-700 transition hover:border-emerald-800 hover:text-emerald-900"
                            >
                              Manage access
                              <ChevronDown size={13} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex min-h-72 flex-col items-center justify-center px-6 py-12 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center border border-gray-200 bg-[#f8f8f8]">
                  <Users size={23} className="text-emerald-900" />
                </div>

                <h3 className="text-sm font-semibold text-gray-900">
                  {search
                    ? 'No matching team members'
                    : 'Build your business team'}
                </h3>

                <p className="mt-2 max-w-sm text-sm leading-6 text-gray-500">
                  {search
                    ? 'Try another name, email address, or role.'
                    : 'Invite an assistant to help manage your business. You can control their module permissions and Cash Vault access.'}
                </p>

                {!search && (
                  <button
                    type="button"
                    onClick={openInviteModal}
                    className="mt-5 inline-flex items-center gap-2 bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-800"
                  >
                    <UserPlus size={15} />
                    Invite your first assistant
                  </button>
                )}
              </div>
            )
          ) : filteredInvitations.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left">
                <thead>
                  <tr className="border-b border-gray-200 bg-[#fafafa]">
                    <th className="px-6 py-3 text-xs font-medium text-gray-500">
                      Email address
                    </th>
                    <th className="px-6 py-3 text-xs font-medium text-gray-500">
                      Assigned role
                    </th>
                    <th className="px-6 py-3 text-xs font-medium text-gray-500">
                      Sent
                    </th>
                    <th className="px-6 py-3 text-xs font-medium text-gray-500">
                      Expires
                    </th>
                    <th className="px-6 py-3 text-xs font-medium text-gray-500">
                      Status
                    </th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                      Action
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {filteredInvitations.map((invitation) => {
                    const status = getInvitationStatus(invitation);
                    const isDeleting =
                      deletingInvitationId === invitation.id;

                    return (
                      <tr
                        key={invitation.id}
                        className="border-b border-gray-100 last:border-0"
                      >
                        <td className="px-6 py-4 text-sm font-medium text-gray-800">
                          {invitation.email}
                        </td>

                        <td className="px-6 py-4 text-sm text-gray-600">
                          {invitation.assistant_role || 'Custom'}
                        </td>

                        <td className="px-6 py-4 text-xs text-gray-500">
                          {formatDate(invitation.created_at)}
                        </td>

                        <td className="px-6 py-4 text-xs text-gray-500">
                          {formatDate(invitation.expires_at)}
                        </td>

                        <td className="px-6 py-4">
                          <StatusBadge status={status} />
                        </td>

                        <td className="px-6 py-4 text-right">
                          {status === 'expired' ? (
                            <button
                              type="button"
                              onClick={() =>
                                deleteExpiredInvitation(invitation)
                              }
                              disabled={isDeleting}
                              className="inline-flex items-center gap-2 border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {isDeleting ? (
                                <Loader2
                                  size={13}
                                  className="animate-spin"
                                />
                              ) : (
                                <Trash2 size={13} />
                              )}
                              {isDeleting ? 'Deleting...' : 'Delete'}
                            </button>
                          ) : (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {expiredInvitations.length > 0 && (
                <div className="border-t border-gray-200 bg-[#fafafa] px-6 py-3">
                  <p className="text-xs leading-5 text-gray-500">
                    Expired invitations can be deleted to clear them from your
                    list. Once deleted, you can invite the same email address
                    again.
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="flex min-h-64 flex-col items-center justify-center px-6 py-12 text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center border border-gray-200 bg-[#f8f8f8]">
                <Mail size={21} className="text-emerald-900" />
              </div>

              <h3 className="text-sm font-semibold text-gray-900">
                No invitations yet
              </h3>

              <p className="mt-2 max-w-sm text-sm leading-6 text-gray-500">
                Invitations you send to new Monietar users will appear here.
              </p>

              <button
                type="button"
                onClick={openInviteModal}
                className="mt-5 inline-flex items-center gap-2 border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                <Plus size={15} />
                Send an invitation
              </button>
            </div>
          )}
        </section>

        <div className="mt-6 flex flex-col gap-2 border-t border-gray-200 pt-5 text-xs text-gray-500 sm:flex-row sm:items-center sm:justify-between">
          <p>Team access is controlled by the business owner.</p>
          <a
            href="/dashboard/help"
            className="inline-flex items-center gap-1.5 text-emerald-900 hover:underline"
          >
            <CircleHelp size={13} />
            Need help with team access?
            <ArrowUpRight size={12} />
          </a>
        </div>
      </div>

      {/* Invite assistant modal */}
      {inviteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-4">
          <div className="flex max-h-[94vh] w-full max-w-4xl flex-col border border-gray-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-900">
                  Team invitation
                </p>
                <h2 className="mt-1 text-lg font-semibold text-gray-950">
                  Invite an assistant
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                disabled={sendingInvite}
                className="flex h-8 w-8 items-center justify-center text-gray-500 hover:bg-gray-100"
                aria-label="Close invitation modal"
              >
                <X size={18} />
              </button>
            </div>

            <form
              onSubmit={sendInvitation}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="overflow-y-auto p-5 sm:p-6">
                <p className="text-sm leading-6 text-gray-500">
                  Invite someone who is new to Monietar. They will create
                  their own account and join your existing business with the
                  role and permissions you configure here.
                </p>

                <label
                  htmlFor="assistant-email"
                  className="mt-6 block text-xs font-medium text-gray-700"
                >
                  Assistant&apos;s email address
                </label>

                <input
                  id="assistant-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={inviteEmail}
                  onChange={(event) => setInviteEmail(event.target.value)}
                  placeholder="name@example.com"
                  className="mt-2 h-11 w-full border border-gray-300 bg-white px-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-emerald-800 focus:ring-1 focus:ring-emerald-800"
                />

                <section className="mt-7">
                  <div className="mb-3">
                    <h3 className="text-sm font-semibold text-gray-950">
                      Choose an assistant role
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-gray-500">
                      Each role starts with suggested permissions. You can
                      customize every permission before sending the invite.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {ROLES.map((role) => {
                      const selected = inviteRole === role;

                      return (
                        <button
                          key={role}
                          type="button"
                          onClick={() => changeInviteRole(role)}
                          className={`border p-3 text-left transition ${
                            selected
                              ? 'border-emerald-800 bg-emerald-50/60'
                              : 'border-gray-200 hover:border-gray-400'
                          }`}
                        >
                          <span className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-gray-900">
                              {role}
                            </span>
                            {selected && (
                              <Check
                                size={15}
                                className="shrink-0 text-emerald-900"
                              />
                            )}
                          </span>
                          <span className="mt-1 block text-xs leading-5 text-gray-500">
                            {getRoleDescription(role)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="mt-7 border-t border-gray-200 pt-6">
                  <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <Settings2
                          size={17}
                          className="text-emerald-900"
                        />
                        <h3 className="text-sm font-semibold text-gray-950">
                          Customize permissions
                        </h3>
                      </div>
                      <p className="mt-1 text-xs leading-5 text-gray-500">
                        These permissions will be applied when the assistant
                        accepts the invitation.
                      </p>
                    </div>

                    <span className="text-xs font-medium text-emerald-900">
                      {inviteRole} preset
                    </span>
                  </div>

                  <PermissionMatrix
                    permissions={invitePermissions}
                    onToggle={toggleInvitePermission}
                    onToggleModule={toggleInviteModuleActions}
                  />

                  <p className="mt-2 text-xs leading-5 text-gray-400">
                    View controls access to module information. Create,
                    Update and Delete control the corresponding actions.
                    Cash Vault access also requires a separate vault
                    assignment after the assistant joins.
                  </p>
                </section>

                <div className="mt-6 border border-emerald-100 bg-emerald-50/50 p-4">
                  <div className="flex items-start gap-2">
                    <ShieldCheck
                      size={17}
                      className="mt-0.5 shrink-0 text-emerald-900"
                    />
                    <div>
                      <p className="text-xs font-semibold text-emerald-950">
                        Owner-level access stays protected
                      </p>
                      <p className="mt-1 text-xs leading-5 text-gray-600">
                        Even a Manager cannot manage subscriptions, business
                        ownership, team invitations, or other owner-level
                        settings. You can change permissions later from
                        Manage access.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-gray-200 bg-white px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
                <button
                  type="button"
                  onClick={() => setInviteOpen(false)}
                  disabled={sendingInvite}
                  className="h-10 border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={sendingInvite || !inviteEmail.trim()}
                  className="inline-flex h-10 items-center justify-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sendingInvite ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      Sending...
                    </>
                  ) : (
                    <>
                      Send invitation
                      <ArrowRight size={15} />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Module permissions and Cash Vault assignment modal */}
      {assignmentOpen && selectedMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-4">
          <div className="flex max-h-[94vh] w-full max-w-4xl flex-col border border-gray-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 sm:px-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-900">
                  Assistant access control
                </p>
                <h2 className="mt-1 text-lg font-semibold text-gray-950">
                  Manage permissions
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  {selectedMember.name || selectedMember.email}
                  {' · '}
                  {selectedMember.role || 'Custom'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setAssignmentOpen(false)}
                disabled={savingAssignments}
                className="flex h-8 w-8 items-center justify-center text-gray-500 hover:bg-gray-100"
                aria-label="Close access modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="overflow-y-auto p-5 sm:p-6">
              <section>
                <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <Settings2
                        size={17}
                        className="text-emerald-900"
                      />
                      <h3 className="text-sm font-semibold text-gray-950">
                        Module permissions
                      </h3>
                    </div>
                    <p className="mt-1 text-xs leading-5 text-gray-500">
                      Choose the actions this assistant can perform in each
                      module.
                    </p>
                  </div>

                  <p className="text-xs text-gray-400">
                    Permissions are independent per module.
                  </p>
                </div>

                <PermissionMatrix
                  permissions={selectedPermissions}
                  onToggle={togglePermission}
                  onToggleModule={toggleModuleActions}
                />

                <p className="mt-2 text-xs leading-5 text-gray-400">
                  View controls access to module information. Create, Update
                  and Delete control the corresponding actions.
                </p>
              </section>

              <section className="mt-8 border-t border-gray-200 pt-6">
                <div className="mb-4">
                  <div className="flex items-center gap-2">
                    <Wallet size={17} className="text-emerald-900" />
                    <h3 className="text-sm font-semibold text-gray-950">
                      Cash Vault assignments
                    </h3>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-gray-500">
                    Separately select the Cash Vaults this assistant is
                    allowed to access.
                  </p>
                </div>

                {data.vaults.length > 0 ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {data.vaults.map((vault) => {
                      const checked = selectedVaultIds.includes(vault.id);

                      return (
                        <label
                          key={vault.id}
                          className={`flex cursor-pointer items-center justify-between border p-4 transition ${
                            checked
                              ? 'border-emerald-800 bg-emerald-50/50'
                              : 'border-gray-200 hover:bg-gray-50'
                          }`}
                        >
                          <span className="flex items-center gap-3">
                            <span className="flex h-9 w-9 items-center justify-center border border-gray-200 bg-white">
                              <Wallet
                                size={17}
                                className="text-emerald-900"
                              />
                            </span>
                            <span>
                              <span className="block text-sm font-medium text-gray-900">
                                {vault.name}
                              </span>
                              <span className="mt-0.5 block text-xs text-gray-500">
                                {vault.currency}
                              </span>
                            </span>
                          </span>

                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleVault(vault.id)}
                            className="h-4 w-4 accent-emerald-900"
                          />
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <div className="border border-gray-200 bg-[#f8f8f8] px-4 py-8 text-center">
                    <Wallet
                      size={22}
                      className="mx-auto text-gray-400"
                    />
                    <p className="mt-3 text-sm font-medium text-gray-800">
                      No Cash Vaults available
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                      Create a Cash Vault before assigning access.
                    </p>
                  </div>
                )}
              </section>

              <div className="mt-6 border border-emerald-100 bg-emerald-50/50 p-4">
                <div className="flex items-start gap-2">
                  <ShieldCheck
                    size={17}
                    className="mt-0.5 shrink-0 text-emerald-900"
                  />
                  <div>
                    <p className="text-xs font-semibold text-emerald-950">
                      Access configuration
                    </p>
                    <p className="mt-1 text-xs leading-5 text-gray-600">
                      {selectedPermissions.filter((item) => item.can_view)
                        .length}{' '}
                      of {MODULES.length} modules have View access, and{' '}
                      {selectedVaultIds.length} Cash Vault
                      {selectedVaultIds.length === 1 ? '' : 's'} assigned.
                      Changes will be saved together.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-gray-200 bg-white px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
              <button
                type="button"
                onClick={() => setAssignmentOpen(false)}
                disabled={savingAssignments}
                className="h-10 border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={saveAssignments}
                disabled={savingAssignments}
                className="inline-flex h-10 items-center justify-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {savingAssignments ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    Save permissions
                    <Check size={15} />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
