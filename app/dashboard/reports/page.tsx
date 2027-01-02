'use client';

import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  ChevronDown,
  Download,
  FileText,
  Landmark,
  PieChart,
  Receipt,
  TrendingDown,
  TrendingUp,
  Wallet,
  Lightbulb,
  Search,
  RefreshCw,
  Package,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  getDashboardCache,
  isDashboardCacheFresh,
  setDashboardCache,
} from '@/lib/dashboard-data-cache';
import {
  getUserOfflineSnapshot,
  saveUserOfflineSnapshot,
} from '@/lib/offline/store';
import { usePlanAccess } from '@/lib/use-plan-access';

type ReportPeriod = 'Today' | 'This week' | 'This month' | 'Last month' | 'This year' | 'All time';
type Currency = 'NGN' | 'XOF';
type Transaction = {
  id: string;
  user_id: string;
  type: string;
  amount: number | string;
  category: string | null;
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
  cash_vault_id: string | null;
};
type Vault = {
  id: string;
  name: string;
  currency: string | null;
  balance: number | string;
  capacity: number | string | null;
  capacity_limit: number | string | null;
  is_included: boolean | null;
  purchase_status: string | null;
};
type Range = { start: string | null; end: string };
type ReportsCache = {
  transactions: Transaction[];
  vaults: Vault[];
  reversedSaleTransactionIds: string[];
  correctedTransactionAmounts: Array<[string, number]>;
};

const BUSINESS_TIME_ZONE = 'Africa/Lagos';
const CURRENCIES: Currency[] = ['NGN', 'XOF'];
const PERIODS: ReportPeriod[] = ['Today', 'This week', 'This month', 'Last month', 'This year', 'All time'];
const toNumber = (v: number | string | null | undefined) => {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const currencyOf = (v: string | null | undefined): Currency | null => {
  const c = v?.trim().toUpperCase();
  return c === 'NGN' || c === 'XOF' ? c : null;
};
const dateKeyInLagos = (date = new Date()) => new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
}).format(date);
const shiftDateKey = (key: string, days: number) => {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
};
const monthStart = (key: string) => `${key.slice(0, 7)}-01`;
const yearStart = (key: string) => `${key.slice(0, 4)}-01-01`;
const getRange = (period: ReportPeriod, today = dateKeyInLagos()): Range => {
  const [y, m, d] = today.split('-').map(Number);
  switch (period) {
    case 'Today': return { start: today, end: today };
    case 'This week': {
      const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      return { start: shiftDateKey(today, -(weekday === 0 ? 6 : weekday - 1)), end: today };
    }
    case 'This month': return { start: monthStart(today), end: today };
    case 'Last month': {
      const firstThisMonth = monthStart(today);
      const lastDayPrevious = shiftDateKey(firstThisMonth, -1);
      return { start: monthStart(lastDayPrevious), end: lastDayPrevious };
    }
    case 'This year': return { start: yearStart(today), end: today };
    case 'All time': return { start: null, end: today };
  }
};
const previousRange = (period: ReportPeriod, current: Range): Range | null => {
  if (!current.start || period === 'All time') return null;
  if (period === 'Last month') {
    const previousMonthEnd = shiftDateKey(current.start, -1);
    return { start: monthStart(previousMonthEnd), end: previousMonthEnd };
  }
  const startDate = new Date(`${current.start}T00:00:00Z`);
  const endDate = new Date(`${current.end}T00:00:00Z`);
  const days = Math.round((endDate.getTime() - startDate.getTime()) / 86400000) + 1;
  const end = shiftDateKey(current.start, -1);
  return { start: shiftDateKey(end, -(days - 1)), end };
};
const transactionDay = (t: Transaction) => {
  // `date` is a Postgres DATE and should be compared as a calendar date, not parsed as local time.
  if (t.date && /^\d{4}-\d{2}-\d{2}/.test(t.date)) return t.date.slice(0, 10);
  if (t.created_at) return dateKeyInLagos(new Date(t.created_at));
  return null;
};
const inRange = (t: Transaction, range: Range) => {
  const day = transactionDay(t);
  if (!day || day > range.end) return false;
  return !range.start || day >= range.start;
};
const amountOf = (t: Transaction) => Math.abs(toNumber(t.amount));
const isIncome = (t: Transaction) => t.type?.toLowerCase() === 'income';
const isExpense = (t: Transaction) => t.type?.toLowerCase() === 'expense';
const isVaultMovement = (t: Transaction) => Boolean(t.cash_vault_id) || t.category?.trim().toLowerCase() === 'cash vault';
const formatCurrency = (amount: number, currency: Currency) => currency === 'XOF'
  ? `CFA ${Math.round(amount).toLocaleString('en-US')}`
  : `₦${amount.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatCompact = (amount: number, currency: Currency) => {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  const symbol = currency === 'XOF' ? 'CFA ' : '₦';
  if (abs >= 1_000_000) return `${sign}${symbol}${(abs / 1_000_000).toFixed(1)}m`;
  if (abs >= 1_000) return `${sign}${symbol}${Math.round(abs / 1_000)}k`;
  return `${sign}${symbol}${Math.round(abs)}`;
};
const percentageChange = (current: number, previous: number): number | null => {
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / Math.abs(previous)) * 100;
};
const formatPercent = (v: number | null) => v === null ? '—' : `${v > 0 ? '+' : ''}${Math.round(v)}%`;
const monthLabel = (key: string) => new Date(`${key}-01T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });

