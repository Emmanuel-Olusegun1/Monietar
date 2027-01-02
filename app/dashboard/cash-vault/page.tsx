'use client';

import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CalendarDays,
  ChevronDown,
  Clock3,
  LockKeyhole,
  Plus,
  Receipt,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
  Loader2,
  Gauge,
  Layers3,
  Crown,
  Info,
  Check,
  RefreshCw,
  CreditCard,
  Landmark,
  KeyRound,
  Smartphone,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  getDashboardCache,
  isDashboardCacheFresh,
  setDashboardCache,
} from '@/lib/dashboard-data-cache';
import { actionableError } from '@/lib/actionable-error';
import { usePlanAccess } from '@/lib/use-plan-access';
import {
  getUserOfflineSnapshot,
  saveUserOfflineSnapshot,
} from '@/lib/offline/store';

type TransactionType = 'income' | 'expense';
type Currency = 'NGN' | 'XOF';
type PurchaseType = 'vault' | 'capacity';
type PaymentMethod = 'card' | 'bank_transfer';
type AuthorizationType = 'pin' | 'otp' | null;

type Transaction = {
  id: string;
  user_id: string;
  business_id: string | null;
  account_id: string | null;
  cash_vault_id: string | null;
  type: TransactionType;
  amount: number | string;
  category: string;
  description: string | null;
  date: string;
  created_at: string | null;
  status: string | null;
  currency: string | null;
  exchange_rate: number | string | null;
  amount_base: number | string | null;
  reference: string | null;
  notes: string | null;
  is_deleted: boolean | null;
  source: string | null;
};

type CashVault = {
  id: string;
  user_id: string;
  name: string;
  currency: string;
  balance: number | string;
  capacity: number | string;
  capacity_limit: number | string | null;
  is_included: boolean;
  accepts_new_entries: boolean;
  purchase_status: string;
  purchase_amount: number | string;
  created_at: string | null;
  updated_at?: string | null;
  /** Resolved from the owner's business or this member's vault assignment. */
  business_id: string | null;
  /** True only when the signed-in user owns this vault. */
  is_owned_by_user: boolean;
};

type Entitlement = {
  id: string;
  entitlement_key: string;
  quantity: number | string;
  expires_at: string | null;
  metadata?: Record<string, unknown> | null;
};

type Redemption = {
  entitlement_id: string;
  quantity: number | string;
};

type CashVaultPageCache = {
  transactions: Transaction[];
  vaults: CashVault[];
  entitlements: Entitlement[];
  redemptions: Redemption[];
  actorNames: Record<string, string>;
  isBusinessOwner: boolean;
  selectedVaultId: string;
};

type PeriodKey =
  | 'This month'
  | 'Today'
  | 'This week'
  | 'Last month'
  | 'This year'
  | 'All time';

type CustomerDetails = {
  firstName: string;
  lastName: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  countryCode: string;
  phone: string;
};

type CardDetails = {
  number: string;
  expiryMonth: string;
  expiryYear: string;
  cvv: string;
};

type BankTransferDetails = {
  amount: number | string | null;
  bankName: string;
  accountName: string;
  accountNumber: string;
  expiry: string | null;
  instructions: string | null;
};

const periods: PeriodKey[] = [
  'This month',
  'Today',
  'This week',
  'Last month',
  'This year',
  'All time',
];

const BUSINESS_TIME_ZONE = 'Africa/Lagos';
const SUPPORTED_CURRENCIES: Currency[] = ['NGN', 'XOF'];

const STARTER_VAULT_CAPACITY = 100_000;
const ADDITIONAL_VAULT_PRICE = 500;
const CAPACITY_INCREMENT = 10_000;
const CAPACITY_INCREMENT_PRICE = 10;

const INITIAL_CUSTOMER: CustomerDetails = {
  firstName: '',
  lastName: '',
  address: '',
  city: '',
  state: '',
  postalCode: '',
  countryCode: '+234',
  phone: '',
};

const INITIAL_CARD: CardDetails = {
  number: '',
  expiryMonth: '',
  expiryYear: '',
  cvv: '',
};

function isSupportedCurrency(
  value: string | null | undefined
): value is Currency {
  return (
    typeof value === 'string' &&
    SUPPORTED_CURRENCIES.includes(value.toUpperCase() as Currency)
  );
}

function formatCurrency(amount: number, currency = 'NGN') {
  if (currency.toUpperCase() === 'XOF') {
    return `CFA ${Math.round(amount).toLocaleString('en-US')}`;
  }

  return `₦${amount.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function toNumber(value: number | string | null | undefined) {
  if (value === null || value === undefined) return 0;

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getLagosDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-NG', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  return {
    year: Number(parts.find((part) => part.type === 'year')?.value),
    month: Number(parts.find((part) => part.type === 'month')?.value),
    day: Number(parts.find((part) => part.type === 'day')?.value),
  };
}

function getLagosDateString(date = new Date()) {
  const { year, month, day } = getLagosDateParts(date);

  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseDateOnly(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function formatDateOnly(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function getLagosCalendarDate() {
  const { year, month, day } = getLagosDateParts();
  return new Date(year, month - 1, day);
}

function startOfWeek(date: Date) {
  const result = new Date(date);
  const day = result.getDay();
  result.setDate(day === 0 ? result.getDate() - 6 : result.getDate() + 1 - day);
  return result;
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function getPeriodRange(period: PeriodKey) {
  const now = getLagosCalendarDate();
  const today = formatDateOnly(now);

  switch (period) {
    case 'Today':
      return { start: today, end: today };

    case 'This week':
      return { start: formatDateOnly(startOfWeek(now)), end: today };

    case 'This month':
      return { start: formatDateOnly(startOfMonth(now)), end: today };

    case 'Last month': {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);

      return {
        start: formatDateOnly(start),
        end: formatDateOnly(end),
      };
    }

    case 'This year':
      return { start: `${now.getFullYear()}-01-01`, end: today };

    case 'All time':
      return { start: null, end: null };
  }
}

function isCompletedTransaction(transaction: Transaction) {
  return (
    transaction.status === 'completed' &&
    transaction.is_deleted !== true &&
    isSupportedCurrency(transaction.currency)
  );
}

function getIncome(transactions: Transaction[]) {
  return transactions
    .filter((transaction) => transaction.type === 'income')
    .reduce(
      (total, transaction) =>
        total + toNumber(transaction.amount_base ?? transaction.amount),
      0
    );
}

function getExpenses(transactions: Transaction[]) {
  return transactions
    .filter((transaction) => transaction.type === 'expense')
    .reduce(
      (total, transaction) =>
        total + toNumber(transaction.amount_base ?? transaction.amount),
      0
    );
}

function formatTransactionDate(transaction: Transaction) {
  return new Intl.DateTimeFormat('en-NG', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parseDateOnly(transaction.date));
}

function formatTransactionTime(transaction: Transaction) {
  if (!transaction.created_at) return 'Recorded manually';

  return new Intl.DateTimeFormat('en-NG', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: BUSINESS_TIME_ZONE,
  }).format(new Date(transaction.created_at));
}

function getPlanLabel(plan: string | null | undefined) {
  if (plan === 'growing_merchant') return 'Growing Merchant';
  if (plan === 'borderless_pro') return 'Borderless Pro';
  return 'Starter';
}

function generatePaymentNonce(length = 12) {
  const characters =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

  const randomValues = crypto.getRandomValues(new Uint8Array(length));

  return Array.from(
    randomValues,
    (value) => characters[value % characters.length]
  ).join('');
}

function arrayBufferToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';

  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });

  return btoa(binary);
}

async function encryptPaymentValue(value: string, nonce: string) {
  const encryptionKey = process.env.NEXT_PUBLIC_FLUTTERWAVE_ENCRYPTION_KEY;

  if (!encryptionKey) {
    throw new Error(
      'Payment encryption is not configured. Please contact support.'
    );
  }

  const keyBytes = Uint8Array.from(
    atob(encryptionKey),
    (character) => character.charCodeAt(0)
  );

  if (keyBytes.length !== 32) {
    throw new Error('The payment encryption key must contain 32 bytes.');
  }

  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: new TextEncoder().encode(nonce),
    },
    key,
    new TextEncoder().encode(value)
  );

  return arrayBufferToBase64(encrypted);
}


function getActionType(payment: any): string {
  // Flutterwave's V4 responses do not always place the next challenge at the
  // same depth. In particular, after a PIN submission the OTP challenge may
  // be nested under data, payment, nextAction, authorization, or authorize.
  // Search the complete response tree for an explicit PIN/OTP challenge
  // before considering the outer generic "authorize" action.
  const visited = new Set<any>();
  const challengeTypes: string[] = [];

  function scan(value: any, depth = 0) {
    if (!value || typeof value !== 'object' || depth > 10 || visited.has(value)) {
      return;
    }

    visited.add(value);

    if (Array.isArray(value)) {
      value.forEach((item) => scan(item, depth + 1));
      return;
    }

    for (const [key, nested] of Object.entries(value)) {
      if (
        typeof nested === 'string' &&
        ['type', 'action', 'authorization_type', 'authorizationType', 'next_action_type', 'nextActionType'].includes(key)
      ) {
        const normalized = nested.toLowerCase().replace(/[\s-]+/g, '_');
        if (normalized.includes('requires_otp') || normalized === 'otp') {
          challengeTypes.push('otp');
        } else if (normalized.includes('requires_pin') || normalized === 'pin') {
          challengeTypes.push('pin');
        }
      }

      if (nested && typeof nested === 'object') {
        scan(nested, depth + 1);
      }
    }
  }

  scan(payment);

  // OTP is checked first because it is commonly the next challenge after PIN.
  if (challengeTypes.includes('otp')) return 'otp';
  if (challengeTypes.includes('pin')) return 'pin';

  const candidates = [
    payment?.nextAction?.authorization?.type,
    payment?.next_action?.authorization?.type,
    payment?.nextAction?.authorize?.type,
    payment?.next_action?.authorize?.type,
    payment?.authorize?.authorization?.type,
    payment?.authorize?.type,
    payment?.authorization?.type,
    payment?.authorization?.action,
    payment?.nextAction?.type,
    payment?.nextAction?.action,
    payment?.next_action?.type,
    payment?.next_action?.action,
    payment?.type,
    payment?.action,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.toLowerCase().replace(/[\s-]+/g, '_');
    }
  }

  return '';
}

function getBankTransferDetails(payment: any) {
  const candidates = [
    payment?.bankTransfer,
    payment?.bank_transfer,
    payment?.nextAction?.bankTransfer,
    payment?.nextAction?.bank_transfer,
    payment?.next_action?.bankTransfer,
    payment?.next_action?.bank_transfer,
    payment?.paymentInstruction,
    payment?.payment_instruction,
    payment?.additional_details,
    payment?.additionalDetails,
    payment,
  ];

  const details = candidates.find(
    (candidate) => candidate && typeof candidate === 'object' && !Array.isArray(candidate)
  );

  if (!details) return null;

  const nestedDetails =
    details.additional_details ?? details.additionalDetails ?? null;

  // Flutterwave may return the virtual-account fields inside
  // additional_details rather than at the top level.
  return {
    ...(nestedDetails && typeof nestedDetails === 'object'
      ? nestedDetails
      : {}),
    ...details,
  };
}

function getVerifiedStatus(result: any) {
  const data = result?.data ?? result;
  const payment = result?.payment ?? data?.payment ?? data;
  const paymentStatus = String(
    payment?.status ?? payment?.payment_status ?? ''
  ).toLowerCase();

  // The verification API uses British spelling: `fulfilment`.
  // Accept both spellings for compatibility, but clearing the bank details
  // depends on confirmed payment status, not on fulfilment finishing later.
  const verified = result?.verified === true || data?.verified === true;

  return verified && paymentStatus === 'succeeded';
}

function isFulfilmentComplete(result: any) {
  const data = result?.data ?? result;
  const payment = result?.payment ?? data?.payment ?? data;
  const fulfilment =
    result?.fulfilment ??
    result?.fulfillment ??
    data?.fulfilment ??
    data?.fulfillment ??
    payment?.fulfilment ??
    payment?.fulfillment ??
    null;

  return String(fulfilment?.status ?? '').toLowerCase() === 'completed';
}

function VaultMetric({
  label,
  value,
  detail,
  icon: Icon,
  positive,
}: {
  label: string;
  value: string;
  detail: string;
  icon: typeof Wallet;
  positive?: boolean;
}) {
  return (
    <div className="border border-gray-200 bg-white p-5">
      <div className="mb-5 flex items-start justify-between">
        <div className="flex h-10 w-10 items-center justify-center border border-gray-200 bg-[#f8f8f8]">
          <Icon size={18} strokeWidth={1.7} className="text-emerald-900" />
        </div>

        {positive !== undefined && (
          <span
            className={`flex items-center gap-1 text-xs font-medium ${
              positive ? 'text-emerald-800' : 'text-red-700'
            }`}
          >
            {positive ? (
              <ArrowUpRight size={13} />
            ) : (
              <ArrowDownRight size={13} />
            )}
            {positive ? 'Money in' : 'Money out'}
          </span>
        )}
      </div>

      <p className="text-sm text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-gray-950">
        {value}
      </p>
      <p className="mt-2 text-xs text-gray-500">{detail}</p>
    </div>
  );
}

function MovementRow({
  transaction,
  currentUserId,
  actorNames,
}: {
  transaction: Transaction;
  currentUserId: string;
  actorNames: Record<string, string>;
}) {
  const isIncome = transaction.type === 'income';
  const recorderName =
    transaction.user_id === currentUserId
      ? 'you'
      : actorNames[transaction.user_id] || 'Unknown team member';

  return (
    <div className="flex min-w-0 items-start justify-between gap-2 border-b border-gray-100 py-4 last:border-b-0 sm:gap-4">
      <div className="flex min-w-0 flex-1 items-start gap-2 sm:gap-3">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center border ${
            isIncome
              ? 'border-emerald-200 bg-emerald-50'
              : 'border-red-200 bg-red-50'
          }`}
        >
          {isIncome ? (
            <ArrowDownRight size={16} className="text-emerald-800" />
          ) : (
            <ArrowUpRight size={16} className="text-red-700" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-gray-900">
            {transaction.description || transaction.category}
          </p>
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-4 text-gray-500">
            <span>{transaction.category}</span>
            <span>•</span>
            <span>{formatTransactionDate(transaction)}</span>
            <span>•</span>
            <span className="max-w-full break-words" title={recorderName}>
              {transaction.user_id === currentUserId
                ? 'Recorded by you'
                : `Recorded by ${recorderName}`}
            </span>
          </div>
        </div>
      </div>

      <div className="min-w-0 max-w-[42%] shrink text-right">
        <p
          className={`break-all text-xs font-semibold sm:text-sm ${
            isIncome ? 'text-emerald-800' : 'text-red-700'
          }`}
        >
          {isIncome ? '+' : '-'}
          {formatCurrency(
            toNumber(transaction.amount),
            transaction.currency || 'NGN'
          )}
        </p>
        <p className="mt-1 break-words text-[10px] text-gray-400">
          {formatTransactionTime(transaction)}
        </p>
      </div>
    </div>
  );
}

