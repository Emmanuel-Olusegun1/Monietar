
'use client';

import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  enqueueOfflineEntry,
  type OfflineEntry,
} from '@/lib/offline/store';
import { syncOfflineEntries } from '@/lib/offline/sync';

import {
  Activity,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';

type Sale = {
  id: string;
  product_id: string | null;
  transaction_id: string | null;
  credit_sale_id: string | null;
  quantity: number;
  unit_price: number;
  total_amount: number;
  currency: string;
  status: string;
  sale_date: string;
  customer_name: string | null;
  customer_reference: string | null;
  notes: string | null;
  created_at: string;
  user_id: string;
  product?: {
    id: string;
    name: string;
  } | null;
};

type SaleGroup = {
  id: string;
  transactionId: string | null;
  creditSaleId: string | null;
  items: Sale[];
  productNames: string[];
  totalAmount: number;
  totalQuantity: number;
  currency: string;
  status: string;
  saleDate: string;
  customerName: string | null;
  customerReference: string | null;
  notes: string | null;
  createdAt: string;
};

type ApiResponse = {
  success: boolean;
  message?: string;
  data?: {
    sales: Sale[];
    products: Product[];
    vaults: CashVault[];
    customersOwing: CustomerOwing[];
    business: { id: string };
  };
};

type Product = {
  id: string;
  name: string;
  sku: string | null;
  selling_price: number;
  currency: string;
  available_stock: number | null;
  is_service: boolean;
};

type CartItem = {
  productId: string;
  productName: string;
  quantity: string;
  unitPrice: number;
  currency: string;
  isService: boolean;
  availableStock: number | null;
};

type CashVault = {
  id: string;
  name: string;
  currency: string;
  accepts_new_entries: boolean;
};

type CustomerOwing = {
  id: string;
  customer_name: string;
  customer_phone: string | null;
  currency: string;
  total_amount: number;
  paid_amount: number;
  balance_due: number;
  sale_date: string;
  due_date: string | null;
};

type DateFilter =
  | 'all'
  | 'today'
  | 'this-week'
  | 'this-month'
  | 'last-month';

const PAGE_SIZE = 15;

const formatMoney = (
  amount: number,
  currency: string
) => {
  try {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: currency || 'NGN',
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency || 'NGN'} ${amount.toLocaleString()}`;
  }
};

const formatDate = (value: string) => {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
};

const formatDateTime = (value: string) => {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
};

const getDateRange = (filter: DateFilter) => {
  const now = new Date();

  const start = new Date(now);
  const end = new Date(now);

  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);

  if (filter === 'today') {
    return { start, end };
  }

  if (filter === 'this-week') {
    const day = start.getDay();
    const difference = day === 0 ? 6 : day - 1;

    start.setDate(start.getDate() - difference);

    return { start, end };
  }

  if (filter === 'this-month') {
    start.setDate(1);

    return { start, end };
  }

  if (filter === 'last-month') {
    start.setDate(1);
    start.setMonth(start.getMonth() - 1);

    end.setDate(0);
    end.setHours(23, 59, 59, 999);

    return { start, end };
  }

  return null;
};

export default function AssistantSalesPage() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [vaults, setVaults] = useState<CashVault[]>([]);
  const [customersOwing, setCustomersOwing] = useState<CustomerOwing[]>([]);
  const [businessId, setBusinessId] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [selectedSale, setSelectedSale] = useState<SaleGroup | null>(null);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [saleType, setSaleType] = useState<'paid' | 'credit'>('paid');
  const [creditTotalOnly, setCreditTotalOnly] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerReference, setCustomerReference] = useState('');
  const [saleDate, setSaleDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [cashAmount, setCashAmount] = useState('0');
  const [transferAmount, setTransferAmount] = useState('0');
  const [cashVaultId, setCashVaultId] = useState('');
  const [exchangeRate, setExchangeRate] = useState('1');
  const [creditTotal, setCreditTotal] = useState('');
  const [creditDueDate, setCreditDueDate] = useState('');
  const [recording, setRecording] = useState(false);
  const [recordError, setRecordError] = useState('');
  const [recordNotice, setRecordNotice] = useState('');
  const [paymentTarget, setPaymentTarget] = useState<CustomerOwing | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentVaultId, setPaymentVaultId] = useState('');
  const [paymentMethodForDebt, setPaymentMethodForDebt] = useState<'cash' | 'transfer'>('cash');

  const selectedProduct = products.find(
    (product) => product.id === selectedProductId,
  );
  const cartCurrency = cartItems[0]?.currency ?? 'NGN';
  const cartTotal = useMemo(
    () =>
      cartItems.reduce(
        (total, item) =>
          total + Number(item.quantity || 0) * item.unitPrice,
        0,
      ),
    [cartItems],
  );
  const creditSaleTotal = creditTotalOnly
    ? Number(creditTotal || 0)
    : cartTotal;

  const loadSales = useCallback(async (silent = false) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError('');

    try {
      const response = await fetch('/api/assistant/sales', {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      const result = (await response.json()) as ApiResponse;

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Unable to load sales.'
        );
      }

      setSales(result.data?.sales ?? []);
      setProducts(result.data?.products ?? []);
      setVaults(result.data?.vaults ?? []);
      setCustomersOwing(result.data?.customersOwing ?? []);
      setBusinessId(result.data?.business.id ?? '');
    } catch (err) {
      console.error('Assistant sales error:', err);

      setError(
        err instanceof Error
          ? err.message
          : 'Something went wrong while loading sales.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  const saleGroups = useMemo(() => {
    const grouped = new Map<string, SaleGroup>();

    for (const sale of sales) {
      const key = sale.credit_sale_id
        ? `credit-${sale.credit_sale_id}`
        : sale.transaction_id ?? `legacy-${sale.id}`;
      const existing = grouped.get(key);

      if (existing) {
        existing.items.push(sale);
        existing.totalAmount += Number(sale.total_amount) || 0;
        existing.totalQuantity += Number(sale.quantity) || 0;
        const productName = sale.product?.name || 'Deleted product';
        if (!existing.productNames.includes(productName)) {
          existing.productNames.push(productName);
        }
        continue;
      }

      const productName = sale.product?.name || 'Deleted product';
      grouped.set(key, {
        id: key,
        transactionId: sale.transaction_id,
        creditSaleId: sale.credit_sale_id,
        items: [sale],
        productNames: [productName],
        totalAmount: Number(sale.total_amount) || 0,
        totalQuantity: Number(sale.quantity) || 0,
        currency: sale.currency,
        status: sale.status,
        saleDate: sale.sale_date,
        customerName: sale.customer_name,
        customerReference: sale.customer_reference,
        notes: sale.notes,
        createdAt: sale.created_at,
      });
    }

    return [...grouped.values()].sort(
      (a, b) =>
        new Date(b.saleDate).getTime() - new Date(a.saleDate).getTime(),
    );
  }, [sales]);

  const filteredSales = useMemo(() => {
    let result = [...saleGroups];

    if (statusFilter !== 'all') {
      result = result.filter(
        (sale) => sale.status?.toLowerCase() === statusFilter,
      );
    }

    if (dateFilter !== 'all') {
      const range = getDateRange(dateFilter);

      if (range) {
        result = result.filter((sale) => {
          const date = new Date(sale.saleDate);

          return (
            date >= range.start &&
            date <= range.end
          );
        });
      }
    }

    const query = search.trim().toLowerCase();

    if (query) {
      result = result.filter((sale) => {
        const searchable = [
          ...sale.productNames,
          sale.customerName,
          sale.customerReference,
          sale.transactionId,
          sale.creditSaleId,
          sale.notes,
          sale.status,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        return searchable.includes(query);
      });
    }

    return result.sort(
      (a, b) =>
        new Date(b.saleDate).getTime() -
        new Date(a.saleDate).getTime(),
    );
  }, [saleGroups, statusFilter, dateFilter, search]);

  const totals = useMemo(() => {
    const completed = filteredSales.filter(
      (sale) => sale.status?.toLowerCase() === 'completed'
    );

    return {
      revenue: completed.reduce(
        (sum, sale) =>
          sum + sale.totalAmount,
        0
      ),
      units: completed.reduce(
        (sum, sale) =>
          sum + sale.totalQuantity,
        0
      ),
      count: filteredSales.length,
      completedCount: completed.length,
    };
  }, [filteredSales]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredSales.length / PAGE_SIZE)
  );

  const paginatedSales = filteredSales.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, dateFilter]);

  const clearFilters = () => {
    setSearch('');
    setDateFilter('all');
    setStatusFilter('all');
    setPage(1);
  };

  async function currentUserId() {
    const {
      data: { user },
      error: authError,
    } = await createClient().auth.getUser();

    if (authError) throw authError;
    if (!user) throw new Error('Sign in before recording a sale.');
    return user.id;
  }

  async function queueAndSync(entry: OfflineEntry) {
    await enqueueOfflineEntry(entry);
    if (navigator.onLine) {
      await syncOfflineEntries(entry.userId, entry.businessId);
    }
    await loadSales(true);
    setRecordNotice(
      navigator.onLine
        ? 'Entry saved. If syncing is delayed, it remains safely queued on this device.'
        : 'Entry saved on this device and will sync when you are online.',
    );
  }

  function addSelectedProduct() {
    if (!selectedProduct) {
      setRecordError('Choose a product to add to the sale.');
      return;
    }
    if (
      saleType === 'credit' &&
      !creditTotalOnly &&
      selectedProduct.currency !== 'NGN'
    ) {
      setRecordError('Credit sales with products are currently NGN-only.');
      return;
    }

    const amount = Number(quantity);
    if (!Number.isFinite(amount) || amount <= 0) {
      setRecordError('Enter a valid quantity.');
      return;
    }
    if (!selectedProduct.is_service && !Number.isInteger(amount)) {
      setRecordError('Product quantities must be whole numbers.');
      return;
    }
    if (
      cartItems.length > 0 &&
      selectedProduct.currency !== cartCurrency
    ) {
      setRecordError('Products in one sale must use the same currency.');
      return;
    }

    const currentQuantity = Number(
      cartItems.find((item) => item.productId === selectedProduct.id)
        ?.quantity ?? 0,
    );
    const nextQuantity = currentQuantity + amount;
    if (
      !selectedProduct.is_service &&
      nextQuantity > Number(selectedProduct.available_stock ?? 0)
    ) {
      setRecordError('There is not enough available stock for this sale.');
      return;
    }

    setCartItems((current) => {
      const existingItem = current.find(
        (item) => item.productId === selectedProduct.id,
      );
      if (existingItem) {
        return current.map((item) =>
          item.productId === selectedProduct.id
            ? { ...item, quantity: String(nextQuantity) }
            : item,
        );
      }

      return [
        ...current,
        {
          productId: selectedProduct.id,
          productName: selectedProduct.name,
          quantity: String(amount),
          unitPrice: Number(selectedProduct.selling_price),
          currency: selectedProduct.currency,
          isService: selectedProduct.is_service,
          availableStock: selectedProduct.available_stock,
        },
      ];
    });
    if (selectedProduct.currency === 'XOF' && exchangeRate === '1') {
      setExchangeRate('');
    } else if (selectedProduct.currency === 'NGN') {
      setExchangeRate('1');
    }
    setRecordError('');
    setQuantity('1');
  }

  async function submitPaidSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cash = Number(cashAmount);
    const transfer = Number(transferAmount);

    if (!businessId || cartItems.length === 0) {
      setRecordError('Add at least one product to the sale.');
      return;
    }

    if (
      cartItems.some((item) => {
        const amount = Number(item.quantity);
        return (
          !Number.isFinite(amount) ||
          amount <= 0 ||
          (!item.isService &&
            (!Number.isInteger(amount) ||
              amount > Number(item.availableStock ?? 0)))
        );
      })
    ) {
      setRecordError('Check the quantities and available stock in the sale.');
      return;
    }

    if (
      !Number.isFinite(cash) ||
      !Number.isFinite(transfer) ||
      cash < 0 ||
      transfer < 0 ||
      Math.abs(cash + transfer - cartTotal) > 0.01
    ) {
      setRecordError('Cash and transfer amounts must add up to the sale total.');
      return;
    }

    if (cash > 0 && !cashVaultId) {
      setRecordError('Choose an assigned Cash Vault for the cash payment.');
      return;
    }
    const rate =
      cartCurrency === 'NGN' ? 1 : Number(exchangeRate);
    if (!Number.isFinite(rate) || rate <= 0) {
      setRecordError('Enter the actual NGN-per-XOF exchange rate.');
      return;
    }

    setRecording(true);
    setRecordError('');
    setRecordNotice('');

    try {
      const userId = await currentUserId();
      const entry: OfflineEntry = {
        id: crypto.randomUUID(),
        userId,
        businessId,
        kind: 'inventory_sale',
        recordedAt: new Date().toISOString(),
        businessDate: saleDate,
        status: 'waiting',
        payload: {
          items: cartItems.map((item) => ({
            product_id: item.productId,
            product_name: item.productName,
            quantity: Number(item.quantity),
            unit_price: item.unitPrice,
          })),
          currency: cartCurrency,
          exchange_rate: rate,
          customer_name: customerName.trim() || null,
          customer_reference: customerReference.trim() || null,
          notes: null,
          cash_amount: cash,
          transfer_amount: transfer,
          cash_vault_id: cash > 0 ? cashVaultId : null,
          recorded_offline: !navigator.onLine,
        },
        syncedAt: null,
        error: null,
      };

      await queueAndSync(entry);
      setCartItems([]);
      setCustomerName('');
      setCustomerReference('');
      setQuantity('1');
      setCashAmount('0');
      setTransferAmount('0');
      setCashVaultId('');
      setExchangeRate('1');
    } catch (error) {
      setRecordError(
        error instanceof Error ? error.message : 'The sale could not be saved.',
      );
    } finally {
      setRecording(false);
    }
  }

  async function submitCreditSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const total = creditSaleTotal;
    const name = customerName.trim();
    const cash = Number(cashAmount);
    const transfer = Number(transferAmount);
    const totalOnly = creditTotalOnly;

    if (!businessId || !name) {
      setRecordError('Enter the customer name before recording a credit sale.');
      return;
    }
    if (!Number.isFinite(total) || total <= 0) {
      setRecordError('Enter a valid credit sale total.');
      return;
    }
    if (!totalOnly && cartItems.length === 0) {
      setRecordError('Add at least one product to the credit sale.');
      return;
    }
    if (!totalOnly && cartCurrency !== 'NGN') {
      setRecordError('Credit sales with products are currently NGN-only.');
      return;
    }
    if (
      !totalOnly &&
      cartItems.some((item) => {
        const amount = Number(item.quantity);
        return (
          !Number.isFinite(amount) ||
          amount <= 0 ||
          (!item.isService &&
            (!Number.isInteger(amount) ||
              amount > Number(item.availableStock ?? 0)))
        );
      })
    ) {
      setRecordError('Check the credit-sale quantities and available stock.');
      return;
    }
    if (
      !Number.isFinite(cash) ||
      !Number.isFinite(transfer) ||
      cash < 0 ||
      transfer < 0 ||
      cash + transfer > total
    ) {
      setRecordError('Initial payments cannot exceed the credit sale total.');
      return;
    }
    if (cash > 0 && !cashVaultId) {
      setRecordError('Choose an assigned Cash Vault for the cash payment.');
      return;
    }
    if (creditDueDate && creditDueDate < saleDate) {
      setRecordError('The due date cannot be before the sale date.');
      return;
    }

    setRecording(true);
    setRecordError('');
    setRecordNotice('');

    try {
      const userId = await currentUserId();
      const id = crypto.randomUUID();
      const items = totalOnly
        ? []
        : cartItems.map((item) => ({
            product_id: item.productId,
            product_name: item.productName,
            quantity: Number(item.quantity),
            unit_price: item.unitPrice,
          }));
      const entry: OfflineEntry = {
        id,
        userId,
        businessId,
        kind: 'credit_sale',
        recordedAt: new Date().toISOString(),
        businessDate: saleDate,
        status: 'waiting',
        payload: {
          total_only: totalOnly,
          total_amount: total,
          currency: totalOnly ? 'NGN' : cartCurrency,
          customer_name: name,
          customer_phone: customerPhone.trim() || null,
          due_date: creditDueDate || null,
          notes: null,
          items,
          cash_amount: cash,
          transfer_amount: transfer,
          rpc_args: totalOnly
            ? {
                p_business_id: businessId,
                p_total_amount: total,
                p_currency: 'NGN',
                p_customer_name: name,
                p_customer_phone: customerPhone.trim() || null,
                p_sale_date: saleDate,
                p_due_date: creditDueDate || null,
                p_initial_cash_amount: cash,
                p_initial_transfer_amount: transfer,
                p_cash_vault_id: cash > 0 ? cashVaultId : null,
                p_notes: null,
              }
            : {
                p_items: items,
                p_currency: cartCurrency,
                p_customer_name: name,
                p_customer_phone: customerPhone.trim() || null,
                p_sale_date: saleDate,
                p_due_date: creditDueDate || null,
                p_initial_paid: 0,
                p_cash_vault_id: cash > 0 ? cashVaultId : null,
                p_notes: null,
                p_initial_cash_amount: cash,
                p_initial_transfer_amount: transfer,
                p_account_id: null,
              },
        },
        syncedAt: null,
        error: null,
      };

      await queueAndSync(entry);
      setCartItems([]);
      setCustomerName('');
      setCustomerPhone('');
      setCreditTotal('');
      setCreditDueDate('');
      setCreditTotalOnly(false);
      setCashAmount('0');
      setTransferAmount('0');
      setCashVaultId('');
    } catch (error) {
      setRecordError(
        error instanceof Error
          ? error.message
          : 'The credit sale could not be saved.',
      );
    } finally {
      setRecording(false);
    }
  }

  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paymentTarget || !businessId) return;

    const amount = Number(paymentAmount);
    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > paymentTarget.balance_due
    ) {
      setRecordError('Enter a payment up to the outstanding balance.');
      return;
    }
    if (paymentMethodForDebt === 'cash' && !paymentVaultId) {
      setRecordError('Choose an assigned Cash Vault for the cash payment.');
      return;
    }

    setRecording(true);
    setRecordError('');
    setRecordNotice('');

    try {
      const userId = await currentUserId();
      const entry: OfflineEntry = {
        id: crypto.randomUUID(),
        userId,
        businessId,
        kind: 'credit_payment',
        recordedAt: new Date().toISOString(),
        businessDate: new Date().toISOString().slice(0, 10),
        status: 'waiting',
        payload: {
          credit_sale_id: paymentTarget.id,
          credit_sale_entry_id: null,
          cash_amount: paymentMethodForDebt === 'cash' ? amount : 0,
          transfer_amount: paymentMethodForDebt === 'transfer' ? amount : 0,
          rpc_args: {
            p_credit_sale_id: paymentTarget.id,
            p_cash_amount: paymentMethodForDebt === 'cash' ? amount : 0,
            p_transfer_amount: paymentMethodForDebt === 'transfer' ? amount : 0,
            p_cash_vault_id:
              paymentMethodForDebt === 'cash' ? paymentVaultId : null,
            p_account_id: null,
            p_payment_date: new Date().toISOString().slice(0, 10),
            p_notes: null,
          },
        },
        syncedAt: null,
        error: null,
      };

      await queueAndSync(entry);
      setPaymentTarget(null);
      setPaymentAmount('');
      setPaymentVaultId('');
    } catch (error) {
      setRecordError(
        error instanceof Error
          ? error.message
          : 'The payment could not be saved.',
      );
    } finally {
      setRecording(false);
    }
  }

  const hasFilters =
    search !== '' ||
    dateFilter !== 'all' ||
    statusFilter !== 'all';

  if (loading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <div className="text-center">
          <Loader2
            size={30}
            className="mx-auto animate-spin text-emerald-800"
          />

          <p className="mt-3 text-sm text-gray-500">
            Loading sales...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center bg-emerald-50 text-emerald-800">
            <ShoppingBag size={20} />
          </div>

          <div>
            <h1 className="text-xl font-semibold tracking-tight text-gray-900">
              Sales
            </h1>

            <p className="mt-0.5 text-xs text-gray-500">
              Record sales and view your own entries.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadSales(true)}
            disabled={refreshing}
            className="inline-flex items-center justify-center gap-2 border border-gray-200 bg-white px-3 py-2.5 text-xs font-medium text-gray-600 transition hover:bg-gray-50 disabled:opacity-50"
          >
            <RefreshCw
              size={14}
              className={refreshing ? 'animate-spin' : ''}
            />
            Refresh
          </button>

        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="mt-6 flex items-start gap-3 border border-red-200 bg-red-50 p-4">
          <CircleAlert
            size={18}
            className="mt-0.5 shrink-0 text-red-600"
          />

          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-red-800">
              Unable to load sales
            </p>

            <p className="mt-1 text-xs leading-5 text-red-700">
              {error}
            </p>

            <button
              type="button"
              onClick={() => loadSales()}
              className="mt-2 text-xs font-semibold text-red-800 underline"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {recordError && (
        <div role="alert" className="mt-5 border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {recordError}
        </div>
      )}
      {recordNotice && (
        <div role="status" className="mt-5 border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {recordNotice}
        </div>
      )}

      <form
        onSubmit={saleType === 'paid' ? submitPaidSale : submitCreditSale}
        className="mt-6 border border-gray-200 bg-white p-5"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-gray-900">
              Record a sale
            </h2>
            <p className="mt-1 text-xs text-gray-500">
              Add products, record payment or balance due, and save the sale.
            </p>
          </div>
          <div className="flex gap-1 border border-gray-200 bg-gray-50 p-1">
            <button
              type="button"
              onClick={() => {
                setSaleType('paid');
                setCreditTotalOnly(false);
                setRecordError('');
              }}
              aria-pressed={saleType === 'paid'}
              className={`px-3 py-2 text-xs font-medium ${
                saleType === 'paid'
                  ? 'bg-white text-emerald-900 shadow-sm'
                  : 'text-gray-600'
              }`}
            >
              Paid sale
            </button>
            <button
              type="button"
              onClick={() => {
                setSaleType('credit');
                setRecordError('');
              }}
              aria-pressed={saleType === 'credit'}
              className={`px-3 py-2 text-xs font-medium ${
                saleType === 'credit'
                  ? 'bg-white text-emerald-900 shadow-sm'
                  : 'text-gray-600'
              }`}
            >
              Credit sale
            </button>
          </div>
        </div>

        {saleType === 'credit' && (
          <div className="mb-4 border border-emerald-100 bg-emerald-50/50 p-3">
            <p className="mb-2 text-xs font-medium text-gray-700">
              How do you want to record this credit sale?
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCreditTotalOnly(false)}
                disabled={recording}
                className={`border px-3 py-2 text-xs font-medium ${
                  !creditTotalOnly
                    ? 'border-emerald-900 bg-emerald-50 text-emerald-900'
                    : 'border-gray-200 bg-white text-gray-600'
                }`}
              >
                Add products
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreditTotalOnly(true);
                  setCartItems([]);
                  setSelectedProductId('');
                }}
                disabled={recording}
                className={`border px-3 py-2 text-xs font-medium ${
                  creditTotalOnly
                    ? 'border-emerald-900 bg-emerald-50 text-emerald-900'
                    : 'border-gray-200 bg-white text-gray-600'
                }`}
              >
                Enter total only
              </button>
            </div>
            <p className="mt-2 text-xs text-gray-500">
              Product-based credit sales are currently available in NGN.
            </p>
          </div>
        )}

        {saleType === 'paid' ||
        (saleType === 'credit' && !creditTotalOnly) ? (
          <>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_140px_auto]">
              <label className="text-xs text-gray-600">
                Product
                <select
                  value={selectedProductId}
                  onChange={(event) => setSelectedProductId(event.target.value)}
                  className="mt-1 h-10 w-full border border-gray-200 bg-white px-3 text-sm"
                >
                  <option value="">Choose a product</option>
                  {products.map((product) => (
                    <option
                      key={product.id}
                      value={product.id}
                      disabled={
                        (cartItems.length > 0 &&
                          product.currency !== cartCurrency) ||
                        (saleType === 'credit' &&
                          !creditTotalOnly &&
                          product.currency !== 'NGN')
                      }
                    >
                      {product.name} · {product.currency}{' '}
                      {Number(product.selling_price).toLocaleString()} ·{' '}
                      {product.is_service
                        ? 'service'
                        : `stock ${product.available_stock ?? 0}`}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-gray-600">
                Quantity
                <input
                  min={selectedProduct?.is_service ? '0.01' : '1'}
                  step={selectedProduct?.is_service ? 'any' : '1'}
                  type="number"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  className="mt-1 h-10 w-full border border-gray-200 px-3 text-sm"
                />
              </label>
              <button
                type="button"
                onClick={addSelectedProduct}
                disabled={!selectedProduct || recording}
                className="mt-5 inline-flex h-10 items-center justify-center gap-2 border border-emerald-800 px-4 text-sm font-medium text-emerald-900 disabled:opacity-50 sm:mt-5"
              >
                <Plus size={15} />
                Add product
              </button>
            </div>

            {cartItems.length > 0 && (
              <div className="mt-4 divide-y divide-gray-100 border border-gray-200">
                {cartItems.map((item) => (
                  <div
                    key={item.productId}
                    className="grid gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_100px_120px_36px] sm:items-center"
                  >
                    <div>
                      <p className="text-sm font-medium text-gray-900">
                        {item.productName}
                      </p>
                      <p className="mt-0.5 text-xs text-gray-500">
                        {formatMoney(item.unitPrice, item.currency)} each
                        {!item.isService &&
                          ` · ${item.availableStock ?? 0} in stock`}
                      </p>
                    </div>
                    <label className="text-xs text-gray-600">
                      Quantity
                      <input
                        min={item.isService ? '0.01' : '1'}
                        step={item.isService ? 'any' : '1'}
                        type="number"
                        value={item.quantity}
                        onChange={(event) =>
                          setCartItems((current) =>
                            current.map((cartItem) =>
                              cartItem.productId === item.productId
                                ? {
                                    ...cartItem,
                                    quantity: event.target.value,
                                  }
                                : cartItem,
                            ),
                          )
                        }
                        className="mt-1 h-9 w-full border border-gray-200 px-2 text-sm"
                      />
                    </label>
                    <p className="text-sm font-semibold text-gray-900 sm:text-right">
                      {formatMoney(
                        Number(item.quantity || 0) * item.unitPrice,
                        item.currency,
                      )}
                    </p>
                    <button
                      type="button"
                      aria-label={`Remove ${item.productName}`}
                      onClick={() =>
                        setCartItems((current) =>
                          current.filter(
                            (cartItem) =>
                              cartItem.productId !== item.productId,
                          ),
                        )
                      }
                      className="inline-flex h-9 w-9 items-center justify-center text-gray-500 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <label className="block max-w-sm text-xs text-gray-600">
            Total owed (NGN)
            <input
              required
              min="0.01"
              step="0.01"
              type="number"
              value={creditTotal}
              onChange={(event) => setCreditTotal(event.target.value)}
              className="mt-1 h-10 w-full border border-gray-200 px-3 text-sm"
            />
          </label>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs text-gray-600">
            Sale date
            <input
              required
              type="date"
              value={saleDate}
              onChange={(event) => setSaleDate(event.target.value)}
              className="mt-1 h-10 w-full border border-gray-200 px-3 text-sm"
            />
          </label>
          <label className="text-xs text-gray-600">
            Customer {saleType === 'credit' ? 'name' : '(optional)'}
            <input
              required={saleType === 'credit'}
              value={customerName}
              onChange={(event) => setCustomerName(event.target.value)}
              maxLength={150}
              className="mt-1 h-10 w-full border border-gray-200 px-3 text-sm"
            />
          </label>
          {saleType === 'credit' ? (
            <>
              <label className="text-xs text-gray-600">
                Phone (optional)
                <input
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                  maxLength={40}
                  className="mt-1 h-10 w-full border border-gray-200 px-3 text-sm"
                />
              </label>
              <label className="text-xs text-gray-600">
                Due date (optional)
                <input
                  type="date"
                  min={saleDate}
                  value={creditDueDate}
                  onChange={(event) => setCreditDueDate(event.target.value)}
                  className="mt-1 h-10 w-full border border-gray-200 px-3 text-sm"
                />
              </label>
            </>
          ) : (
            <label className="text-xs text-gray-600">
              Reference (optional)
              <input
                value={customerReference}
                onChange={(event) => setCustomerReference(event.target.value)}
                maxLength={100}
                className="mt-1 h-10 w-full border border-gray-200 px-3 text-sm"
              />
            </label>
          )}
          {saleType === 'paid' && cartCurrency === 'XOF' && (
            <label className="text-xs text-gray-600">
              NGN per 1 XOF
              <input
                required
                min="0.000001"
                step="any"
                type="number"
                value={exchangeRate}
                onChange={(event) => setExchangeRate(event.target.value)}
                className="mt-1 h-10 w-full border border-gray-200 px-3 text-sm"
              />
            </label>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-gray-100 pt-4">
          <div className="grid w-full gap-3 sm:grid-cols-2 lg:max-w-xl">
            <label className="text-xs text-gray-600">
              Cash {saleType === 'credit' ? 'received' : 'payment'}
              <input
                min="0"
                step="0.01"
                type="number"
                value={cashAmount}
                onChange={(event) => setCashAmount(event.target.value)}
                className="mt-1 h-10 w-full border border-gray-200 px-3 text-sm"
              />
            </label>
            <label className="text-xs text-gray-600">
              Transfer {saleType === 'credit' ? 'received' : 'payment'}
              <input
                min="0"
                step="0.01"
                type="number"
                value={transferAmount}
                onChange={(event) => setTransferAmount(event.target.value)}
                className="mt-1 h-10 w-full border border-gray-200 px-3 text-sm"
              />
            </label>
            {Number(cashAmount) > 0 && (
              <label className="text-xs text-gray-600 sm:col-span-2">
                Assigned Cash Vault
                <select
                  required
                  value={cashVaultId}
                  onChange={(event) => setCashVaultId(event.target.value)}
                  className="mt-1 h-10 w-full border border-gray-200 bg-white px-3 text-sm"
                >
                  <option value="">Choose a Cash Vault</option>
                  {vaults
                    .filter(
                      (vault) =>
                        vault.currency ===
                        (saleType === 'credit' ? 'NGN' : cartCurrency) &&
                        vault.accepts_new_entries !== false,
                    )
                    .map((vault) => (
                      <option key={vault.id} value={vault.id}>
                        {vault.name} ({vault.currency})
                      </option>
                    ))}
                </select>
              </label>
            )}
          </div>
          <div className="w-full text-left sm:w-auto sm:text-right">
            <p className="text-xs text-gray-500">
              Sale total
            </p>
            <p className="mt-1 text-xl font-semibold text-gray-900">
              {formatMoney(
                saleType === 'credit' ? creditSaleTotal : cartTotal,
                saleType === 'credit' ? 'NGN' : cartCurrency,
              )}
            </p>
          </div>
        </div>

        <button
          type="submit"
          disabled={
            recording ||
            ((saleType === 'paid' ||
              (saleType === 'credit' && !creditTotalOnly)) &&
              products.length === 0)
          }
          className="mt-5 inline-flex h-10 items-center gap-2 bg-emerald-900 px-4 text-sm font-medium text-white disabled:opacity-50"
        >
          {recording ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Plus size={15} />
          )}
          {saleType === 'credit' ? 'Save credit sale' : 'Save sale'}
        </button>
      </form>

      {/* Summary */}
      <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-gray-500">
              Sales revenue
            </p>

            <div className="flex h-8 w-8 items-center justify-center bg-emerald-50 text-emerald-700">
              <Activity size={17} />
            </div>
          </div>

          <section className="mt-7 border border-gray-200 bg-white">
            <div className="border-b border-gray-100 px-5 py-4">
              <h2 className="text-sm font-semibold text-gray-900">
                Customers who owe
              </h2>
              <p className="mt-1 text-xs text-gray-500">
                Only credit sales you recorded are shown.
              </p>
            </div>
            {customersOwing.length === 0 ? (
              <p className="px-5 py-8 text-sm text-gray-500">
                No outstanding customers recorded by you.
              </p>
            ) : (
              <div className="divide-y divide-gray-100">
                {customersOwing.map((customer) => (
                  <div key={customer.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div>
                      <p className="text-sm font-medium text-gray-900">
                        {customer.customer_name}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        Due {customer.due_date ? formatDate(customer.due_date) : 'date not set'}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold text-gray-900">
                        {formatMoney(customer.balance_due, customer.currency)}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentTarget(customer);
                          setPaymentAmount('');
                          setRecordError('');
                        }}
                        className="mt-1 text-xs font-medium text-emerald-800 hover:underline"
                      >
                        Record payment
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {paymentTarget && (
            <form
              onSubmit={submitPayment}
              className="mt-4 border border-emerald-200 bg-emerald-50/50 p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">
                    Payment from {paymentTarget.customer_name}
                  </h3>
                  <p className="mt-1 text-xs text-gray-600">
                    Outstanding: {formatMoney(paymentTarget.balance_due, paymentTarget.currency)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPaymentTarget(null)}
                  className="text-xs text-gray-500 hover:underline"
                >
                  Cancel
                </button>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <label className="text-xs text-gray-600">
                  Amount received
                  <input
                    required
                    min="0.01"
                    max={paymentTarget.balance_due}
                    step="0.01"
                    type="number"
                    value={paymentAmount}
                    onChange={(event) => setPaymentAmount(event.target.value)}
                    className="mt-1 h-10 w-full border border-gray-200 bg-white px-3 text-sm"
                  />
                </label>
                <label className="text-xs text-gray-600">
                  Payment method
                  <select
                    value={paymentMethodForDebt}
                    onChange={(event) =>
                      setPaymentMethodForDebt(event.target.value as 'cash' | 'transfer')
                    }
                    className="mt-1 h-10 w-full border border-gray-200 bg-white px-3 text-sm"
                  >
                    <option value="cash">Cash</option>
                    <option value="transfer">Transfer</option>
                  </select>
                </label>
                {paymentMethodForDebt === 'cash' && (
                  <label className="text-xs text-gray-600">
                    Assigned Cash Vault
                    <select
                      required
                      value={paymentVaultId}
                      onChange={(event) => setPaymentVaultId(event.target.value)}
                      className="mt-1 h-10 w-full border border-gray-200 bg-white px-3 text-sm"
                    >
                      <option value="">Choose a Cash Vault</option>
                      {vaults
                        .filter((vault) => vault.currency === paymentTarget.currency)
                        .map((vault) => (
                          <option key={vault.id} value={vault.id}>
                            {vault.name} ({vault.currency})
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </div>
              <button
                type="submit"
                disabled={recording}
                className="mt-4 inline-flex h-10 items-center gap-2 bg-emerald-900 px-4 text-sm font-medium text-white disabled:opacity-50"
              >
                {recording ? <Loader2 size={15} className="animate-spin" /> : null}
                Save payment
              </button>
            </form>
          )}

          <p className="mt-3 text-xl font-semibold tracking-tight text-gray-900">
            {formatMoney(
              totals.revenue,
              filteredSales[0]?.currency || 'NGN'
            )}
          </p>

          <p className="mt-1 text-[10px] text-gray-400">
            Completed sales matching filters
          </p>
        </div>

        <div className="border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-gray-500">
              Units sold
            </p>

            <div className="flex h-8 w-8 items-center justify-center bg-blue-50 text-blue-700">
              <Package size={17} />
            </div>
          </div>

          <p className="mt-3 text-xl font-semibold tracking-tight text-gray-900">
            {totals.units.toLocaleString()}
          </p>

          <p className="mt-1 text-[10px] text-gray-400">
            Units from completed sales
          </p>
        </div>

        <div className="border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-gray-500">
              Sales records
            </p>

            <div className="flex h-8 w-8 items-center justify-center bg-purple-50 text-purple-700">
              <ShoppingBag size={17} />
            </div>
          </div>

          <p className="mt-3 text-xl font-semibold tracking-tight text-gray-900">
            {totals.count.toLocaleString()}
          </p>

          <p className="mt-1 text-[10px] text-gray-400">
            {totals.completedCount.toLocaleString()} completed
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="mt-7 border border-gray-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />

            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search product, customer or reference..."
              className="h-10 w-full border border-gray-200 bg-white pl-9 pr-9 text-xs text-gray-700 outline-none transition placeholder:text-gray-400 focus:border-emerald-700"
            />

            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative">
              <CalendarDays
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              />

              <select
                value={dateFilter}
                onChange={(event) =>
                  setDateFilter(event.target.value as DateFilter)
                }
                className="h-10 w-full appearance-none border border-gray-200 bg-white pl-9 pr-8 text-xs text-gray-600 outline-none focus:border-emerald-700 sm:w-[160px]"
              >
                <option value="all">All time</option>
                <option value="today">Today</option>
                <option value="this-week">This week</option>
                <option value="this-month">This month</option>
                <option value="last-month">Last month</option>
              </select>
            </div>

            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="h-10 w-full border border-gray-200 bg-white px-3 text-xs text-gray-600 outline-none focus:border-emerald-700 sm:w-[150px]"
            >
              <option value="all">All statuses</option>
              <option value="completed">Completed</option>
              <option value="pending">Pending</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        </div>

        {hasFilters && (
          <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-3">
            <p className="text-[11px] text-gray-400">
              Showing filtered results
            </p>

            <button
              type="button"
              onClick={clearFilters}
              className="text-[11px] font-medium text-emerald-800 hover:text-emerald-950"
            >
              Clear filters
            </button>
          </div>
        )}
      </div>

      {/* Sales table */}
      <div className="mt-5 overflow-hidden border border-gray-200 bg-white">
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-4">
          <div>
            <h2 className="text-sm font-semibold text-gray-900">
              Sales history
            </h2>

            <p className="mt-1 text-[10px] text-gray-400">
              {filteredSales.length.toLocaleString()} records found
            </p>
          </div>

          <span className="text-[10px] text-gray-400">
            Page {page} of {totalPages}
          </span>
        </div>

        {paginatedSales.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-5 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center bg-gray-50 text-gray-400">
              <ShoppingBag size={22} />
            </div>

            <h3 className="mt-4 text-sm font-semibold text-gray-800">
              {hasFilters ? 'No matching sales' : 'No sales yet'}
            </h3>

            <p className="mt-1 max-w-sm text-xs leading-5 text-gray-400">
              {hasFilters
                ? 'Try changing your search or filters.'
                : 'Sales recorded by your business will appear here.'}
            </p>

            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/70">
                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Product
                    </th>

                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Customer
                    </th>

                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Date
                    </th>

                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Quantity
                    </th>

                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Status
                    </th>

                    <th className="px-5 py-3 text-right text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Total
                    </th>

                    <th className="px-5 py-3 text-right text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Details
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {paginatedSales.map((sale) => (
                    <tr
                      key={sale.id}
                      className="transition hover:bg-gray-50/70"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center bg-emerald-50 text-emerald-800">
                            <Package size={17} />
                          </div>

                          <div className="min-w-0">
                            <p className="max-w-[220px] truncate text-xs font-semibold text-gray-800">
                              {sale.productNames.join(', ')}
                            </p>

                            <p className="mt-1 text-[10px] text-gray-400">
                              {sale.items.length === 1
                                ? `${formatMoney(
                                    Number(sale.items[0].unit_price) || 0,
                                    sale.currency || 'NGN',
                                  )} per unit`
                                : `${sale.items.length} products`}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        <p className="text-xs text-gray-700">
                          {sale.customerName || 'Walk-in customer'}
                        </p>

                        {sale.customerReference && (
                          <p className="mt-1 text-[10px] text-gray-400">
                            {sale.customerReference}
                          </p>
                        )}
                      </td>

                      <td className="px-5 py-4">
                        <span className="text-xs text-gray-600">
                          {formatDate(sale.saleDate)}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <span className="text-xs font-medium text-gray-700">
                          {sale.totalQuantity.toLocaleString()}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex items-center px-2 py-1 text-[10px] font-medium ${
                            sale.status?.toLowerCase() === 'completed'
                              ? 'bg-emerald-50 text-emerald-700'
                              : sale.status?.toLowerCase() === 'pending'
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {sale.status || 'Unknown'}
                        </span>
                      </td>

                      <td className="px-5 py-4 text-right text-xs font-semibold tabular-nums text-gray-900">
                        {formatMoney(
                          sale.totalAmount,
                          sale.currency || 'NGN'
                        )}
                      </td>

                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedSale(sale)}
                          className="text-xs font-medium text-emerald-800 hover:text-emerald-950"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="flex flex-col gap-3 border-t border-gray-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] text-gray-400">
                Showing{' '}
                {(page - 1) * PAGE_SIZE + 1}–{' '}
                {Math.min(
                  page * PAGE_SIZE,
                  filteredSales.length
                )}{' '}
                of                 {filteredSales.length}
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPage((current) => Math.max(1, current - 1))
                  }
                  disabled={page <= 1}
                  className="flex h-8 w-8 items-center justify-center border border-gray-200 text-gray-500 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-30"
                  aria-label="Previous page"
                >
                  <ChevronLeft size={15} />
                </button>

                <span className="min-w-[70px] text-center text-xs text-gray-500">
                  {page} / {totalPages}
                </span>

                <button
                  type="button"
                  onClick={() =>
                    setPage((current) =>
                      Math.min(totalPages, current + 1)
                    )
                  }
                  disabled={page >= totalPages}
                  className="flex h-8 w-8 items-center justify-center border border-gray-200 text-gray-500 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-30"
                  aria-label="Next page"
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Sale details */}
      {selectedSale && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 px-4 py-6"
          onClick={() => setSelectedSale(null)}
        >
          <div
            className="w-full max-w-md border border-gray-200 bg-white shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-gray-900">
                  Sale details
                </h3>

                <p className="mt-1 text-[10px] text-gray-400">
                  Full sales record
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedSale(null)}
                className="text-gray-400 transition hover:text-gray-700"
                aria-label="Close sale details"
              >
                <X size={18} />
              </button>
            </div>

            <div className="px-5 py-5">
              <div className="border border-gray-100 bg-gray-50 px-4 py-5 text-center">
                <div className="mx-auto flex h-10 w-10 items-center justify-center bg-emerald-50 text-emerald-800">
                  <ShoppingBag size={19} />
                </div>

                <p className="mt-3 text-[10px] font-medium uppercase tracking-wider text-gray-400">
                  Sale total
                </p>

                <p className="mt-1 text-2xl font-semibold tracking-tight text-gray-900">
                  {formatMoney(
                    selectedSale.totalAmount,
                    selectedSale.currency || 'NGN'
                  )}
                </p>
              </div>

              <div className="mt-5 space-y-4">
                {[
                  {
                    label: 'Product',
                    value: selectedSale.productNames.join(', '),
                  },
                  {
                    label: 'Customer',
                    value: selectedSale.customerName || 'Walk-in customer',
                  },
                  {
                    label: 'Customer reference',
                    value: selectedSale.customerReference || '—',
                  },
                  {
                    label: 'Quantity',
                    value: selectedSale.totalQuantity.toLocaleString(),
                  },
                  {
                    label: 'Unit price',
                    value:
                      selectedSale.items.length === 1
                        ? formatMoney(
                            Number(selectedSale.items[0].unit_price) || 0,
                            selectedSale.currency || 'NGN',
                          )
                        : 'Varies by product',
                  },
                  {
                    label: 'Sale date',
                    value: formatDate(selectedSale.saleDate),
                  },
                  {
                    label: 'Status',
                    value: selectedSale.status || '—',
                  },
                  {
                    label: 'Transaction ID',
                    value:
                      selectedSale.transactionId ??
                      selectedSale.creditSaleId ??
                      '—',
                  },
                  {
                    label: 'Recorded',
                    value: formatDateTime(selectedSale.createdAt),
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-start justify-between gap-4"
                  >
                    <p className="text-xs text-gray-400">
                      {item.label}
                    </p>

                    <p className="max-w-[65%] break-words text-right text-xs font-medium text-gray-700">
                      {item.value}
                    </p>
                  </div>
                ))}

                {selectedSale.notes && (
                  <div className="border-t border-gray-100 pt-4">
                    <p className="text-xs text-gray-400">
                      Notes
                    </p>

                    <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-gray-700">
                      {selectedSale.notes}
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-gray-100 px-5 py-4">
              <button
                type="button"
                onClick={() => setSelectedSale(null)}
                className="w-full bg-emerald-900 px-4 py-3 text-xs font-medium text-white transition hover:bg-emerald-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