function Metric({ label, value, detail, icon: Icon, trend, positive }: {
  label: string; value: string; detail: string; icon: typeof Wallet; trend?: string; positive?: boolean;
}) {
  return <div className="border border-gray-200 bg-white p-5">
    <div className="mb-5 flex items-start justify-between">
      <div className="flex h-10 w-10 items-center justify-center border border-gray-200 bg-[#f8f8f8]"><Icon size={18} strokeWidth={1.7} className="text-emerald-900" /></div>
      {trend && <span className={`flex items-center gap-1 text-xs font-medium ${positive ? 'text-emerald-800' : 'text-red-700'}`}>{positive ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{trend}</span>}
    </div>
    <p className="text-sm text-gray-500">{label}</p>
    <p className="mt-1 break-words text-2xl font-semibold tracking-tight text-gray-950">{value}</p>
    <p className="mt-2 text-xs text-gray-500">{detail}</p>
  </div>;
}

function LockedExport({ title, description }: { title: string; description: string }) {
  return <div className="flex items-center gap-4 border border-gray-200 bg-white p-4 opacity-75">
    <div className="flex h-10 w-10 shrink-0 items-center justify-center border border-gray-200 bg-[#f8f8f8]"><Download size={17} className="text-emerald-900" /></div>
    <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-medium text-gray-900">{title}</p><span className="border border-gray-200 bg-[#f8f8f8] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-gray-500">Paid feature</span></div><p className="mt-1 text-xs text-gray-500">{description}</p></div>
  </div>;
}

export default function ReportsPage() {
  const supabase = useMemo(() => createClient(), []);
  const { features: planFeatures } = usePlanAccess();
  const hasLiveProfitLoss = planFeatures.live_profit_loss === true;
  const [selectedPeriod, setSelectedPeriod] = useState<ReportPeriod>('This month');
  const [selectedCurrency, setSelectedCurrency] = useState<Currency>('NGN');
  const [periodOpen, setPeriodOpen] = useState(false);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [reversedSaleTransactionIds, setReversedSaleTransactionIds] = useState<Set<string>>(new Set());
  const [correctedTransactionAmounts, setCorrectedTransactionAmounts] = useState<Map<string, number>>(new Map());
  const [vaults, setVaults] = useState<Vault[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [transactionType, setTransactionType] = useState<'all' | 'income' | 'expense'>('all');

  const loadData = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setError(null);
    const { data: { session }, error: authError } = await supabase.auth.getSession();
    const user = session?.user ?? null;
    if (authError || !user) {
      setError('Unable to load your account. Please refresh and try again.');
      setLoading(false);
      return;
    }
    const cacheKey = `reports:${user.id}`;
    const restoreSnapshot = (snapshot: ReportsCache) => {
      setTransactions(snapshot.transactions);
      setVaults(snapshot.vaults);
      setReversedSaleTransactionIds(
        new Set(snapshot.reversedSaleTransactionIds),
      );
      setCorrectedTransactionAmounts(
        new Map(snapshot.correctedTransactionAmounts),
      );
      setLoading(false);
    };
    const cached = getDashboardCache<ReportsCache>(cacheKey);
    if (cached) {
      restoreSnapshot(cached.value);
      if (!forceRefresh && isDashboardCacheFresh(cached)) return;
    } else {
      try {
        const savedSnapshot = await getUserOfflineSnapshot<ReportsCache>(
          user.id,
          'reports-page',
        );
        if (savedSnapshot) restoreSnapshot(savedSnapshot);
      } catch (cacheError) {
        console.error('Could not restore saved Reports data:', cacheError);
      }
    }
    const [transactionResult, vaultResult, saleReversalResult] = await Promise.all([
      supabase.from('transactions').select('id,user_id,type,amount,category,description,date,created_at,status,currency,exchange_rate,amount_base,reference,notes,is_deleted,source,cash_vault_id')
        .eq('user_id', user.id).eq('status', 'completed').or('is_deleted.is.null,is_deleted.eq.false')
        .in('currency', CURRENCIES).order('date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('cash_vaults').select('id,name,currency,balance,capacity,capacity_limit,is_included,purchase_status')
        .eq('user_id', user.id).eq('purchase_status', 'active').in('currency', CURRENCIES),
      supabase.from('sale_reversals').select('source_sale_transaction_id'),
    ]);
    if (transactionResult.error) {
      console.error('Reports transaction error:', transactionResult.error);
      setError('We could not load your financial activity. Please try again.');
      setLoading(false);
      return;
    }
    let loadedVaults: Vault[] = [];
    if (vaultResult.error) {
      // The business report can still work if vault data is temporarily unavailable.
      console.error('Reports Cash Vault error:', vaultResult.error);
      setVaults([]);
    } else {
      loadedVaults = (vaultResult.data || []) as Vault[];
      setVaults(loadedVaults);
    }
    if (saleReversalResult.error) {
      console.error('Reports sale correction error:', saleReversalResult.error);
      setError('We could not load corrected sales. Please try again.');
      setLoading(false);
      return;
    }
    const reversedSaleTransactionIds = (saleReversalResult.data ?? [])
      .map((row: { source_sale_transaction_id: string | null }) => row.source_sale_transaction_id)
      .filter((id: string | null): id is string => Boolean(id));
    setReversedSaleTransactionIds(new Set(reversedSaleTransactionIds));
    const correctionResult = await supabase
      .from('transaction_reversals')
      .select('original_transaction_id, corrected_amount, correction_version')
      .order('correction_version', { ascending: true });
    if (correctionResult.error) {
      console.error('Reports entry correction error:', correctionResult.error);
      setError('We could not load corrected entries. Please try again.');
      setLoading(false);
      return;
    }
    const correctedTransactionAmounts = (correctionResult.data ?? []).map((row: { original_transaction_id: string; corrected_amount: number | string; correction_version: number }) => [
      String(row.original_transaction_id), toNumber(row.corrected_amount),
    ] as [string, number]);
    setCorrectedTransactionAmounts(new Map(correctedTransactionAmounts));
    const loadedTransactions = ((transactionResult.data || []) as Transaction[])
      .filter(t => currencyOf(t.currency) !== null);
    setTransactions(loadedTransactions);
    const snapshot: ReportsCache = {
      transactions: loadedTransactions,
      vaults: loadedVaults,
      reversedSaleTransactionIds,
      correctedTransactionAmounts,
    };
    setDashboardCache<ReportsCache>(cacheKey, snapshot);
    void saveUserOfflineSnapshot(user.id, 'reports-page', snapshot).catch(
      (cacheError) => {
        console.error('Could not save Reports data for fast startup:', cacheError);
      },
    );
    setLoading(false);
  }, [supabase]);

  useEffect(() => { void loadData(); }, [loadData]);

  const today = dateKeyInLagos();
  const range = useMemo(() => getRange(selectedPeriod, today), [selectedPeriod, today]);
  const priorRange = useMemo(() => previousRange(selectedPeriod, range), [selectedPeriod, range]);
  const businessTransactions = useMemo(() => transactions.filter(t => !isVaultMovement(t)), [transactions]);
  const currencyTransactions = useMemo(() => businessTransactions.filter(t => currencyOf(t.currency) === selectedCurrency), [businessTransactions, selectedCurrency]);
  const currentTransactions = useMemo(() => currencyTransactions.filter(t => inRange(t, range)), [currencyTransactions, range]);
  const priorTransactions = useMemo(() => priorRange ? currencyTransactions.filter(t => inRange(t, priorRange)) : [], [currencyTransactions, priorRange]);
  const currentIncome = useMemo(() => currentTransactions.filter(isIncome).reduce((sum, t) => sum + amountOf(t), 0), [currentTransactions]);
  const currentExpenses = useMemo(() => currentTransactions.filter(isExpense).reduce((sum, t) => sum + amountOf(t), 0), [currentTransactions]);
  const previousIncome = useMemo(() => priorTransactions.filter(isIncome).reduce((sum, t) => sum + amountOf(t), 0), [priorTransactions]);
  const previousExpenses = useMemo(() => priorTransactions.filter(isExpense).reduce((sum, t) => sum + amountOf(t), 0), [priorTransactions]);
  const netResult = currentIncome - currentExpenses;
  const margin = currentIncome > 0 ? (netResult / currentIncome) * 100 : null;
  const incomeChange = priorRange ? percentageChange(currentIncome, previousIncome) : null;
  const expenseChange = priorRange ? percentageChange(currentExpenses, previousExpenses) : null;

  const expenseBreakdown = useMemo(() => {
    const groups = new Map<string, number>();
    currentTransactions.filter(isExpense).forEach(t => {
      const key = t.category?.trim() || 'Uncategorised';
      groups.set(key, (groups.get(key) || 0) + amountOf(t));
    });
    const total = [...groups.values()].reduce((sum, value) => sum + value, 0);
    return [...groups.entries()].map(([category, amount]) => ({ category, amount, percentage: total ? amount / total * 100 : 0 }))
      .sort((a, b) => b.amount - a.amount).slice(0, 7);
  }, [currentTransactions]);

  const salesSummary = useMemo(() => {
    const sales = currentTransactions.filter(t => isIncome(t) && (t.category || '').trim().toLowerCase() === 'sales' && !reversedSaleTransactionIds.has(t.id) && !correctedTransactionAmounts.has(t.id) && !t.reference?.startsWith('CORR-'));
    const correctedSales = currentTransactions.filter(t => isIncome(t) && (t.category || '').trim().toLowerCase() === 'sales' && correctedTransactionAmounts.has(t.id));
    const total = sales.reduce((sum, t) => sum + amountOf(t), 0)
      + correctedSales.reduce((sum, t) => sum + (correctedTransactionAmounts.get(t.id) ?? 0), 0);
    const count = sales.length + correctedSales.filter(t => (correctedTransactionAmounts.get(t.id) ?? 0) > 0).length;
    return { total, count, average: count ? total / count : 0 };
  }, [currentTransactions, reversedSaleTransactionIds, correctedTransactionAmounts]);

  const monthlyTrend = useMemo(() => {
    const [y, m] = today.split('-').map(Number);
    const buckets = Array.from({ length: 6 }, (_, i) => {
      const date = new Date(Date.UTC(y, m - 1 - (5 - i), 1));
      const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
      return { key, label: monthLabel(key), income: 0, expenses: 0 };
    });
    const map = new Map(buckets.map(b => [b.key, b]));
    currencyTransactions.forEach(t => {
      const day = transactionDay(t);
      if (!day) return;
      const bucket = map.get(day.slice(0, 7));
      if (!bucket) return;
      if (isIncome(t)) bucket.income += amountOf(t);
      if (isExpense(t)) bucket.expenses += amountOf(t);
    });
    return buckets;
  }, [currencyTransactions, today]);
  const maxTrend = Math.max(1, ...monthlyTrend.flatMap(b => [b.income, b.expenses]));
  const chartX = (index: number) => 36 + index * 528 / Math.max(1, monthlyTrend.length - 1);
  const chartY = (value: number) => 176 - (value / maxTrend) * 148;
  const areaPath = (key: 'income' | 'expenses') => {
    const points = monthlyTrend.map((bucket, index) => `${chartX(index)},${chartY(bucket[key])}`);
    return `M ${chartX(0)},176 L ${points.join(' L ')} L ${chartX(monthlyTrend.length - 1)},176 Z`;
  };
  const linePath = (key: 'income' | 'expenses') => monthlyTrend.map((bucket, index) => `${index ? 'L' : 'M'} ${chartX(index)},${chartY(bucket[key])}`).join(' ');
  const highestIncomeMonth = Math.max(0, ...monthlyTrend.map(b => b.income));
  const highestExpenseMonth = Math.max(0, ...monthlyTrend.map(b => b.expenses));

  const vaultsForCurrency = useMemo(() => vaults.filter(v => currencyOf(v.currency) === selectedCurrency), [vaults, selectedCurrency]);
  const vaultMovements = useMemo(() => transactions.filter(t => isVaultMovement(t) && currencyOf(t.currency) === selectedCurrency && inRange(t, range)), [transactions, selectedCurrency, range]);
  const vaultMoneyIn = vaultMovements.filter(isIncome).reduce((sum, t) => sum + amountOf(t), 0);
  const vaultMoneyOut = vaultMovements.filter(isExpense).reduce((sum, t) => sum + amountOf(t), 0);
  const vaultBalance = vaultsForCurrency.reduce((sum, v) => sum + toNumber(v.balance), 0);
  const vaultCapacity = vaultsForCurrency.reduce((sum, v) => sum + toNumber(v.capacity_limit ?? v.capacity), 0);

  const insights = useMemo(() => {
    const items: { title: string; body: string; icon: typeof Lightbulb }[] = [];
    if (priorRange && incomeChange !== null && currentIncome > 0) {
      items.push({ title: 'Income performance', body: `Recorded income ${incomeChange >= 0 ? 'increased' : 'decreased'} by ${Math.abs(Math.round(incomeChange))}% compared with the previous period.`, icon: TrendingUp });
    }
    if (expenseBreakdown[0]) {
      items.push({ title: 'Largest spending category', body: `${expenseBreakdown[0].category} accounts for ${Math.round(expenseBreakdown[0].percentage)}% of recorded spending in this period.`, icon: PieChart });
    }
    if (currentIncome > 0 && currentExpenses > currentIncome) {
      items.push({ title: 'Spending is above income', body: 'Recorded expenses are higher than recorded income for this period. Review the transactions contributing to this result.', icon: TrendingDown });
    } else if (currentIncome > 0 && margin !== null) {
      items.push({ title: 'Net operating margin', body: `Your recorded net operating margin for this period is ${Math.round(margin)}%.`, icon: Lightbulb });
    }
    return items.slice(0, 3);
  }, [priorRange, incomeChange, currentIncome, expenseBreakdown, currentExpenses, margin]);

  const filteredTransactions = useMemo(() => currentTransactions.filter(t => {
    if (transactionType === 'income' && !isIncome(t)) return false;
    if (transactionType === 'expense' && !isExpense(t)) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [t.description, t.category, t.reference, t.notes, t.source].some(v => v?.toLowerCase().includes(q));
  }), [currentTransactions, transactionType, search]);

  const hasAnyBusinessActivity = businessTransactions.length > 0;
  const hasCurrencyActivity = currencyTransactions.length > 0;
  const moneySourceLabel = 'Manual entries and imported statements';

  return <div className="min-h-screen bg-[#f1f1f1]">
    <div className="mx-auto max-w-[1600px] px-5 py-6 sm:px-8 lg:px-10 lg:py-8">
      <div className="mb-8 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
        <div>
          <div className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-emerald-900"><BarChart3 size={14} />Finance</div>
          <h1 className="text-3xl font-semibold tracking-tight text-gray-950 sm:text-4xl">Reports</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-500">Understand your business performance, spending patterns and cash position from the activity recorded in Monietar.</p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="flex h-11 border border-gray-300 bg-white">{CURRENCIES.map(c => <button key={c} type="button" onClick={() => setSelectedCurrency(c)} className={`px-4 text-xs font-semibold transition-colors ${selectedCurrency === c ? 'bg-emerald-900 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>{c}</button>)}</div>
          <div className="relative">
            <button type="button" onClick={() => setPeriodOpen(v => !v)} className="flex h-11 w-full items-center justify-between gap-8 border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 sm:w-auto"><span className="flex items-center gap-2"><CalendarDays size={16} />{selectedPeriod}</span><ChevronDown size={16} className={`transition-transform ${periodOpen ? 'rotate-180' : ''}`} /></button>
            {periodOpen && <div className="absolute right-0 top-12 z-30 w-full min-w-[180px] border border-gray-200 bg-white py-1 shadow-lg">{PERIODS.map(p => <button key={p} type="button" onClick={() => { setSelectedPeriod(p); setPeriodOpen(false); }} className={`block w-full px-4 py-2.5 text-left text-sm ${selectedPeriod === p ? 'bg-emerald-900 text-white' : 'text-gray-700 hover:bg-gray-50'}`}>{p}</button>)}</div>}
          </div>
          <button type="button" disabled className="flex h-11 cursor-not-allowed items-center justify-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white opacity-50" title="Report exports are available on eligible paid plans"><Download size={16} />Upgrade to export</button>
        </div>
      </div>

      <div className="mb-6 flex flex-col gap-2 border border-gray-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-xs text-gray-500"><Wallet size={14} className="text-emerald-900" /><span>Showing <strong className="text-gray-900">{selectedCurrency}</strong> transactions only. Sources: {moneySourceLabel}.</span></div>
        <div className="flex items-center gap-3"><p className="text-[11px] text-gray-400">Business timezone: Africa/Lagos</p><button type="button" onClick={() => void loadData(true)} disabled={loading} className="inline-flex items-center gap-1 text-xs font-medium text-emerald-900 disabled:opacity-50"><RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh</button></div>
      </div>

      {error && <div className="mb-6 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      {!loading && !error && !hasAnyBusinessActivity && <section className="border border-gray-200 bg-white"><div className="flex min-h-[340px] flex-col items-center justify-center px-6 py-16 text-center"><div className="mb-5 flex h-14 w-14 items-center justify-center border border-gray-200 bg-[#f8f8f8]"><BarChart3 size={24} className="text-emerald-900" /></div><h2 className="text-xl font-semibold text-gray-950">Your business reports will appear here</h2><p className="mt-2 max-w-md text-sm leading-6 text-gray-500">Record transactions manually or import a bank statement to see your income, expenses, operating result and spending patterns.</p><p className="mt-4 text-xs text-gray-400">Bank sync is currently unavailable. Reports use activity recorded or imported into Monietar.</p></div></section>}

      {!loading && !error && hasAnyBusinessActivity && !hasCurrencyActivity && <section className="mb-6 border border-gray-200 bg-white p-8 text-center"><h2 className="text-lg font-semibold text-gray-950">No {selectedCurrency} business activity</h2><p className="mt-2 text-sm text-gray-500">Your recorded business activity is in another currency. Switch currencies above to view it, or record/import a {selectedCurrency} transaction.</p></section>}

      {(loading || hasCurrencyActivity) && <>
        <section className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="col-span-full">
            <h2 className="text-base font-semibold text-gray-950">Profit &amp; Loss statement</h2>
            <p className="mt-1 text-xs text-gray-500">
              {hasLiveProfitLoss
                ? `Detailed analysis of your recorded ${selectedCurrency} activity.`
                : `Basic ${selectedCurrency} income, expenses, and net operating result for ${selectedPeriod.toLowerCase()}.`}
            </p>
          </div>
          <Metric label="Money in" value={loading ? '—' : formatCurrency(currentIncome, selectedCurrency)} detail={`${currentTransactions.filter(isIncome).length} recorded income transactions`} icon={TrendingUp} trend={hasLiveProfitLoss && priorRange ? formatPercent(incomeChange) : undefined} positive={incomeChange === null ? undefined : incomeChange >= 0} />
          <Metric label="Money out" value={loading ? '—' : formatCurrency(currentExpenses, selectedCurrency)} detail={`${currentTransactions.filter(isExpense).length} recorded expense transactions`} icon={TrendingDown} trend={hasLiveProfitLoss && priorRange ? formatPercent(expenseChange) : undefined} positive={expenseChange === null ? undefined : expenseChange <= 0} />
          <Metric label="Net operating result" value={loading ? '—' : formatCurrency(netResult, selectedCurrency)} detail="Recorded income minus recorded expenses" icon={PieChart} trend={hasLiveProfitLoss && margin !== null ? `${Math.round(margin)}% margin` : undefined} positive={netResult >= 0} />
          {hasLiveProfitLoss && (
            <Metric label="Net margin" value={loading ? '—' : margin === null ? '—' : `${margin.toFixed(1)}%`} detail={currentIncome > 0 ? 'Net result as a share of income' : 'Recorded income is needed to calculate margin'} icon={Wallet} />
          )}
        </section>

        {hasLiveProfitLoss ? (
          <>
        <section className="mb-6 border border-gray-200 bg-white">
          <div className="border-b border-gray-200 p-5"><div className="flex items-center gap-2"><Lightbulb size={17} className="text-emerald-900" /><h2 className="text-base font-semibold text-gray-950">Business insights</h2><span className="border border-emerald-100 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-emerald-800">Included</span></div><p className="mt-1 text-xs text-gray-500">Observations based on your recorded {selectedCurrency} activity for {selectedPeriod.toLowerCase()}.</p></div>
          <div className="grid gap-0 md:grid-cols-3">{loading ? <p className="p-5 text-sm text-gray-400">Analysing your activity...</p> : insights.length ? insights.map((item, i) => <div key={item.title} className={`p-5 ${i ? 'border-t border-gray-100 md:border-l md:border-t-0' : ''}`}><div className="mb-3 flex h-9 w-9 items-center justify-center border border-gray-200 bg-[#f8f8f8]"><item.icon size={17} className="text-emerald-900" /></div><h3 className="text-sm font-semibold text-gray-900">{item.title}</h3><p className="mt-1 text-xs leading-5 text-gray-500">{item.body}</p></div>) : <p className="p-5 text-sm text-gray-500">Add more completed transactions to unlock useful observations here.</p>}</div>
          <p className="border-t border-gray-100 px-5 py-3 text-[11px] text-gray-400">Insights are descriptive, not forecasts. They reflect recorded transactions and may not represent every business cost.</p>
        </section>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          <section className="border border-gray-200 bg-white">
            <div className="border-b border-gray-200 p-5"><h2 className="text-base font-semibold text-gray-950">Income and expenses trend</h2><p className="mt-1 text-xs text-gray-500">Monthly {selectedCurrency} activity over the last six calendar months, independent of the selected summary period.</p><div className="mt-3 flex items-center gap-4 text-xs text-gray-500"><span className="flex items-center gap-2"><span className="h-2 w-2 bg-emerald-900" />Money in</span><span className="flex items-center gap-2"><span className="h-2 w-2 bg-gray-300" />Money out</span></div></div>
            <div className="p-5">{loading ? <div className="flex h-[250px] items-center justify-center text-sm text-gray-400">Loading trend...</div> : <><div className="w-full"><svg viewBox="0 0 600 200" preserveAspectRatio="none" role="img" aria-label={`Area chart comparing monthly ${selectedCurrency} income and expenses for the last six months`} className="h-[220px] w-full overflow-visible">{[28, 77, 126, 176].map(y => <line key={y} x1="36" x2="564" y1={y} y2={y} stroke="#e5e7eb" strokeDasharray="3 5" />)}<path d={areaPath('expenses')} fill="#9ca3af" fillOpacity="0.20" /><path d={areaPath('income')} fill="#065f46" fillOpacity="0.18" /><path d={linePath('expenses')} fill="none" stroke="#9ca3af" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /><path d={linePath('income')} fill="none" stroke="#065f46" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />{monthlyTrend.map((b, i) => <g key={b.key}><circle cx={chartX(i)} cy={chartY(b.income)} r="4" fill="#065f46" stroke="white" strokeWidth="2"><title>{`${b.label} money in: ${formatCurrency(b.income, selectedCurrency)}`}</title></circle><circle cx={chartX(i)} cy={chartY(b.expenses)} r="4" fill="#9ca3af" stroke="white" strokeWidth="2"><title>{`${b.label} money out: ${formatCurrency(b.expenses, selectedCurrency)}`}</title></circle></g>)}</svg><div className="mt-2 grid grid-cols-6">{monthlyTrend.map(b => <p key={b.key} className="text-center text-[11px] text-gray-500">{b.label}</p>)}</div></div><div className="mt-5 grid grid-cols-2 gap-4 border-t border-gray-100 pt-4 sm:grid-cols-3"><div><p className="text-xs text-gray-500">Highest monthly income</p><p className="mt-1 text-sm font-semibold text-gray-950">{formatCompact(highestIncomeMonth, selectedCurrency)}</p></div><div><p className="text-xs text-gray-500">Highest monthly spending</p><p className="mt-1 text-sm font-semibold text-gray-950">{formatCompact(highestExpenseMonth, selectedCurrency)}</p></div><div><p className="text-xs text-gray-500">Current period margin</p><p className="mt-1 text-sm font-semibold text-emerald-900">{margin === null ? '—' : `${Math.round(margin)}%`}</p></div></div></>}</div>
          </section>
          <section className="border border-gray-200 bg-white"><div className="border-b border-gray-200 p-5"><h2 className="text-base font-semibold text-gray-950">Spending breakdown</h2><p className="mt-1 text-xs text-gray-500">Where your {selectedCurrency} expenses went during {selectedPeriod.toLowerCase()}.</p></div><div className="p-5">{loading ? <p className="py-10 text-center text-sm text-gray-400">Loading spending...</p> : expenseBreakdown.length ? <div className="space-y-5">{expenseBreakdown.map(item => <div key={item.category}><div className="mb-2 flex items-center justify-between gap-3"><span className="text-sm text-gray-700">{item.category}</span><span className="text-sm font-medium text-gray-900">{formatCurrency(item.amount, selectedCurrency)}</span></div><div className="h-2 bg-gray-100"><div className="h-full bg-emerald-900" style={{ width: `${Math.max(item.percentage, 2)}%` }} /></div><p className="mt-1 text-right text-[11px] text-gray-400">{item.percentage.toFixed(1)}% of spending</p></div>)}</div> : <div className="py-10 text-center"><p className="text-sm font-medium text-gray-700">No spending recorded</p><p className="mt-1 text-xs text-gray-400">Expense categories will appear when you record expenses.</p></div>}</div></section>
        </div>
          </>
        ) : (
          <section className="mb-6 border border-emerald-100 bg-emerald-50 p-5">
            <h2 className="text-sm font-semibold text-emerald-950">
              Unlock detailed Profit &amp; Loss insights
            </h2>
            <p className="mt-1 text-sm leading-6 text-emerald-900">
              Growing Merchant and Borderless Pro include net margin,
              period comparisons, income and expense trends, spending
              breakdowns, and detailed business insights.
            </p>
            <a
              href="/pricing"
              className="mt-3 inline-flex text-sm font-semibold text-emerald-950 underline underline-offset-4"
            >
              Compare plans
            </a>
          </section>
        )}

        <div className="mt-6 grid gap-6 xl:grid-cols-2">
          <section className="border border-gray-200 bg-white"><div className="border-b border-gray-200 p-5"><div className="flex items-center gap-2"><Receipt size={17} className="text-emerald-900" /><h2 className="text-base font-semibold text-gray-950">Sales performance</h2></div><p className="mt-1 text-xs text-gray-500">Income recorded under the Sales category for the selected period.</p></div><div className="grid grid-cols-3 divide-x divide-gray-100 p-5"><div className="pr-3"><p className="text-xs text-gray-500">Sales revenue</p><p className="mt-1 break-words text-lg font-semibold text-gray-950">{loading ? '—' : formatCompact(salesSummary.total, selectedCurrency)}</p></div><div className="px-3"><p className="text-xs text-gray-500">Sales records</p><p className="mt-1 text-lg font-semibold text-gray-950">{loading ? '—' : salesSummary.count.toLocaleString()}</p></div><div className="pl-3"><p className="text-xs text-gray-500">Average sale</p><p className="mt-1 break-words text-lg font-semibold text-gray-950">{loading ? '—' : formatCompact(salesSummary.average, selectedCurrency)}</p></div></div><p className="border-t border-gray-100 px-5 py-3 text-[11px] text-gray-400">Sales insights depend on sales transactions being recorded with the Sales category. This is not a product-level inventory report.</p></section>

          <section className="border border-gray-200 bg-white"><div className="border-b border-gray-200 p-5"><div className="flex items-center gap-2"><Wallet size={17} className="text-emerald-900" /><h2 className="text-base font-semibold text-gray-950">Cash Vault overview</h2></div><p className="mt-1 text-xs text-gray-500">Physical cash balances are shown separately from business income and expenses.</p></div><div className="p-5"><div className="mb-4"><p className="text-xs text-gray-500">Current recorded vault balance</p><p className="mt-1 text-2xl font-semibold text-gray-950">{loading ? '—' : formatCurrency(vaultBalance, selectedCurrency)}</p><p className="mt-1 text-xs text-gray-400">Across {vaultsForCurrency.length} active {vaultsForCurrency.length === 1 ? 'vault' : 'vaults'} denominated in {selectedCurrency}.</p></div><div className="grid grid-cols-2 gap-3"><div className="bg-[#f8f8f8] p-3"><p className="text-xs text-gray-500">Cash received</p><p className="mt-1 text-sm font-semibold text-emerald-800">{loading ? '—' : formatCurrency(vaultMoneyIn, selectedCurrency)}</p><p className="mt-1 text-[11px] text-gray-400">Selected period</p></div><div className="bg-[#f8f8f8] p-3"><p className="text-xs text-gray-500">Cash spent</p><p className="mt-1 text-sm font-semibold text-red-700">{loading ? '—' : formatCurrency(vaultMoneyOut, selectedCurrency)}</p><p className="mt-1 text-[11px] text-gray-400">Selected period</p></div></div>{vaultsForCurrency.length > 0 && <div className="mt-4 space-y-3">{vaultsForCurrency.map(v => { const capacity = toNumber(v.capacity_limit ?? v.capacity); const balance = toNumber(v.balance); const used = capacity > 0 ? Math.min(100, balance / capacity * 100) : 0; return <div key={v.id}><div className="mb-1 flex justify-between gap-3 text-xs"><span className="font-medium text-gray-700">{v.name}</span><span className="text-gray-500">{formatCurrency(balance, selectedCurrency)} / {formatCurrency(capacity, selectedCurrency)}</span></div><div className="h-2 bg-gray-100"><div className="h-full bg-emerald-900" style={{ width: `${used}%` }} /></div></div>; })}</div>}<p className="mt-4 text-[11px] text-gray-400">Vault balance is read from Cash Vault records. Cash Vault movements are excluded from business income and expenses.</p></div></section>
        </div>

        <section className="mt-6 border border-gray-200 bg-white"><div className="border-b border-gray-200 p-5"><div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><div><h2 className="text-base font-semibold text-gray-950">Transaction analysis</h2><p className="mt-1 text-xs text-gray-500">Inspect the completed business transactions behind this report.</p></div><span className="text-xs text-gray-400">{filteredTransactions.length} matching records</span></div><div className="mt-4 flex flex-col gap-3 sm:flex-row"><div className="relative flex-1"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search description, category or reference" className="h-10 w-full border border-gray-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-emerald-800" /></div><select value={transactionType} onChange={e => setTransactionType(e.target.value as 'all' | 'income' | 'expense')} className="h-10 border border-gray-200 bg-white px-3 text-sm text-gray-700 outline-none focus:border-emerald-800"><option value="all">All transactions</option><option value="income">Money in</option><option value="expense">Money out</option></select></div></div>
          <div className="overflow-x-auto">{loading ? <p className="p-8 text-center text-sm text-gray-400">Loading transactions...</p> : filteredTransactions.length ? <table className="w-full min-w-[680px] text-left"><thead className="bg-[#f8f8f8] text-[11px] uppercase tracking-wide text-gray-500"><tr><th className="px-5 py-3 font-medium">Date</th><th className="px-5 py-3 font-medium">Description</th><th className="px-5 py-3 font-medium">Category</th><th className="px-5 py-3 font-medium">Source</th><th className="px-5 py-3 text-right font-medium">Amount</th></tr></thead><tbody className="divide-y divide-gray-100">{filteredTransactions.slice(0, 100).map(t => <tr key={t.id} className="text-sm"><td className="whitespace-nowrap px-5 py-3 text-gray-500">{transactionDay(t) || '—'}</td><td className="max-w-[260px] truncate px-5 py-3 font-medium text-gray-900">{t.description?.trim() || 'Transaction'}</td><td className="px-5 py-3 text-gray-600">{t.category || 'Uncategorised'}</td><td className="px-5 py-3 text-gray-500">{t.source === 'statement_import' ? 'Statement import' : t.source === 'manual' || !t.source ? 'Manual entry' : 'Recorded transaction'}</td><td className={`whitespace-nowrap px-5 py-3 text-right font-semibold ${isIncome(t) ? 'text-emerald-800' : 'text-red-700'}`}>{isIncome(t) ? '+' : isExpense(t) ? '−' : ''}{formatCurrency(amountOf(t), selectedCurrency)}</td></tr>)}</tbody></table> : <p className="p-8 text-center text-sm text-gray-500">No transactions match these filters.</p>}</div>
          {!loading && filteredTransactions.length > 100 && <p className="border-t border-gray-100 px-5 py-3 text-xs text-gray-400">Showing the first 100 matching transactions. Refine your search to find a specific record.</p>}
        </section>

        <section className="mt-6 border border-gray-200 bg-white"><div className="border-b border-gray-200 p-5"><div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-base font-semibold text-gray-950">Download your report</h2><p className="mt-1 text-xs text-gray-500">Your financial information remains viewable inside Monietar on the Free Plan.</p></div><span className="w-fit border border-gray-200 bg-[#f8f8f8] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wide text-gray-500">Paid export feature</span></div></div><div className="grid gap-3 p-5 md:grid-cols-2"><LockedExport title="Transaction report" description={`Export your recorded ${selectedCurrency} transactions as a CSV file.`} /><LockedExport title="Business activity report" description={`Download an organised report of ${selectedCurrency} income and expenses.`} /></div></section>

        <div className="mt-6 flex flex-col gap-2 border-t border-gray-200 pt-5 text-xs text-gray-500 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-center gap-2"><Landmark size={14} />Reports reflect completed transactions recorded in Monietar.</div><p className="text-gray-400">Bank sync is currently on hold. Cash Vault activity is reported separately.</p></div>
      </>}
    </div>
  </div>;
}