export default function CashVaultPage() {
  const supabase = useMemo(() => createClient(), []);
  const { subscription } = usePlanAccess();

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [vaults, setVaults] = useState<CashVault[]>([]);
  const [entitlements, setEntitlements] = useState<Entitlement[]>([]);
  const [redemptions, setRedemptions] = useState<Redemption[]>([]);
  const [currentUserId, setCurrentUserId] = useState('');
  const [actorNames, setActorNames] = useState<Record<string, string>>({});
  const [isBusinessOwner, setIsBusinessOwner] = useState(false);

  const [selectedVaultId, setSelectedVaultId] = useState('');
  const [selectedPeriod, setSelectedPeriod] =
    useState<PeriodKey>('This month');

  const [periodOpen, setPeriodOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [purchaseNotice, setPurchaseNotice] = useState<string | null>(null);

  const [cashModalOpen, setCashModalOpen] = useState(false);
  const [cashType, setCashType] = useState<TransactionType>('income');
  const [cashAmount, setCashAmount] = useState('');
  const [cashDescription, setCashDescription] = useState('');
  const [cashDate, setCashDate] = useState(getLagosDateString());

  const [vaultModalOpen, setVaultModalOpen] = useState(false);
  const [vaultCurrency, setVaultCurrency] = useState<Currency>('NGN');
  const [vaultName, setVaultName] = useState('');

  const [capacitySteps, setCapacitySteps] = useState(1);
  const [additionalVaultQuantity, setAdditionalVaultQuantity] = useState(1);
  const [purchaseType, setPurchaseType] = useState<PurchaseType | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [customer, setCustomer] =
    useState<CustomerDetails>(INITIAL_CUSTOMER);

  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>('bank_transfer');

  const [card, setCard] = useState<CardDetails>(INITIAL_CARD);
  const [authorizationType, setAuthorizationType] =
    useState<AuthorizationType>(null);
  const [pin, setPin] = useState('');
  const [otp, setOtp] = useState('');

  const [pendingPaymentReference, setPendingPaymentReference] =
    useState<string | null>(null);

  const [paymentDetails, setPaymentDetails] =
    useState<BankTransferDetails | null>(null);
  const [bankTransferReady, setBankTransferReady] = useState(false);

  const restoreCachedData = (
    userId: string,
    snapshot: CashVaultPageCache,
  ) => {
    setCurrentUserId(userId);
    setActorNames(snapshot.actorNames);
    setIsBusinessOwner(snapshot.isBusinessOwner);
    setTransactions(snapshot.transactions);
    setVaults(snapshot.vaults);
    setEntitlements(snapshot.entitlements);
    setRedemptions(snapshot.redemptions);
    setSelectedVaultId((current) =>
      current && snapshot.vaults.some((vault) => vault.id === current)
        ? current
        : snapshot.selectedVaultId,
    );
    setLoading(false);
  };

  const refreshData = async (userId: string, forceRefresh = true) => {
    const cacheKey = `cash-vault:${userId}`;
    const cached = getDashboardCache<CashVaultPageCache>(cacheKey);
    if (cached) {
      restoreCachedData(userId, cached.value);

      if (!forceRefresh && isDashboardCacheFresh(cached)) return;
    } else {
      try {
        const snapshot = await getUserOfflineSnapshot<CashVaultPageCache>(
          userId,
          'cash-vault-page',
        );
        if (snapshot) restoreCachedData(userId, snapshot);
      } catch (cacheError) {
        console.error('Could not restore saved Cash Vault data:', cacheError);
      }
    }

    const { error: planSyncError } = await supabase.rpc(
      'sync_my_cash_vault_plan',
    );
    if (planSyncError) throw planSyncError;

    const [vaultResult, businessResult, accessResult] = await Promise.all([
      supabase
        .from('cash_vaults')
        .select(`
          id,
          user_id,
          name,
          currency,
          balance,
          capacity,
          capacity_limit,
          is_included,
          accepts_new_entries,
          purchase_status,
          purchase_amount,
          created_at,
          updated_at
        `)
        .in('currency', SUPPORTED_CURRENCIES)
        .order('created_at', { ascending: true }),
      supabase
        .from('businesses')
        .select('id, owner_id')
        .eq('owner_id', userId),
      supabase
        .from('cash_vault_access')
        .select('business_id, cash_vault_id')
        .eq('member_user_id', userId),
    ]);

    const initialError = vaultResult.error || businessResult.error || accessResult.error;
    if (initialError) throw initialError;

    const ownedBusinesses = businessResult.data ?? [];
    const assignments = accessResult.data ?? [];
    const ownedVaults = (vaultResult.data ?? []).filter(
      (vault: any) => vault.user_id === userId
    );
    const ownedBusinessId = ownedBusinesses.length === 1
      ? ownedBusinesses[0].id
      : null;
    const assignmentByVault = new Map<string, string>();

    for (const assignment of assignments) {
      if (!assignmentByVault.has(assignment.cash_vault_id)) {
        assignmentByVault.set(assignment.cash_vault_id, assignment.business_id);
      }
    }

    const mappedVaults = (vaultResult.data ?? []).map((vault: any) => {
      const isOwned = vault.user_id === userId;
      return {
        ...vault,
        is_owned_by_user: isOwned,
        business_id: isOwned
          ? ownedBusinessId
          : assignmentByVault.get(vault.id) ?? null,
      } as CashVault;
    });

    const visibleVaultIds = mappedVaults.map((vault) => vault.id);
    const transactionSelect = `
      id,
      user_id,
      business_id,
      account_id,
      cash_vault_id,
      type,
      amount,
      category,
      description,
      date,
      created_at,
      status,
      currency,
      exchange_rate,
      amount_base,
      reference,
      notes,
      is_deleted,
      source
    `;

    let vaultTransactions: Transaction[] = [];
    if (visibleVaultIds.length > 0) {
      const { data, error } = await supabase
        .from('transactions')
        .select(transactionSelect)
        .in('cash_vault_id', visibleVaultIds)
        .eq('status', 'completed')
        .eq('is_deleted', false)
        .eq('source', 'manual')
        .in('currency', SUPPORTED_CURRENCIES)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw error;
      vaultTransactions = (data ?? []) as Transaction[];
    }

    // Older owner-created Cash Vault movements may not have a cash_vault_id.
    // Keep the existing oldest-matching-currency fallback for owners only.
    let legacyTransactions: Transaction[] = [];
    if (ownedVaults.length > 0) {
      const { data, error } = await supabase
        .from('transactions')
        .select(transactionSelect)
        .eq('user_id', userId)
        .is('cash_vault_id', null)
        .eq('status', 'completed')
        .eq('is_deleted', false)
        .or('category.eq.Cash Vault,reference.like.REV-%,reference.like.CORR-%')
        .eq('source', 'manual')
        .in('currency', SUPPORTED_CURRENCIES)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw error;
      legacyTransactions = (data ?? []) as Transaction[];
    }

    const transactionMap = new Map<string, Transaction>();
    for (const transaction of [...vaultTransactions, ...legacyTransactions]) {
      transactionMap.set(transaction.id, transaction);
    }
    const mergedTransactions = [...transactionMap.values()].sort((a, b) => {
      const dateOrder = b.date.localeCompare(a.date);
      if (dateOrder !== 0) return dateOrder;
      return (b.created_at ?? '').localeCompare(a.created_at ?? '');
    });

    let resolvedActorNames: Record<string, string> = {};
    const hasOtherActors = mergedTransactions.some(
      (transaction) => transaction.user_id !== userId,
    );
    if (hasOtherActors && ownedBusinesses.length > 0) {
      try {
        const response = await fetch('/api/team', { cache: 'no-store' });
        const result = (await response.json()) as {
          actors?: Array<{ user_id?: unknown; name?: unknown }>;
          message?: string;
        };

        if (!response.ok || !Array.isArray(result.actors)) {
          throw new Error(
            result.message || 'Could not resolve transaction recorders.',
          );
        }

        resolvedActorNames = Object.fromEntries(
          result.actors
            .filter(
              (
                actor,
              ): actor is { user_id: string; name: string } =>
                typeof actor.user_id === 'string' &&
                typeof actor.name === 'string',
            )
            .map((actor) => [
              actor.user_id,
              actor.name.trim() || 'Unknown team member',
            ]),
        );
      } catch (actorError) {
        console.error(
          '[Cash Vault] Transaction recorder lookup failed:',
          actorError,
        );
      }
    }

    const [entitlementResult, redemptionResult] = await Promise.all([
        supabase
          .from('user_entitlements')
            .select('id, entitlement_key, quantity, expires_at, metadata')
          .eq('user_id', userId)
          .in('entitlement_key', [
            'additional_cash_vaults',
            'cash_vault_capacity_units',
          ]),
        supabase
          .from('cash_vault_entitlement_redemptions')
          .select('entitlement_id, quantity')
          .eq('user_id', userId),
      ]);

    const secondaryError =
      entitlementResult.error || redemptionResult.error;
    if (secondaryError) throw secondaryError;

    setCurrentUserId(userId);
    setActorNames(resolvedActorNames);
    setIsBusinessOwner(ownedBusinesses.length > 0 || ownedVaults.length > 0);
    setTransactions(mergedTransactions);
    setVaults(mappedVaults);
    setEntitlements((entitlementResult.data ?? []) as Entitlement[]);
    setRedemptions((redemptionResult.data ?? []) as Redemption[]);

    const resolvedSelectedVaultId =
      selectedVaultId && mappedVaults.some((vault) => vault.id === selectedVaultId)
        ? selectedVaultId
        : mappedVaults[0]?.id ?? '';
    setSelectedVaultId(resolvedSelectedVaultId);
    const snapshot: CashVaultPageCache = {
      transactions: mergedTransactions,
      vaults: mappedVaults,
      entitlements: (entitlementResult.data ?? []) as Entitlement[],
      redemptions: (redemptionResult.data ?? []) as Redemption[],
      actorNames: resolvedActorNames,
      isBusinessOwner: ownedBusinesses.length > 0 || ownedVaults.length > 0,
      selectedVaultId: resolvedSelectedVaultId,
    };
    setDashboardCache<CashVaultPageCache>(cacheKey, snapshot);
    void saveUserOfflineSnapshot(userId, 'cash-vault-page', snapshot).catch(
      (cacheError) => {
        console.error('Could not save Cash Vault data for fast startup:', cacheError);
      },
    );
  };

  useEffect(() => {
    let mounted = true;

    async function loadData() {
      setLoading(true);
      setError(null);

      const {
        data: { session },
        error: authError,
      } = await supabase.auth.getSession();
      const user = session?.user ?? null;

      if (authError || !user) {
        if (mounted) {
          setError(
            authError
              ? 'We could not verify your account.'
              : 'You need to be signed in to view your Cash Vault.'
          );
          setLoading(false);
        }
        return;
      }

      try {
        await refreshData(user.id, false);
      } catch (loadError) {
        console.error('Cash Vault load error:', loadError);
        if (mounted) {
          setError(actionableError(loadError, 'We could not load your Cash Vault data.'));
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadData();

    return () => {
      mounted = false;
    };
  }, [supabase]);

  const activeVault =
    vaults.find((vault) => vault.id === selectedVaultId) ?? null;

  const activeVaultIsOwned = activeVault?.is_owned_by_user === true;

  const activeCurrency: Currency = isSupportedCurrency(activeVault?.currency)
    ? activeVault.currency
    : 'NGN';

  const currentBalance = toNumber(activeVault?.balance);

  const planName = getPlanLabel(subscription?.plan);
  const currentPlan = subscription?.plan ?? 'retail_starter';
  const isRetailStarter = currentPlan === 'retail_starter';
  const ownedVaults = vaults.filter((vault) => vault.is_owned_by_user);
  const includedVaultLimit =
    currentPlan === 'borderless_pro'
      ? 3
      : currentPlan === 'growing_merchant'
        ? 2
        : 1;
  const includedVaultCount = ownedVaults.filter(
    (vault) => vault.is_included,
  ).length;
  const hasIncludedVaultSlotAvailable =
    includedVaultCount < includedVaultLimit;
  const canAddVault =
    hasIncludedVaultSlotAvailable ||
    !isRetailStarter ||
    ownedVaults.length < 3;
  const activeVaultAcceptsNewEntries =
    activeVault?.accepts_new_entries !== false;

  const activeVaultCapacity =
    activeVault?.capacity_limit === null
      ? null
      : toNumber(activeVault?.capacity_limit ?? STARTER_VAULT_CAPACITY);

  const hasUnlimitedCapacity = activeVaultCapacity === null;

  const capacityUsedPercentage =
    hasUnlimitedCapacity || !activeVaultCapacity || activeVaultCapacity <= 0
      ? 0
      : Math.min((currentBalance / activeVaultCapacity) * 100, 100);

  const remainingCapacity = hasUnlimitedCapacity
    ? null
    : Math.max((activeVaultCapacity ?? 0) - currentBalance, 0);

  const redeemedByEntitlement = useMemo(() => {
    const totals = new Map<string, number>();

    for (const redemption of redemptions) {
      totals.set(
        redemption.entitlement_id,
        (totals.get(redemption.entitlement_id) ?? 0) +
          toNumber(redemption.quantity)
      );
    }

    return totals;
  }, [redemptions]);

  const availableEntitlementQuantity = (
    key: string,
    cashVaultId?: string | null,
  ) => {
    return entitlements
      .filter(
        (entitlement) =>
          entitlement.entitlement_key === key &&
          (!entitlement.expires_at ||
            new Date(entitlement.expires_at).getTime() > Date.now()) &&
          (key !== 'cash_vault_capacity_units' ||
            !cashVaultId ||
            typeof entitlement.metadata?.cash_vault_id !== 'string' ||
            entitlement.metadata.cash_vault_id === cashVaultId)
      )
      .reduce((total, entitlement) => {
        const used = redeemedByEntitlement.get(entitlement.id) ?? 0;

        return total + Math.max(toNumber(entitlement.quantity) - used, 0);
      }, 0);
  };

  const availableAdditionalVaults = Math.floor(
    availableEntitlementQuantity('additional_cash_vaults')
  );

  const availableCapacityUnits = availableEntitlementQuantity(
    'cash_vault_capacity_units',
    activeVault?.id,
  );

  const capacityStepsAvailable = Math.floor(
    availableCapacityUnits / CAPACITY_INCREMENT
  );
  const retailCapacityHeadroom = isRetailStarter
    ? Math.max(300_000 - (activeVaultCapacity ?? STARTER_VAULT_CAPACITY), 0)
    : 0;
  const capacityUnitsAllowedByPlan = isRetailStarter
    ? Math.max(
        Math.min(availableCapacityUnits, retailCapacityHeadroom),
        retailCapacityHeadroom - availableCapacityUnits,
        0,
      )
    : currentPlan === 'growing_merchant'
      ? availableCapacityUnits
      : 0;
  const capacityStepsAllowed = Math.floor(
    capacityUnitsAllowedByPlan / CAPACITY_INCREMENT,
  );

  const capacityUpgradeAmount = capacitySteps * CAPACITY_INCREMENT;
  const capacityUpgradePrice = capacitySteps * CAPACITY_INCREMENT_PRICE;
  const additionalVaultPrice =
    additionalVaultQuantity * ADDITIONAL_VAULT_PRICE;

  const belongsToActiveVault = (transaction: Transaction) => {
    if (!activeVault) return false;

    if (transaction.cash_vault_id) {
      return transaction.cash_vault_id === activeVault.id;
    }

    const oldestMatchingVault = vaults.find(
      (vault) => vault.currency.toUpperCase() === activeCurrency
    );

    return (
      transaction.currency?.toUpperCase() === activeCurrency &&
      oldestMatchingVault?.id === activeVault.id
    );
  };

  const periodTransactions = useMemo(() => {
    const { start, end } = getPeriodRange(selectedPeriod);

    return transactions.filter((transaction) => {
      if (!isCompletedTransaction(transaction)) return false;
      if (!belongsToActiveVault(transaction)) return false;

      if (start && transaction.date < start) return false;
      if (end && transaction.date > end) return false;

      return true;
    });
  }, [transactions, selectedPeriod, activeVault, activeCurrency, vaults]);

  const totalMoneyIn = useMemo(
    () => getIncome(periodTransactions),
    [periodTransactions]
  );

  const totalMoneyOut = useMemo(
    () => getExpenses(periodTransactions),
    [periodTransactions]
  );

  const netMovement = totalMoneyIn - totalMoneyOut;

  const recentTransactions = useMemo(
    () =>
      transactions
        .filter(
          (transaction) =>
            isCompletedTransaction(transaction) &&
            belongsToActiveVault(transaction)
        )
        .slice(0, 8),
    [transactions, activeVault, activeCurrency, vaults]
  );

  const lastActivity = recentTransactions[0] ?? null;

  function openCashModal(type: TransactionType) {
    if (type === 'income' && !activeVaultAcceptsNewEntries) {
      setError(
        'This Cash Vault cannot accept new money on your current plan. Choose an eligible vault or upgrade your plan.',
      );
      return;
    }

    setCashType(type);
    setCashAmount('');
    setCashDescription('');
    setCashDate(getLagosDateString());
    setError(null);
    setCashModalOpen(true);
  }

  async function recordCash() {
    const amount = Number(cashAmount);
    const description = cashDescription.trim();

    if (!activeVault) {
      setError('Select an assigned Cash Vault before recording a cash movement.');
      return;
    }

    if (cashType === 'income' && !activeVaultAcceptsNewEntries) {
      setError(
        'This Cash Vault cannot accept new money on your current plan. Choose an eligible vault or upgrade your plan.',
      );
      return;
    }

    if (!activeVault.business_id) {
      setError('This Cash Vault is not linked to a business. Ask the business owner to contact support.');
      return;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Enter a valid amount.');
      return;
    }

    if (Math.round(amount * 100) !== amount * 100) {
      setError('Amount cannot have more than two decimal places.');
      return;
    }

    if (!description || !cashDate) {
      setError('Enter a description and select a date.');
      return;
    }

    if (cashType === 'expense' && amount > currentBalance) {
      setError('You cannot spend more cash than you currently have.');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const { data, error: movementError } = await supabase.rpc(
        'record_cash_vault_movement',
        {
          p_business_id: activeVault.business_id,
          p_cash_vault_id: activeVault.id,
          p_type: cashType,
          p_amount: amount,
          p_description: description,
          p_date: cashDate,
        }
      );

      if (movementError) throw movementError;

      if (!data?.success || !data.transaction || !data.vault) {
        throw new Error('The cash movement could not be completed.');
      }

      const savedTransaction = data.transaction as Transaction;
      const updatedTransactions = [
        savedTransaction,
        ...transactions.filter(
          (transaction) => transaction.id !== savedTransaction.id,
        ),
      ];
      const updatedVaults = vaults.map((vault) =>
        vault.id === activeVault.id
          ? {
              ...vault,
              ...(data.vault as Partial<CashVault>),
              business_id: vault.business_id,
              is_owned_by_user: vault.is_owned_by_user,
            }
          : vault,
      );
      setTransactions(updatedTransactions);
      setVaults(updatedVaults);

      if (currentUserId) {
        const nextSnapshot: CashVaultPageCache = {
          transactions: updatedTransactions,
          vaults: updatedVaults,
          entitlements,
          redemptions,
          actorNames,
          isBusinessOwner,
          selectedVaultId,
        };
        setDashboardCache(`cash-vault:${currentUserId}`, nextSnapshot);
        void saveUserOfflineSnapshot(
          currentUserId,
          'cash-vault-page',
          nextSnapshot,
        ).catch((cacheError) => {
          console.error('Could not save updated Cash Vault data:', cacheError);
        });
      }

      setCashModalOpen(false);
      setCashAmount('');
      setCashDescription('');
    } catch (movementError) {
      console.error('Cash Vault movement failed:', movementError);
      setError(actionableError(movementError, 'We could not save this cash movement.'));
    } finally {
      setSaving(false);
    }
  }

  async function createVault() {
    if (!isBusinessOwner) {
      setError('Only the business owner can create Cash Vaults.');
      return;
    }

    if (!SUPPORTED_CURRENCIES.includes(vaultCurrency)) {
      setError('Only NGN and XOF Cash Vaults are supported.');
      return;
    }

    if (
      !hasIncludedVaultSlotAvailable &&
      isRetailStarter &&
      ownedVaults.length >= 3
    ) {
      setError(
        'Retail Starter supports up to three Cash Vaults. Upgrade your plan to create more.',
      );
      return;
    }

    if (
      !hasIncludedVaultSlotAvailable &&
      availableAdditionalVaults < 1
    ) {
      setError(
        'You do not have an unused additional Cash Vault entitlement. Complete a purchase first.'
      );
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const { data, error: createError } = await supabase.rpc(
        'create_cash_vault',
        {
          p_name:
            vaultName.trim() ||
            (ownedVaults.length === 0
              ? 'Main Cash Vault'
              : 'Additional Cash Vault'),
          p_currency: vaultCurrency,
        }
      );

      if (createError) throw createError;

      if (!data?.success || !data.vault) {
        throw new Error('Cash Vault creation was not completed.');
      }

      const newVault = data.vault as CashVault;

      setVaults((current) => [...current, newVault]);
      setSelectedVaultId(newVault.id);
      setVaultModalOpen(false);
      setVaultName('');

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) await refreshData(user.id);
    } catch (createError) {
      console.error('Cash Vault creation failed:', createError);
      setError(actionableError(createError, 'We could not create your Cash Vault.'));
    } finally {
      setSaving(false);
    }
  }

  async function applyPurchasedCapacity() {
    if (!activeVault || !activeVaultIsOwned) {
      setError('Only the business owner can change Cash Vault capacity.');
      return;
    }

    const units = capacitySteps * CAPACITY_INCREMENT;

    if (units > availableCapacityUnits) {
      setError('You do not have enough unused capacity entitlement.');
      return;
    }

    if (units > capacityUnitsAllowedByPlan) {
      setError(
        isRetailStarter
          ? 'Retail Starter Cash Vaults can hold up to 300,000 units.'
          : 'Your current plan does not allow additional Cash Vault capacity.',
      );
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const { data, error: capacityError } = await supabase.rpc(
        'apply_cash_vault_capacity',
        {
          p_cash_vault_id: activeVault.id,
          p_capacity_units: units,
        }
      );

      if (capacityError) throw capacityError;

      if (!data?.success || !data.vault) {
        throw new Error('The capacity upgrade could not be applied.');
      }

      setVaults((current) =>
        current.map((vault) =>
          vault.id === activeVault.id
            ? {
                ...vault,
                ...(data.vault as Partial<CashVault>),
                business_id: vault.business_id,
                is_owned_by_user: vault.is_owned_by_user,
              }
            : vault
        )
      );

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) await refreshData(user.id);

      setPurchaseNotice(
        `${formatCurrency(units, activeCurrency)} of additional capacity has been applied to ${activeVault.name}.`
      );
      setPurchaseType(null);
    } catch (capacityError) {
      console.error('Capacity redemption failed:', capacityError);
      setError(actionableError(capacityError, 'We could not apply the capacity upgrade.'));
    } finally {
      setSaving(false);
    }
  }

  function reviewPurchase(type: PurchaseType) {
    if (!activeVaultIsOwned) {
      setError('Only the business owner can purchase Cash Vault features.');
      return;
    }
    if (type === 'vault' && isRetailStarter && ownedVaults.length >= 3) {
      setError(
        'Retail Starter supports up to three Cash Vaults. Upgrade your plan to create more.',
      );
      return;
    }
    if (type === 'capacity') {
      if (capacityStepsAllowed < 1) {
        setError(
          isRetailStarter
            ? 'This Cash Vault is already at the 300,000-unit Retail Starter limit.'
            : 'Your plan already includes its capacity limit, and no purchased capacity is available to apply.',
        );
        return;
      }
      setCapacitySteps((current) =>
        Math.min(Math.max(current, 1), capacityStepsAllowed),
      );
    }
    setError(null);
    setPurchaseNotice(null);
    setPurchaseType(type);
  }

  function resetPaymentState() {
    setPaymentDetails(null);
    setPendingPaymentReference(null);
    setBankTransferReady(false);
    setAuthorizationType(null);
    setPin('');
    setOtp('');
    setCard(INITIAL_CARD);
  }

  function closePurchaseReview() {
    if (saving) return;
    setPurchaseType(null);
    setCheckoutOpen(false);
    resetPaymentState();
  }

  function getPurchasePayload() {
    if (!purchaseType) {
      throw new Error('Select a purchase before continuing.');
    }

    const quantity =
      purchaseType === 'vault' ? additionalVaultQuantity : capacitySteps;

    return {
      productType:
        purchaseType === 'vault' ? 'cash_vault' : 'capacity_upgrade',
      productCode:
        purchaseType === 'vault' ? 'additional_vault' : 'capacity_upgrade',
      currency: 'NGN',
      quantity,
      ...(purchaseType === 'capacity' && activeVault
        ? { cashVaultId: activeVault.id }
        : {}),
      customer: {
        name: {
          first: customer.firstName.trim(),
          last: customer.lastName.trim(),
        },
        address: {
          line1: customer.address.trim(),
          city: customer.city.trim(),
          state: customer.state.trim(),
          postal_code: customer.postalCode.trim(),
          country: 'NG',
        },
        phone: {
          country_code: customer.countryCode.trim(),
          number: customer.phone.trim(),
        },
      },
    };
  }

  async function verifyPayment(reference: string, closeCheckout = false) {
    setSaving(true);
    setError(null);

    try {
      const response = await fetch('/api/payments/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reference }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Unable to verify this payment.');
      }

      if (getVerifiedStatus(result)) {
        const fulfilmentComplete = isFulfilmentComplete(result);
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          await refreshData(user.id);
        }

        setPurchaseNotice(
          fulfilmentComplete
            ? 'Payment confirmed successfully. Your Cash Vault entitlement has been updated.'
            : 'Payment confirmed successfully. Your Cash Vault purchase is being activated.'
        );
        setPaymentDetails(null);
        setPendingPaymentReference(null);
        setBankTransferReady(false);
        setPurchaseType(null);
        setCheckoutOpen(false);
        setAuthorizationType(null);
        setPin('');
        setOtp('');
        setCard(INITIAL_CARD);
        return true;
      }

      setPurchaseNotice(
        'Your payment is not yet confirmed. If you have completed the transfer or card authorization, you can check again shortly.'
      );

      if (closeCheckout) {
        setCheckoutOpen(false);
      }

      return false;
    } catch (verificationError) {
      setError(actionableError(verificationError, 'We could not verify this payment.'));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleCardPaymentResponse(
    payment: any,
    reference: string
  ) {
    const actionType = getActionType(payment);

    // A redirect URL may be present even while the provider is asking for
    // another authorization step. Never follow that URL until PIN/OTP
    // challenges have been handled. In particular, requires_otp must keep
    // the customer in checkout so they can submit the OTP.
    if (
      actionType.includes('requires_pin') ||
      actionType === 'pin'
    ) {
      setAuthorizationType('pin');
      setCheckoutOpen(true);
      setPurchaseNotice('Your card requires PIN authorization.');
      return;
    }

    if (
      actionType.includes('requires_otp') ||
      actionType === 'otp'
    ) {
      setAuthorizationType('otp');
      setCheckoutOpen(true);
      setPurchaseNotice('Your card requires OTP verification.');
      return;
    }

    if (
      actionType.includes('requires_additional_fields') ||
      actionType === 'authorize'
    ) {
      setError(
        'The payment provider requires an additional authorization step that could not be identified. The payment remains pending; check its status again or contact support.'
      );
      return;
    }

    const redirectUrl =
      payment?.redirectUrl ??
      payment?.redirect_url ??
      payment?.nextAction?.redirectUrl ??
      payment?.nextAction?.redirect_url ??
      payment?.next_action?.redirectUrl ??
      payment?.next_action?.redirect_url;

    if (redirectUrl) {
      window.location.assign(redirectUrl);
      return;
    }

    await verifyPayment(reference, true);
  }

  async function startPaygCheckout() {
    if (!purchaseType || !activeVaultIsOwned) {
      setError('Only the business owner can make Cash Vault purchases.');
      return;
    }

    const requiredCustomerFields = [
      customer.firstName,
      customer.lastName,
      customer.address,
      customer.city,
      customer.state,
      customer.countryCode,
      customer.phone,
    ];

    if (requiredCustomerFields.some((value) => !value.trim())) {
      setError('Complete all required customer and address details.');
      return;
    }

    const quantity =
      purchaseType === 'vault'
        ? additionalVaultQuantity
        : capacitySteps;

    if (purchaseType === 'vault' && (quantity < 1 || quantity > 20)) {
      setError('Additional vault quantity must be between 1 and 20.');
      return;
    }

    if (purchaseType === 'capacity' && (quantity < 1 || quantity > 1000)) {
      setError('Capacity increments must be between 1 and 1,000.');
      return;
    }

    setSaving(true);
    setError(null);
    setPaymentDetails(null);
    setPurchaseNotice(null);

    try {
      const purchasePayload = getPurchasePayload();

      let paymentMethodPayload: any = {
        type: 'bank_transfer',
      };

      if (paymentMethod === 'card') {
        const cardNumber = card.number.replace(/\D/g, '');
        const expiryMonth = card.expiryMonth.trim().padStart(2, '0');
        const rawYear = card.expiryYear.trim();
        const expiryYear =
          rawYear.length === 4 ? rawYear.slice(-2) : rawYear.padStart(2, '0');
        const cvv = card.cvv.replace(/\D/g, '');

        if (cardNumber.length < 12 || cardNumber.length > 19) {
          throw new Error('Enter a valid card number.');
        }

        if (!/^(0[1-9]|1[0-2])$/.test(expiryMonth)) {
          throw new Error('Enter a valid card expiry month.');
        }

        if (!/^\d{2}$/.test(expiryYear)) {
          throw new Error('Enter a valid card expiry year.');
        }

        if (!/^\d{3,4}$/.test(cvv)) {
          throw new Error('Enter a valid card CVV.');
        }

        const nonce = generatePaymentNonce();

        const [
          encryptedCardNumber,
          encryptedExpiryMonth,
          encryptedExpiryYear,
          encryptedCvv,
        ] = await Promise.all([
          encryptPaymentValue(cardNumber, nonce),
          encryptPaymentValue(expiryMonth, nonce),
          encryptPaymentValue(expiryYear, nonce),
          encryptPaymentValue(cvv, nonce),
        ]);

        paymentMethodPayload = {
          type: 'card',
          card: {
            nonce,
            encrypted_card_number: encryptedCardNumber,
            encrypted_expiry_month: encryptedExpiryMonth,
            encrypted_expiry_year: encryptedExpiryYear,
            encrypted_cvv: encryptedCvv,
          },
        };
      }

      const response = await fetch('/api/payments/initialize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...purchasePayload,
          paymentMethod: paymentMethodPayload,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Unable to initialize payment.');
      }

      const payment = result.payment;

      if (!payment) {
        throw new Error(
          'The payment service returned an incomplete response.'
        );
      }

      const reference = payment.reference ?? result.reference ?? null;

      if (reference) {
        setPendingPaymentReference(String(reference));
      }

      const redirectUrl =
        payment.redirectUrl ?? payment.redirect_url ?? null;

      if (redirectUrl) {
        window.location.assign(redirectUrl);
        return;
      }

      if (paymentMethod === 'bank_transfer') {
        if (!reference) {
          throw new Error(
            'The payment service did not return a payment reference. Do not transfer money.'
          );
        }

        const transferDetails = getBankTransferDetails(payment);

        const accountNumber =
          transferDetails?.account_number ??
          transferDetails?.accountNumber ??
          transferDetails?.account_no ??
          transferDetails?.accountNo;

        const bankName =
          transferDetails?.account_bank_name ??
          transferDetails?.bank_name ??
          transferDetails?.bankName ??
          transferDetails?.bank;

        const accountName =
          transferDetails?.account_name ??
          transferDetails?.accountName ??
          null;

        const hasTransferDetails = Boolean(accountNumber && bankName);

        setBankTransferReady(hasTransferDetails);

        setPaymentDetails({
          amount: transferDetails?.amount ?? payment.amount ?? null,
          bankName: bankName ?? '',
          accountName: accountName ?? '',
          accountNumber: accountNumber ? String(accountNumber) : '',
          expiry:
            transferDetails?.account_expiration_datetime ??
            transferDetails?.expiry ??
            transferDetails?.expires_at ??
            transferDetails?.expiry_time ??
            null,
          instructions:
            transferDetails?.note ??
            transferDetails?.instructions ??
            transferDetails?.instruction ??
            null,
        });

        setPurchaseNotice(
          hasTransferDetails
            ? 'Your transfer account has been generated. Complete the transfer using the details below. Your entitlement will be activated after payment verification.'
            : 'The payment service did not return complete bank account details. Do not transfer money yet. Please contact support or try again.'
        );

        setCheckoutOpen(false);
        setPurchaseType(null);
        return;
      }

      if (!reference) {
        throw new Error(
          'The payment service did not return a payment reference.'
        );
      }

      await handleCardPaymentResponse(payment, String(reference));
    } catch (checkoutError) {
      setError(actionableError(checkoutError, 'Unable to start payment.'));
    } finally {
      setSaving(false);
    }
  }

 

async function submitCardAuthorization() {
  if (!pendingPaymentReference) {
    setError('The payment reference is missing. Please restart checkout.');
    return;
  }

  if (!authorizationType) return;

  setSaving(true);
  setError(null);

  try {
    let authorization: any;

    if (authorizationType === 'pin') {
      const normalizedPin = pin.replace(/\D/g, '');

      if (!/^\d{4,6}$/.test(normalizedPin)) {
        throw new Error('Enter a valid card PIN.');
      }

      const nonce = generatePaymentNonce();
      const encryptedPin = await encryptPaymentValue(normalizedPin, nonce);

      authorization = {
        type: 'pin',
        pin: {
          nonce,
          encrypted_pin: encryptedPin,
        },
      };
    } else {
      const normalizedOtp = otp.trim();

      if (!/^\d{4,8}$/.test(normalizedOtp)) {
        throw new Error('Enter a valid OTP.');
      }

      authorization = {
        type: 'otp',
        otp: {
          code: normalizedOtp,
        },
      };
    }

    const response = await fetch('/api/payments/authorize', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        reference: pendingPaymentReference,
        authorization,
      }),
    });

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(
        result.message || 'Card authorization could not be completed.'
      );
    }

    setPin('');
    setOtp('');

    const payment =
      result.payment ??
      result.data?.payment ??
      result.data ??
      result;

    // Keep the full authorization response available to challenge detection.
    // Some provider responses put nextAction beside payment rather than
    // inside payment, so passing only result.payment loses the OTP challenge.
    const authorizationResponse = {
      ...result,
      ...(result.data && typeof result.data === 'object' ? result.data : {}),
      ...(payment && typeof payment === 'object' ? payment : {}),
      payment,
      data: result.data,
    };

    await handleCardPaymentResponse(
      authorizationResponse,
      pendingPaymentReference
    );
  } catch (authorizationError) {
    setError(actionableError(authorizationError, 'Card authorization failed.'));
  } finally {
    setSaving(false);
  }
}


  async function handlePurchaseContinue() {
    if (!purchaseType || !activeVaultIsOwned) {
      setError('Only the business owner can manage Cash Vault purchases.');
      return;
    }

    if (
      purchaseType === 'capacity' &&
      capacityStepsAvailable >= capacitySteps
    ) {
      await applyPurchasedCapacity();
      return;
    }

    if (
      purchaseType === 'vault' &&
      availableAdditionalVaults >= additionalVaultQuantity
    ) {
      setVaultModalOpen(true);
      setPurchaseType(null);
      return;
    }

    setError(null);
    setCheckoutOpen(true);
  }

  async function reloadPageData() {
    setLoading(true);
    setError(null);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) throw new Error('You need to sign in again.');

      await refreshData(user.id);
    } catch (refreshError) {
      setError(actionableError(refreshError, 'Could not refresh Cash Vault data.'));
    } finally {
      setLoading(false);
    }
  }

  function viewAll() {
    window.location.href = '/dashboard/transactions';
  }

  const planCapacityDescription =
    subscription?.plan === 'growing_merchant'
      ? 'Growing Merchant plan'
      : subscription?.plan === 'borderless_pro'
        ? 'Borderless Pro plan'
        : 'Starter plan';

  return (
    <div className="min-h-screen bg-[#f1f1f1]">
      <div className="mx-auto max-w-[1600px] px-5 py-6 sm:px-8 lg:px-10 lg:py-8">
        {/* Page header */}
        <div className="mb-8 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div>
            <div className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-emerald-900">
              <Wallet size={14} />
              Finance
            </div>

            <h1 className="text-3xl font-semibold tracking-tight text-gray-950 sm:text-4xl">
              Cash Vault
            </h1>

            <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-500">
              Keep track of the cash you have on hand, separate from your bank
              accounts.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            {activeVault && (
              <>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setPeriodOpen((open) => !open)}
                    className="flex h-11 w-full items-center justify-between gap-8 border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 sm:w-auto"
                  >
                    <span className="flex items-center gap-2">
                      <CalendarDays size={16} />
                      {selectedPeriod}
                    </span>
                    <ChevronDown
                      size={16}
                      className={`transition-transform ${
                        periodOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {periodOpen && (
                    <div className="absolute right-0 top-12 z-30 w-full min-w-[160px] border border-gray-200 bg-white py-1 shadow-lg sm:w-[180px]">
                      {periods.map((period) => (
                        <button
                          key={period}
                          type="button"
                          onClick={() => {
                            setSelectedPeriod(period);
                            setPeriodOpen(false);
                          }}
                          className={`block w-full px-4 py-2.5 text-left text-sm ${
                            selectedPeriod === period
                              ? 'bg-emerald-900 text-white'
                              : 'text-gray-700 hover:bg-gray-50'
                          }`}
                        >
                          {period}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openCashModal('income')}
                  disabled={loading || saving || !activeVaultAcceptsNewEntries}
                  className="flex h-11 items-center justify-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white hover:bg-emerald-800 disabled:bg-gray-300"
                >
                  <Plus size={17} />
                  Cash received
                </button>

                <button
                  type="button"
                  onClick={() => openCashModal('expense')}
                  disabled={loading || saving}
                  className="flex h-11 items-center justify-center gap-2 border border-gray-300 bg-white px-5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:bg-gray-100"
                >
                  <ArrowUpRight size={17} />
                  Cash spent
                </button>
              </>
            )}

            <button
              type="button"
              onClick={reloadPageData}
              disabled={loading || saving}
              title="Refresh Cash Vault"
              className="flex h-11 items-center justify-center gap-2 border border-gray-300 bg-white px-4 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-6 flex items-start justify-between gap-4 border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="shrink-0"
              aria-label="Dismiss error"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {activeVault && !activeVaultAcceptsNewEntries && (
          <div className="mb-6 flex items-start gap-3 border border-amber-200 bg-amber-50 px-5 py-4 text-sm leading-6 text-amber-900">
            <Info size={17} className="mt-0.5 shrink-0" />
            <p>
              This vault and its records are preserved. Your current plan
              pauses new deposits and sales here; withdrawals and reversals
              remain available.
            </p>
          </div>
        )}

        {purchaseNotice && !bankTransferReady && (
          <div
            className={`mb-6 border px-5 py-5 sm:px-6 ${
              bankTransferReady
                ? 'border-emerald-200 bg-emerald-50'
                : 'border-amber-200 bg-amber-50'
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex min-w-0 items-start gap-3">
                <div
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center ${
                    bankTransferReady
                      ? 'bg-emerald-900 text-white'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {bankTransferReady ? (
                    <Landmark size={17} />
                  ) : (
                    <Info size={17} />
                  )}
                </div>
                <div className="min-w-0">
                  <p
                    className={`text-sm font-semibold ${
                      bankTransferReady ? 'text-emerald-950' : 'text-amber-950'
                    }`}
                  >
                    {bankTransferReady
                      ? 'Your transfer account is ready'
                      : 'Bank transfer details unavailable'}
                  </p>
                  <p
                    className={`mt-1 text-sm leading-6 ${
                      bankTransferReady ? 'text-emerald-900' : 'text-amber-900'
                    }`}
                  >
                    {purchaseNotice}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPurchaseNotice(null);
                  setPaymentDetails(null);
                }}
                aria-label="Dismiss notice"
                className={`shrink-0 ${
                  bankTransferReady
                    ? 'text-emerald-800 hover:text-emerald-950'
                    : 'text-amber-800 hover:text-amber-950'
                }`}
              >
                <X size={17} />
              </button>
            </div>

            {pendingPaymentReference && !bankTransferReady && paymentDetails && (
              <p className="mt-3 text-xs font-medium text-red-700">
                Do not transfer money until valid bank account details are provided.
              </p>
            )}
          </div>
        )}

        {loading && !activeVault ? (
          <div className="flex min-h-[400px] items-center justify-center">
            <Loader2 size={25} className="animate-spin text-emerald-900" />
          </div>
        ) : activeVault ? (
          <>
            {/* Vault selector */}
            <div className="mb-5 flex flex-col justify-between gap-3 border border-gray-200 bg-white p-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                  Selected Cash Vault
                </p>
                <p className="mt-1 text-sm text-gray-700">
                  Switch between your separate cash balances.
                </p>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <select
                  value={selectedVaultId}
                  onChange={(event) => setSelectedVaultId(event.target.value)}
                  className="h-11 min-w-[220px] border border-gray-300 bg-white px-3 text-sm text-gray-800 outline-none focus:border-emerald-900"
                >
                  {vaults.map((vault) => (
                    <option key={vault.id} value={vault.id}>
                      {vault.name} · {vault.currency}
                      {vault.accepts_new_entries === false
                        ? ' · Deposits paused'
                        : ''}
                    </option>
                  ))}
                </select>

                {activeVaultIsOwned && canAddVault && (
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        !hasIncludedVaultSlotAvailable &&
                        availableAdditionalVaults < 1
                      ) {
                        setAdditionalVaultQuantity(1);
                        reviewPurchase('vault');
                        return;
                      }
                      setVaultCurrency('NGN');
                      setVaultName('');
                      setVaultModalOpen(true);
                    }}
                    className="flex h-11 items-center justify-center gap-2 border border-emerald-900 px-4 text-sm font-medium text-emerald-900 hover:bg-emerald-50"
                  >
                    <Plus size={15} />
                    New vault
                  </button>
                )}
              </div>
            </div>

            {/* Balance hero */}
            <section className="mb-6 border border-emerald-900 bg-emerald-900 text-white">
              <div className="grid lg:grid-cols-[1.3fr_0.7fr]">
                <div className="border-b border-emerald-800 p-6 sm:p-8 lg:border-b-0 lg:border-r">
                  <div className="mb-8 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center border border-emerald-700 bg-emerald-800">
                        <Banknote size={21} />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-emerald-100">
                          {activeVault.name}
                        </p>
                        <p className="mt-0.5 text-xs text-emerald-300">
                          {activeCurrency} · Cash on hand
                        </p>
                      </div>
                    </div>

                    <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-200">
                      <ShieldCheck size={14} />
                      {activeVaultAcceptsNewEntries
                        ? 'Active'
                        : 'Deposits paused'}
                    </span>
                  </div>

                  <p className="text-sm text-emerald-200">
                    Current cash balance
                  </p>
                  <p className="mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">
                    {formatCurrency(currentBalance, activeCurrency)}
                  </p>
                  <p className="mt-4 max-w-xl text-sm leading-6 text-emerald-200">
                    Your balance changes whenever you record cash received or
                    cash spent.
                  </p>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-1">
                  <div className="border-r border-emerald-800 p-6 sm:p-8 lg:border-r-0 lg:border-b">
                    <p className="text-xs uppercase tracking-[0.12em] text-emerald-300">
                      {selectedPeriod}
                    </p>
                    <p className="mt-2 text-2xl font-semibold">
                      {formatCurrency(netMovement, activeCurrency)}
                    </p>
                    <p className="mt-1 text-xs text-emerald-300">
                      Money in minus money out
                    </p>
                  </div>

                  <div className="p-6 sm:p-8">
                    <p className="text-xs uppercase tracking-[0.12em] text-emerald-300">
                      Last activity
                    </p>
                    {lastActivity ? (
                      <>
                        <p className="mt-2 text-lg font-semibold">
                          {formatTransactionDate(lastActivity)}
                        </p>
                        <p className="mt-1 text-xs text-emerald-300">
                          {lastActivity.description || lastActivity.category}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="mt-2 text-lg font-semibold">—</p>
                        <p className="mt-1 text-xs text-emerald-300">
                          No cash activity yet
                        </p>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {activeVaultIsOwned ? null : (
              <div className="mb-5 border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-900">
                You have team access to this Cash Vault. You can view its balance and history and record cash movements. Vault settings and purchases are managed by the business owner.
              </div>
            )}

            {/* Metrics */}
            <section className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <VaultMetric
                label="Cash balance"
                value={formatCurrency(currentBalance, activeCurrency)}
                detail={`${activeVault.name} · cash on hand`}
                icon={Wallet}
              />
              <VaultMetric
                label="Cash received"
                value={formatCurrency(totalMoneyIn, activeCurrency)}
                detail={`Money received · ${selectedPeriod.toLowerCase()}`}
                icon={TrendingUp}
                positive
              />
              <VaultMetric
                label="Cash spent"
                value={formatCurrency(totalMoneyOut, activeCurrency)}
                detail={`Money spent · ${selectedPeriod.toLowerCase()}`}
                icon={TrendingDown}
                positive={false}
              />
              <VaultMetric
                label="Cash movements"
                value={String(periodTransactions.length)}
                detail={`Recorded · ${selectedPeriod.toLowerCase()}`}
                icon={Receipt}
              />
            </section>

            {/* Capacity and plan are owner-managed. */}
            {activeVaultIsOwned && (
            <section className="mb-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
              <div className="border border-gray-200 bg-white p-5 sm:p-6">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center border border-gray-200 bg-gray-50">
                      <Gauge size={18} className="text-emerald-900" />
                    </div>
                    <div>
                      <h2 className="text-base font-semibold text-gray-950">
                        Vault capacity
                      </h2>
                      <p className="mt-0.5 text-xs text-gray-500">
                        {isRetailStarter
                          ? 'Retail Starter supports up to 300,000 units per vault with paid capacity increments.'
                          : currentPlan === 'growing_merchant'
                            ? 'Growing Merchant includes 500,000 units per vault.'
                            : 'Borderless Pro includes unlimited capacity.'}
                      </p>
                    </div>
                  </div>

                  <span className="inline-flex w-fit items-center gap-1.5 border border-emerald-100 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
                    <Check size={13} />
                    {hasUnlimitedCapacity ? 'Unlimited' : 'Capacity enforced'}
                  </span>
                </div>

                <div className="mt-7 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
                  <div>
                    <p className="text-xs text-gray-500">Current balance</p>
                    <p className="mt-1 text-2xl font-semibold tracking-tight text-gray-950">
                      {formatCurrency(currentBalance, activeCurrency)}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="text-xs text-gray-500">Capacity limit</p>
                    <p className="mt-1 text-lg font-semibold text-gray-900">
                      {hasUnlimitedCapacity
                        ? 'Unlimited'
                        : formatCurrency(activeVaultCapacity ?? 0, activeCurrency)}
                    </p>
                  </div>
                </div>

                {!hasUnlimitedCapacity && (
                  <>
                    <div className="mt-5 h-2 overflow-hidden bg-gray-100">
                      <div
                        className={`h-full transition-all ${
                          capacityUsedPercentage >= 90
                            ? 'bg-amber-500'
                            : 'bg-emerald-700'
                        }`}
                        style={{ width: `${capacityUsedPercentage}%` }}
                      />
                    </div>
                    <div className="mt-2 flex justify-between text-xs text-gray-500">
                      <span>{capacityUsedPercentage.toFixed(1)}% used</span>
                      <span>
                        {formatCurrency(remainingCapacity ?? 0, activeCurrency)}{' '}
                        remaining
                      </span>
                    </div>
                  </>
                )}

                {!hasUnlimitedCapacity &&
                  currentBalance >= (activeVaultCapacity ?? 0) && (
                    <div className="mt-4 flex items-start gap-2 border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                      <Info size={15} className="mt-0.5 shrink-0" />
                      This vault has reached its current capacity limit.{' '}
                      {isRetailStarter
                        ? activeVaultCapacity !== null &&
                          activeVaultCapacity >= 300_000
                          ? 'Retail Starter has reached its 300,000-unit maximum.'
                          : 'Retail Starter can add paid capacity up to 300,000 units.'
                        : currentPlan === 'growing_merchant'
                          ? capacityStepsAllowed > 0
                            ? 'Apply previously purchased capacity or upgrade the plan.'
                            : 'Upgrade to Borderless Pro for unlimited capacity.'
                          : 'Capacity is unlimited on Borderless Pro.'}
                      {isRetailStarter ||
                      currentPlan === 'growing_merchant' ? (
                        <a
                          href="/pricing"
                          className="ml-1 font-semibold underline"
                        >
                          Compare plans
                        </a>
                      ) : null}
                    </div>
                  )}

                <div className="mt-6 border-t border-gray-100 pt-5">
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                      <p className="text-sm font-semibold text-gray-900">
                        Need more room?
                      </p>
                      <p className="mt-1 text-xs leading-5 text-gray-500">
                        {isRetailStarter
                          ? `${formatCurrency(
                              Math.max(
                                300_000 -
                                  (activeVaultCapacity ??
                                    STARTER_VAULT_CAPACITY),
                                0,
                              ),
                              activeCurrency,
                            )} maximum additional capacity available for this vault.`
                          : currentPlan === 'growing_merchant'
                            ? capacityStepsAllowed > 0
                              ? `${capacityStepsAllowed.toLocaleString()} previously purchased increment(s) available to apply.`
                              : 'The 500,000-unit plan capacity is included.'
                            : 'Capacity is unlimited on Borderless Pro.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => reviewPurchase('capacity')}
                      disabled={capacityStepsAllowed < 1}
                      className="inline-flex h-10 items-center justify-center gap-2 border border-emerald-900 px-4 text-sm font-medium text-emerald-900 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Plus size={15} />
                      {isRetailStarter && capacityStepsAllowed > 0
                        ? capacityStepsAvailable >= capacitySteps
                          ? 'Apply capacity'
                          : 'Increase capacity'
                        : capacityStepsAllowed > 0
                          ? 'Apply purchased capacity'
                          : 'Capacity included'}
                    </button>
                  </div>
                </div>

                <p className="mt-5 text-[11px] leading-5 text-gray-400">
                  Capacity enforcement is performed by the database. The
                  displayed limit is read directly from this Cash Vault.
                </p>
              </div>

              <div className="border border-gray-200 bg-white p-5 sm:p-6">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center border border-gray-200 bg-gray-50">
                    <Crown size={18} className="text-emerald-900" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-gray-950">
                      Your plan
                    </p>
                    <p className="text-xs text-gray-500">
                      Active subscription
                    </p>
                  </div>
                </div>

                <div className="mt-6 border border-gray-200 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-semibold text-gray-900">
                      {planName}
                    </span>
                    <span className="bg-gray-100 px-2.5 py-1 text-[11px] font-medium text-gray-600">
                      {subscription ? 'Active' : 'Default'}
                    </span>
                  </div>

                  <div className="mt-5 space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <Layers3 size={15} />
                        Cash Vaults
                      </div>
                      <span className="text-sm font-semibold text-gray-900">
                        {ownedVaults.length}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <Gauge size={15} />
                        Selected vault capacity
                      </div>
                      <span className="text-sm font-semibold text-gray-900">
                        {hasUnlimitedCapacity
                          ? 'Unlimited'
                          : formatCurrency(activeVaultCapacity ?? 0, activeCurrency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <Layers3 size={15} />
                        Unused vault entitlements
                      </div>
                      <span className="text-sm font-semibold text-gray-900">
                        {availableAdditionalVaults}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 border border-emerald-100 bg-emerald-50 p-4">
                  <div className="flex items-start gap-2">
                    <ShieldCheck
                      size={17}
                      className="mt-0.5 shrink-0 text-emerald-800"
                    />
                    <div>
                      <p className="text-sm font-medium text-emerald-900">
                        {planCapacityDescription}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-emerald-800">
                        Your subscription is read from your active subscription
                        record. The selected vault's actual limit is shown
                        separately above.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>
            )}

            {/* Prominent bank-transfer instructions */}
            {paymentDetails && bankTransferReady && pendingPaymentReference && (
              <section className="mb-6 border-2 border-emerald-700 bg-white shadow-sm">
                <div className="flex flex-col gap-3 border-b border-emerald-100 bg-emerald-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center bg-emerald-900 text-white">
                      <Landmark size={19} />
                    </div>
                    <div>
                      <h2 className="text-base font-semibold text-emerald-950">
                        Complete your bank transfer
                      </h2>
                      <p className="mt-0.5 text-xs text-emerald-800">
                        Transfer the exact amount to the account below.
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex w-fit items-center gap-1.5 border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800">
                    <Clock3 size={13} /> Awaiting transfer
                  </span>
                </div>

                <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
                  <div className="sm:col-span-2 rounded-sm bg-emerald-950 p-5 text-white">
                    <p className="text-xs font-medium uppercase tracking-wider text-emerald-200">
                      Amount to transfer
                    </p>
                    <p className="mt-1 text-3xl font-bold tracking-tight">
                      {paymentDetails.amount !== null
                        ? formatCurrency(Number(paymentDetails.amount), 'NGN')
                        : 'Amount shown at checkout'}
                    </p>
                  </div>

                  <div className="sm:col-span-2">
                    <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                      Bank
                    </p>
                    <p className="mt-1 text-base font-semibold text-gray-950">
                      {paymentDetails.bankName}
                    </p>
                  </div>

                  <div className="border-2 border-emerald-200 bg-emerald-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-900">
                      Account number
                    </p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-2xl font-bold tracking-wider text-gray-950 sm:text-3xl">
                        {paymentDetails.accountNumber}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(paymentDetails.accountNumber);
                        }}
                        className="inline-flex h-9 items-center gap-2 border border-emerald-800 bg-white px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                      >
                        <Receipt size={14} /> Copy number
                      </button>
                    </div>
                  </div>

                  <div className="border border-gray-200 p-4">
                    <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                      Account name
                    </p>
                    <p className="mt-2 text-base font-semibold text-gray-950">
                      {paymentDetails.accountName || 'Monietar'}
                    </p>
                  </div>

                  {paymentDetails.expiry && (
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                        Account expires
                      </p>
                      <p className="mt-1 flex items-center gap-2 text-sm font-medium text-gray-800">
                        <Clock3 size={15} className="text-emerald-800" />
                        {Number.isNaN(Date.parse(paymentDetails.expiry))
                          ? paymentDetails.expiry
                          : new Date(paymentDetails.expiry).toLocaleString('en-NG', {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                              timeZone: BUSINESS_TIME_ZONE,
                            })}
                      </p>
                    </div>
                  )}

                  {paymentDetails.instructions && (
                    <div className="border-l-2 border-emerald-700 bg-emerald-50 px-3 py-2.5">
                      <p className="text-xs font-semibold text-emerald-900">
                        Transfer instruction
                      </p>
                      <p className="mt-1 text-sm text-emerald-900">
                        {paymentDetails.instructions}
                      </p>
                    </div>
                  )}

                  <div className="sm:col-span-2 border-t border-gray-100 pt-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-xs text-gray-500">Payment reference</p>
                        <p className="mt-0.5 break-all text-sm font-semibold text-gray-800">
                          {pendingPaymentReference}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => verifyPayment(pendingPaymentReference, false)}
                        disabled={saving}
                        className="inline-flex h-11 items-center justify-center gap-2 bg-emerald-900 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                      >
                        {saving ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : (
                          <RefreshCw size={15} />
                        )}
                        Check payment
                      </button>
                    </div>
                    <p className="mt-3 text-xs leading-5 text-gray-500">
                      This account is reserved for this payment only. Your purchase will be activated after Flutterwave confirms the transfer.
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* Additional vault management is owner-only. */}
            {activeVaultIsOwned && (
            <section className="mb-6 border border-gray-200 bg-white p-5 sm:p-6">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-gray-200 bg-gray-50">
                    <Layers3 size={19} className="text-emerald-900" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-gray-950">
                      Additional Cash Vaults
                    </h2>
                    <p className="mt-1 max-w-2xl text-sm leading-6 text-gray-500">
                      Keep different physical cash balances separate, such as
                      cash held at different business locations.
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-col gap-1 lg:items-end">
                  <span className="text-xs text-gray-500">
                    PAYG price per additional vault
                  </span>
                  <span className="text-xl font-semibold text-gray-950">
                    ₦{ADDITIONAL_VAULT_PRICE.toLocaleString('en-NG')}
                  </span>
                </div>
              </div>

              <div className="mt-6 grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
                <div className="border border-gray-200 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-gray-900">
                        Your Cash Vaults
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        {ownedVaults.length} vault(s) currently in your account
                      </p>
                    </div>
                    <span className="text-lg font-semibold text-gray-950">
                      {ownedVaults.length}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {ownedVaults.map((vault) => (
                      <button
                        key={vault.id}
                        type="button"
                        onClick={() => setSelectedVaultId(vault.id)}
                        className={`border px-3 py-2 text-xs ${
                          vault.id === activeVault.id
                            ? 'border-emerald-900 bg-emerald-50 text-emerald-900'
                            : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        {vault.name} · {vault.currency}
                        {vault.accepts_new_entries === false
                          ? ' · Deposits paused'
                          : ''}
                      </button>
                    ))}
                  </div>

                  <p className="mt-3 text-xs text-gray-500">
                    Unused additional vault entitlements:{' '}
                    <span className="font-semibold text-gray-900">
                      {availableAdditionalVaults}
                    </span>
                  </p>
                  {isRetailStarter && (
                    <p className="mt-2 text-xs leading-5 text-gray-500">
                      Retail Starter allows up to 3 vaults total.{' '}
                      {ownedVaults.length >= 3 && (
                        <a
                          href="/pricing"
                          className="font-semibold text-emerald-900 underline"
                        >
                          Upgrade to add more.
                        </a>
                      )}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (
                      hasIncludedVaultSlotAvailable ||
                      availableAdditionalVaults > 0
                    ) {
                      setVaultCurrency('NGN');
                      setVaultName('');
                      setVaultModalOpen(true);
                    } else {
                      setAdditionalVaultQuantity(1);
                      reviewPurchase('vault');
                    }
                  }}
                  disabled={!canAddVault}
                  className="flex h-11 items-center justify-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus size={16} />
                  {hasIncludedVaultSlotAvailable
                    ? 'Create included vault'
                    : availableAdditionalVaults > 0
                      ? 'Create purchased vault'
                      : canAddVault
                        ? 'Get another vault'
                        : 'Retail Starter limit reached'}
                </button>
              </div>
            </section>
            )}

            {/* Activity and side panels */}
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
              <section className="min-w-0 overflow-hidden border border-gray-200 bg-white">
                <div className="flex flex-col gap-4 border-b border-gray-200 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-gray-950">
                      Recent cash activity
                    </h2>
                    <p className="mt-1 text-xs text-gray-500">
                      A record of the cash you've received and spent in this
                      vault.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={viewAll}
                    className="text-sm font-medium text-emerald-900 hover:underline"
                  >
                    View all
                  </button>
                </div>

                <div className="px-5">
                  {loading ? (
                    <div className="py-16 text-center text-sm text-gray-500">
                      Loading cash activity...
                    </div>
                  ) : recentTransactions.length === 0 ? (
                    <div className="py-16 text-center">
                      <div className="mx-auto flex h-10 w-10 items-center justify-center bg-gray-50 text-gray-400">
                        <Receipt size={17} />
                      </div>
                      <p className="mt-3 text-sm font-medium text-gray-900">
                        No cash movements yet
                      </p>
                      <p className="mt-1 text-xs text-gray-400">
                        Record cash received or cash spent to start tracking
                        this vault.
                      </p>
                    </div>
                  ) : (
                    recentTransactions.map((transaction) => (
                      <MovementRow
                        key={transaction.id}
                        transaction={transaction}
                        currentUserId={currentUserId}
                        actorNames={actorNames}
                      />
                    ))
                  )}
                </div>
              </section>

              <div className="space-y-6">
                <section className="border border-gray-200 bg-white p-5">
                  <div className="mb-5 flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center border border-gray-200 bg-[#f8f8f8]">
                      <LockKeyhole size={17} className="text-emerald-900" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-gray-950">
                        Cash tracking
                      </h2>
                      <p className="text-xs text-gray-500">
                        Your cash on hand
                      </p>
                    </div>
                  </div>

                  <div className="border border-emerald-100 bg-emerald-50 p-4">
                    <div className="flex items-start gap-3">
                      <ShieldCheck
                        size={18}
                        className="mt-0.5 shrink-0 text-emerald-700"
                      />
                      <div>
                        <p className="text-sm font-medium text-emerald-900">
                          Your cash is being tracked
                        </p>
                        <p className="mt-1 text-xs leading-5 text-emerald-800">
                          {activeVault.name} is kept separate from your bank
                          accounts, so you can see how much physical cash you
                          have.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 space-y-3">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-gray-500">Money in</span>
                      <span className="font-medium text-emerald-800">
                        {formatCurrency(totalMoneyIn, activeCurrency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-gray-500">Money out</span>
                      <span className="font-medium text-red-700">
                        {formatCurrency(totalMoneyOut, activeCurrency)}
                      </span>
                    </div>
                    <div className="border-t border-gray-200 pt-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-gray-900">
                          Current balance
                        </span>
                        <span className="text-sm font-semibold text-gray-950">
                          {formatCurrency(currentBalance, activeCurrency)}
                        </span>
                      </div>
                    </div>
                  </div>
                </section>

                <section className="border border-gray-200 bg-white p-5">
                  <div className="mb-4 flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center bg-emerald-900 text-white">
                      <TrendingUp size={15} />
                    </div>
                    <p className="text-sm font-semibold text-gray-950">
                      Monietar insight
                    </p>
                  </div>

                  <p className="text-sm leading-6 text-gray-600">
                    {netMovement > 0
                      ? `You've received more cash than you've spent by ${formatCurrency(
                          netMovement,
                          activeCurrency
                        )} during this period.`
                      : netMovement < 0
                        ? `You've spent more cash than you've received by ${formatCurrency(
                            Math.abs(netMovement),
                            activeCurrency
                          )} during this period.`
                        : 'The cash you received and spent is currently balanced for this period.'}
                  </p>
                  <p className="mt-3 text-xs leading-5 text-gray-400">
                    This insight is based on the cash movements recorded for
                    the selected vault.
                  </p>
                </section>

                <section className="border border-gray-200 bg-white">
                  <div className="border-b border-gray-200 p-5">
                    <h2 className="text-sm font-semibold text-gray-950">
                      Quick actions
                    </h2>
                  </div>
                  <div className="divide-y divide-gray-100">
                    <button
                      type="button"
                      onClick={() => openCashModal('income')}
                      disabled={saving || !activeVaultAcceptsNewEntries}
                      className="flex w-full items-center justify-between px-5 py-4 text-left hover:bg-gray-50 disabled:opacity-50"
                    >
                      <span className="flex items-center gap-3">
                        <Plus size={16} className="text-emerald-900" />
                        <span className="text-sm text-gray-700">
                          Cash received
                        </span>
                      </span>
                      <ChevronDown
                        size={15}
                        className="-rotate-90 text-gray-400"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => openCashModal('expense')}
                      disabled={saving}
                      className="flex w-full items-center justify-between px-5 py-4 text-left hover:bg-gray-50 disabled:opacity-50"
                    >
                      <span className="flex items-center gap-3">
                        <ArrowUpRight size={16} className="text-emerald-900" />
                        <span className="text-sm text-gray-700">
                          Cash spent
                        </span>
                      </span>
                      <ChevronDown
                        size={15}
                        className="-rotate-90 text-gray-400"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={viewAll}
                      className="flex w-full items-center justify-between px-5 py-4 text-left hover:bg-gray-50"
                    >
                      <span className="flex items-center gap-3">
                        <Clock3 size={16} className="text-emerald-900" />
                        <span className="text-sm text-gray-700">
                          View cash history
                        </span>
                      </span>
                      <ChevronDown
                        size={15}
                        className="-rotate-90 text-gray-400"
                      />
                    </button>
                  </div>
                </section>
              </div>
            </div>

            <div className="mt-6 border-t border-gray-200 pt-5">
              <div className="flex flex-col gap-2 text-xs text-gray-500 sm:flex-row sm:items-center sm:justify-between">
                <p>
                  Your cash on hand is tracked separately from your bank
                  accounts.
                </p>
                <p className="text-gray-400">
                  Based on recorded cash movements
                </p>
              </div>
            </div>
          </>
        ) : !loading ? (
          <section className="border border-gray-200 bg-white">
            <div className="flex min-h-[520px] flex-col items-center justify-center px-6 py-16 text-center sm:px-10">
              <div className="flex h-16 w-16 items-center justify-center border border-emerald-100 bg-emerald-50 text-emerald-900">
                <Banknote size={28} strokeWidth={1.6} />
              </div>
              <p className="mt-6 text-xs font-medium uppercase tracking-[0.14em] text-emerald-900">
                Cash Vault
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-gray-950 sm:text-3xl">
                Start tracking your cash
              </h2>
              <p className="mt-3 max-w-md text-sm leading-6 text-gray-500">
                {isBusinessOwner
                  ? 'Create your first Cash Vault to keep track of physical cash, separate from your bank accounts.'
                  : 'No Cash Vault has been assigned to your team account yet. Ask the business owner to assign a vault to you.'}
              </p>

              {isBusinessOwner && <>
              <div className="mt-6 w-full max-w-sm text-left">
                <label className="mb-1.5 block text-xs font-medium text-gray-600">
                  Cash Vault name
                </label>
                <input
                  value={vaultName}
                  onChange={(event) => setVaultName(event.target.value)}
                  placeholder="Main Cash Vault"
                  className="mb-4 h-11 w-full border border-gray-300 px-3 text-sm text-gray-900 outline-none focus:border-emerald-900"
                />

                <label className="mb-1.5 block text-xs font-medium text-gray-600">
                  Cash Vault currency
                </label>
                <div className="flex h-11 overflow-hidden border border-gray-300 bg-white">
                  {SUPPORTED_CURRENCIES.map((currency) => (
                    <button
                      key={currency}
                      type="button"
                      onClick={() => setVaultCurrency(currency)}
                      className={`flex-1 text-sm font-medium ${
                        vaultCurrency === currency
                          ? 'bg-emerald-900 text-white'
                          : 'text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {currency === 'XOF' ? 'XOF · CFA' : 'NGN · Naira'}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={createVault}
                disabled={saving}
                className="mt-7 inline-flex h-11 items-center justify-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {saving && <Loader2 size={16} className="animate-spin" />}
                Create Cash Vault
              </button>

              <div className="mt-8 flex items-center gap-2 text-xs text-gray-400">
                <ShieldCheck size={14} />
                <span>One Cash Vault included with Starter</span>
              </div>
              </>}
            </div>
          </section>
        ) : (
          <div className="flex min-h-[400px] items-center justify-center">
            <Loader2 size={25} className="animate-spin text-emerald-900" />
          </div>
        )}
      </div>

      {/* Record cash movement modal */}
      {cashModalOpen && activeVault && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-5 py-6">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto border border-gray-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-gray-950">
                  {cashType === 'income' ? 'Cash received' : 'Cash spent'}
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  {activeVault.name} · {activeCurrency}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCashModalOpen(false)}
                disabled={saving}
                className="text-gray-400 hover:text-gray-700"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-600">
                  Amount
                </label>
                <div className="flex h-11 items-center border border-gray-300 bg-white px-3">
                  <span className="mr-2 text-sm text-gray-400">
                    {activeCurrency}
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={cashAmount}
                    onChange={(event) => setCashAmount(event.target.value)}
                    placeholder="0"
                    className="w-full bg-transparent text-sm text-gray-900 outline-none"
                    autoFocus
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-600">
                  Category
                </label>
                <div className="flex h-11 items-center border border-gray-200 bg-gray-50 px-3 text-sm text-gray-600">
                  {cashType === 'income' ? 'Cash received' : 'Cash spent'}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-600">
                  Description <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  value={cashDescription}
                  onChange={(event) => setCashDescription(event.target.value)}
                  className="h-11 w-full border border-gray-300 px-3 text-sm text-gray-900 outline-none focus:border-emerald-900"
                  placeholder={
                    cashType === 'income'
                      ? 'What did you receive the cash for?'
                      : 'What did you spend the cash on?'
                  }
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-600">
                  Date
                </label>
                <input
                  type="date"
                  value={cashDate}
                  onChange={(event) => setCashDate(event.target.value)}
                  className="h-11 w-full border border-gray-300 px-3 text-sm text-gray-900 outline-none focus:border-emerald-900"
                />
              </div>

              {cashType === 'expense' && (
                <p className="text-xs text-gray-500">
                  Available:{' '}
                  <span className="font-medium text-gray-900">
                    {formatCurrency(currentBalance, activeCurrency)}
                  </span>
                </p>
              )}

              <div className="border border-emerald-100 bg-emerald-50 px-3 py-2.5">
                <p className="text-[11px] leading-5 text-emerald-800">
                  This movement is recorded in your Cash Vault ledger. The
                  balance and transaction record are saved together.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-gray-200 px-5 py-4">
              <button
                type="button"
                onClick={() => setCashModalOpen(false)}
                disabled={saving}
                className="h-10 border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={recordCash}
                disabled={saving}
                className="flex h-10 items-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {saving && <Loader2 size={15} className="animate-spin" />}
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create vault modal */}
      {vaultModalOpen && isBusinessOwner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-5 py-6">
          <div className="w-full max-w-md border border-gray-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-gray-950">
                  Create Cash Vault
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  Set up a separate physical cash balance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVaultModalOpen(false)}
                disabled={saving}
                aria-label="Close"
                className="text-gray-400 hover:text-gray-700"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-600">
                  Vault name
                </label>
                <input
                  value={vaultName}
                  onChange={(event) => setVaultName(event.target.value)}
                  placeholder="e.g. Shop Cash"
                  className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-600">
                  Currency
                </label>
                <div className="flex h-11 overflow-hidden border border-gray-300">
                  {SUPPORTED_CURRENCIES.map((currency) => (
                    <button
                      key={currency}
                      type="button"
                      onClick={() => setVaultCurrency(currency)}
                      className={`flex-1 text-sm font-medium ${
                        vaultCurrency === currency
                          ? 'bg-emerald-900 text-white'
                          : 'text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {currency === 'XOF' ? 'XOF · CFA' : 'NGN · Naira'}
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-xs leading-5 text-gray-500">
                {hasIncludedVaultSlotAvailable
                  ? `This vault is included with your ${planName} plan.`
                  : 'This creation will consume one unused additional Cash Vault entitlement.'}
              </p>
            </div>

            <div className="flex justify-end gap-3 border-t border-gray-200 px-5 py-4">
              <button
                type="button"
                onClick={() => setVaultModalOpen(false)}
                disabled={saving}
                className="h-10 border border-gray-300 px-4 text-sm text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={createVault}
                disabled={saving}
                className="flex h-10 items-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {saving && <Loader2 size={15} className="animate-spin" />}
                Create vault
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PAYG purchase review */}
      {purchaseType && activeVaultIsOwned && !checkoutOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-5 py-6">
          <div className="w-full max-w-md border border-gray-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-gray-950">
                  {purchaseType === 'capacity'
                    ? 'Increase vault capacity'
                    : 'Get additional vaults'}
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  Pay-as-you-go add-on
                </p>
              </div>
              <button
                type="button"
                onClick={closePurchaseReview}
                className="text-gray-400 hover:text-gray-700"
                aria-label="Close purchase review"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-5 p-5">
              {purchaseType === 'capacity' ? (
                <>
                  <div>
                    <p className="text-sm font-medium text-gray-900">
                      Additional capacity
                    </p>
                    <p className="mt-1 text-xs leading-5 text-gray-500">
                      Each 10,000 additional units costs ₦10.
                    </p>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-gray-600">
                      Number of 10,000-unit increments
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={Math.max(1, capacityStepsAllowed)}
                      step="1"
                      value={capacitySteps}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        setCapacitySteps(
                          Number.isFinite(value)
                            ? Math.min(
                                Math.max(1, capacityStepsAllowed),
                                Math.max(1, Math.floor(value)),
                              )
                            : 1
                        );
                      }}
                      className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                    />
                  </div>

                  <div className="border border-gray-200 p-4">
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="text-gray-500">
                        Additional capacity
                      </span>
                      <span className="font-medium text-gray-900">
                        {formatCurrency(capacityUpgradeAmount, activeCurrency)}
                      </span>
                    </div>
                    <div className="mt-3 flex justify-between gap-3 text-sm">
                      <span className="text-gray-500">Price</span>
                      <span className="font-semibold text-gray-950">
                        ₦{capacityUpgradePrice.toLocaleString('en-NG')}
                      </span>
                    </div>
                  </div>

                  {capacityStepsAvailable > 0 && (
                    <p className="text-xs text-emerald-800">
                      You already have {capacityStepsAvailable} unused
                      increment(s). Selecting an amount within your available
                      entitlement applies it without another payment.
                    </p>
                  )}
                </>
              ) : (
                <>
                  <div>
                    <p className="text-sm font-medium text-gray-900">
                      Additional Cash Vaults
                    </p>
                    <p className="mt-1 text-xs leading-5 text-gray-500">
                      Each additional vault costs ₦500. Each vault has its own
                      currency and balance.
                    </p>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-gray-600">
                      Number of additional vaults
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="20"
                      step="1"
                      value={additionalVaultQuantity}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        setAdditionalVaultQuantity(
                          Number.isFinite(value)
                            ? Math.min(20, Math.max(1, Math.floor(value)))
                            : 1
                        );
                      }}
                      className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                    />
                  </div>

                  <div className="border border-gray-200 p-4">
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="text-gray-500">
                        Additional vaults
                      </span>
                      <span className="font-medium text-gray-900">
                        {additionalVaultQuantity}
                      </span>
                    </div>
                    <div className="mt-3 flex justify-between gap-3 text-sm">
                      <span className="text-gray-500">Price</span>
                      <span className="font-semibold text-gray-950">
                        ₦{additionalVaultPrice.toLocaleString('en-NG')}
                      </span>
                    </div>
                  </div>
                </>
              )}

              <div className="border border-blue-100 bg-blue-50 p-3">
                <div className="flex items-start gap-2">
                  <Info size={16} className="mt-0.5 shrink-0 text-blue-700" />
                  <p className="text-xs leading-5 text-blue-800">
                    Your account is updated only after the payment provider
                    verifies payment and the server grants the entitlement.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-gray-200 px-5 py-4">
              <button
                type="button"
                onClick={closePurchaseReview}
                className="h-10 border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handlePurchaseContinue}
                disabled={saving}
                className="h-10 bg-emerald-900 px-5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {purchaseType === 'capacity' &&
                capacityStepsAvailable >= capacitySteps
                  ? 'Apply purchased capacity'
                  : purchaseType === 'vault' &&
                      availableAdditionalVaults >= additionalVaultQuantity
                    ? 'Create purchased vault'
                    : 'Continue to checkout'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Checkout */}
      {checkoutOpen && purchaseType && activeVaultIsOwned && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-5 py-6">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto border border-gray-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-gray-950">
                  {authorizationType
                    ? authorizationType === 'pin'
                      ? 'Card PIN authorization'
                      : 'OTP verification'
                    : 'Payment details'}
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  {authorizationType
                    ? 'Complete the additional verification required by your card issuer.'
                    : 'Choose how you want to pay for your Cash Vault add-on.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (saving) return;
                  setCheckoutOpen(false);
                  setAuthorizationType(null);
                  setPin('');
                  setOtp('');
                }}
                disabled={saving}
                aria-label="Close checkout"
                className="text-gray-400 hover:text-gray-700"
              >
                <X size={18} />
              </button>
            </div>

            {authorizationType ? (
              <div className="space-y-5 p-5">
                <div className="border border-emerald-100 bg-emerald-50 p-4">
                  <div className="flex items-start gap-3">
                    {authorizationType === 'pin' ? (
                      <KeyRound
                        size={19}
                        className="mt-0.5 text-emerald-800"
                      />
                    ) : (
                      <Smartphone
                        size={19}
                        className="mt-0.5 text-emerald-800"
                      />
                    )}
                    <div>
                      <p className="text-sm font-medium text-emerald-900">
                        {authorizationType === 'pin'
                          ? 'Enter your card PIN'
                          : 'Enter your one-time password'}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-emerald-800">
                        {authorizationType === 'pin'
                          ? 'Your PIN is encrypted in your browser before it is sent for authorization.'
                          : 'Enter the OTP sent to you by your bank or card issuer.'}
                      </p>
                    </div>
                  </div>
                </div>

                {authorizationType === 'pin' ? (
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-gray-600">
                      Card PIN
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={6}
                      value={pin}
                      onChange={(event) =>
                        setPin(event.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder="Enter card PIN"
                      className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-gray-600">
                      One-time password
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={8}
                      value={otp}
                      onChange={(event) =>
                        setOtp(event.target.value.replace(/\D/g, '').slice(0, 8))
                      }
                      placeholder="Enter OTP"
                      className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                    />
                  </div>
                )}

                <div className="flex justify-end gap-3 border-t border-gray-100 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthorizationType(null);
                      setPin('');
                      setOtp('');
                    }}
                    disabled={saving}
                    className="h-10 border border-gray-300 px-4 text-sm text-gray-700 hover:bg-gray-50"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={submitCardAuthorization}
                    disabled={saving}
                    className="flex h-10 items-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {saving && <Loader2 size={15} className="animate-spin" />}
                    Authorize payment
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-5 p-5">
                  {/* Customer details */}
                  <div>
                    <h3 className="mb-3 text-sm font-semibold text-gray-900">
                      Customer information
                    </h3>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-600">
                          First name *
                        </label>
                        <input
                          value={customer.firstName}
                          onChange={(event) =>
                            setCustomer((current) => ({
                              ...current,
                              firstName: event.target.value,
                            }))
                          }
                          className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-600">
                          Last name *
                        </label>
                        <input
                          value={customer.lastName}
                          onChange={(event) =>
                            setCustomer((current) => ({
                              ...current,
                              lastName: event.target.value,
                            }))
                          }
                          className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                        />
                      </div>
                    </div>

                    <div className="mt-3">
                      <label className="mb-1.5 block text-xs font-medium text-gray-600">
                        Address *
                      </label>
                      <input
                        value={customer.address}
                        onChange={(event) =>
                          setCustomer((current) => ({
                            ...current,
                            address: event.target.value,
                          }))
                        }
                        className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                      />
                    </div>

                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-600">
                          City *
                        </label>
                        <input
                          value={customer.city}
                          onChange={(event) =>
                            setCustomer((current) => ({
                              ...current,
                              city: event.target.value,
                            }))
                          }
                          className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-600">
                          State *
                        </label>
                        <input
                          value={customer.state}
                          onChange={(event) =>
                            setCustomer((current) => ({
                              ...current,
                              state: event.target.value,
                            }))
                          }
                          className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                        />
                      </div>
                    </div>

                    <div className="mt-3">
                      <label className="mb-1.5 block text-xs font-medium text-gray-600">
                        Postal code
                      </label>
                      <input
                        value={customer.postalCode}
                        onChange={(event) =>
                          setCustomer((current) => ({
                            ...current,
                            postalCode: event.target.value,
                          }))
                        }
                        className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                      />
                    </div>

                    <div className="mt-3">
                      <label className="mb-1.5 block text-xs font-medium text-gray-600">
                        Phone number *
                      </label>
                      <div className="flex gap-2">
                        <input
                          value={customer.countryCode}
                          onChange={(event) =>
                            setCustomer((current) => ({
                              ...current,
                              countryCode: event.target.value,
                            }))
                          }
                          className="h-11 w-24 border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                        />
                        <input
                          value={customer.phone}
                          onChange={(event) =>
                            setCustomer((current) => ({
                              ...current,
                              phone: event.target.value,
                            }))
                          }
                          placeholder="Phone number"
                          className="h-11 min-w-0 flex-1 border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Payment method */}
                  <div className="border-t border-gray-100 pt-5">
                    <h3 className="mb-3 text-sm font-semibold text-gray-900">
                      Payment method
                    </h3>

                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('card')}
                        className={`flex items-center gap-3 border p-3 text-left ${
                          paymentMethod === 'card'
                            ? 'border-emerald-900 bg-emerald-50'
                            : 'border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        <CreditCard
                          size={19}
                          className={
                            paymentMethod === 'card'
                              ? 'text-emerald-900'
                              : 'text-gray-500'
                          }
                        />
                        <span>
                          <span className="block text-sm font-medium text-gray-900">
                            Card
                          </span>
                          <span className="mt-0.5 block text-[11px] text-gray-500">
                            Debit or credit
                          </span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPaymentMethod('bank_transfer')}
                        className={`flex items-center gap-3 border p-3 text-left ${
                          paymentMethod === 'bank_transfer'
                            ? 'border-emerald-900 bg-emerald-50'
                            : 'border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        <Landmark
                          size={19}
                          className={
                            paymentMethod === 'bank_transfer'
                              ? 'text-emerald-900'
                              : 'text-gray-500'
                          }
                        />
                        <span>
                          <span className="block text-sm font-medium text-gray-900">
                            Bank transfer
                          </span>
                          <span className="mt-0.5 block text-[11px] text-gray-500">
                            Virtual account
                          </span>
                        </span>
                      </button>
                    </div>
                  </div>

                  {paymentMethod === 'card' && (
                    <div className="space-y-3 border-t border-gray-100 pt-5">
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-600">
                          Card number *
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="cc-number"
                          value={card.number}
                          onChange={(event) =>
                            setCard((current) => ({
                              ...current,
                              number: event.target.value
                                .replace(/[^\d\s]/g, '')
                                .slice(0, 23),
                            }))
                          }
                          placeholder="0000 0000 0000 0000"
                          className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-gray-600">
                            Expiry month *
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            autoComplete="cc-exp-month"
                            maxLength={2}
                            value={card.expiryMonth}
                            onChange={(event) =>
                              setCard((current) => ({
                                ...current,
                                expiryMonth: event.target.value
                                  .replace(/\D/g, '')
                                  .slice(0, 2),
                              }))
                            }
                            placeholder="MM"
                            className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-gray-600">
                            Expiry year *
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            autoComplete="cc-exp-year"
                            maxLength={4}
                            value={card.expiryYear}
                            onChange={(event) =>
                              setCard((current) => ({
                                ...current,
                                expiryYear: event.target.value
                                  .replace(/\D/g, '')
                                  .slice(0, 4),
                              }))
                            }
                            placeholder="YY"
                            className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-gray-600">
                            CVV *
                          </label>
                          <input
                            type="password"
                            inputMode="numeric"
                            autoComplete="cc-csc"
                            maxLength={4}
                            value={card.cvv}
                            onChange={(event) =>
                              setCard((current) => ({
                                ...current,
                                cvv: event.target.value
                                  .replace(/\D/g, '')
                                  .slice(0, 4),
                              }))
                            }
                            placeholder="CVV"
                            className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                          />
                        </div>
                      </div>

                      <div className="flex items-start gap-2 border border-emerald-100 bg-emerald-50 p-3">
                        <LockKeyhole
                          size={15}
                          className="mt-0.5 shrink-0 text-emerald-800"
                        />
                        <p className="text-xs leading-5 text-emerald-800">
                          Card details are encrypted in your browser before
                          being sent to the payment service. Monietar does not
                          store your card number or CVV.
                        </p>
                      </div>
                    </div>
                  )}

                  {paymentMethod === 'bank_transfer' && (
                    <div className="flex items-start gap-2 border border-blue-100 bg-blue-50 p-3">
                      <Landmark
                        size={16}
                        className="mt-0.5 shrink-0 text-blue-700"
                      />
                      <p className="text-xs leading-5 text-blue-800">
                        A temporary bank account will be generated for this
                        payment. Use the returned account details to complete
                        your transfer. Your entitlement is activated only
                        after payment verification.
                      </p>
                    </div>
                  )}

                  <div className="flex items-start gap-2 border border-gray-200 bg-gray-50 p-3">
                    <ShieldCheck
                      size={16}
                      className="mt-0.5 shrink-0 text-gray-600"
                    />
                    <p className="text-xs leading-5 text-gray-600">
                      Checkout currency is NGN. The server calculates the
                      final amount and confirms the payment before granting
                      your entitlement.
                    </p>
                  </div>
                </div>

                <div className="flex justify-end gap-3 border-t border-gray-200 px-5 py-4">
                  <button
                    type="button"
                    onClick={() => setCheckoutOpen(false)}
                    disabled={saving}
                    className="h-10 border border-gray-300 px-4 text-sm text-gray-700 hover:bg-gray-50"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={startPaygCheckout}
                    disabled={saving}
                    className="flex h-10 items-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {saving && <Loader2 size={15} className="animate-spin" />}
                    {paymentMethod === 'card'
                      ? 'Pay with card'
                      : 'Generate transfer account'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
