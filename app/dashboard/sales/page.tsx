
'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  CircleDollarSign,
  Clock3,
  Loader2,
  MoreHorizontal,
  Package,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShoppingBag,
  TrendingUp,
  X,
  Minus,
  Receipt,
  Trash2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

type SaleStatus = 'Completed' | 'Pending' | 'Cancelled' | string;
type Currency = 'NGN' | 'XOF';
type Period = 'Today' | 'This week' | 'This month' | 'Last month';

const SUPPORTED_CURRENCIES: Currency[] = ['NGN', 'XOF'];

interface Sale {
  id: string;
  user_id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  total_amount: number;
  currency: Currency;
  status: SaleStatus;
  sale_date: string;
  customer_name: string | null;
  customer_reference: string | null;
  notes: string | null;
  transaction_id: string | null;
  created_at: string;
  updated_at: string;
}

interface Product {
  id: string;
  user_id: string;
  name: string;
  sku: string | null;
  unit: string | null;
  cost_price: number | string | null;
  selling_price: number | string | null;
  currency: Currency | null;
  current_stock: number | null;
  reserved_stock: number | null;
  available_stock: number | null;
  is_service: boolean | null;
  is_active: boolean | null;
}

interface CartItem {
  key: string;
  productId: string;
  productName: string;
  quantity: string;
  unitPrice: string;
  currency: Currency;
  isService: boolean;
  unit: string | null;
  availableStock: number | null;
  costPrice: number | string | null;
}

interface SaleGroup {
  id: string;
  transactionId: string | null;
  reference: string;
  items: Sale[];
  productNames: string[];
  totalAmount: number;
  totalQuantity: number;
  currency: Currency;
  status: SaleStatus;
  saleDate: string;
  createdAt: string;
  customerName: string | null;
  customerReference: string | null;
  notes: string | null;
}

interface ProductPerformance {
  id: string;
  name: string;
  units: number;
  revenue: number;
  currency: Currency;
}

const formatCurrency = (amount: number, currency: Currency = 'NGN') => {
  if (currency === 'XOF') {
    return `CFA ${Math.round(amount).toLocaleString('en-US')}`;
  }

  return `₦${amount.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const formatNumber = (value: number) =>
  new Intl.NumberFormat('en-NG', {
    maximumFractionDigits: 2,
  }).format(value);

const toNumber = (value: number | string | null | undefined) => {
  if (value === null || value === undefined) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

function normalizeCurrency(value: unknown): Currency | null {
  if (typeof value !== 'string') return null;
  const currency = value.trim().toUpperCase();

  return SUPPORTED_CURRENCIES.includes(currency as Currency)
    ? (currency as Currency)
    : null;
}

function getDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function parseDate(value: string) {
  if (!value) return null;

  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(dateOnly ? `${value}T00:00:00` : value);

  return Number.isNaN(date.getTime()) ? null : date;
}

function getPeriodRange(period: Period) {
  const now = new Date();
  const start = new Date(now);
  const end = new Date(now);

  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);

  if (period === 'Today') return { start, end };

  if (period === 'This week') {
    const day = start.getDay();
    const difference = day === 0 ? 6 : day - 1;
    start.setDate(start.getDate() - difference);
    return { start, end };
  }

  if (period === 'This month') {
    start.setDate(1);
    return { start, end };
  }

  start.setMonth(start.getMonth() - 1);
  start.setDate(1);
  end.setDate(0);
  end.setHours(23, 59, 59, 999);

  return { start, end };
}

function isCompletedSale(sale: Sale) {
  return sale.status.toLowerCase() === 'completed';
}

function isCompletedGroup(group: SaleGroup) {
  return group.status.toLowerCase() === 'completed';
}

function formatSaleDate(dateValue: string) {
  const date = parseDate(dateValue);
  if (!date) return dateValue;

  return new Intl.DateTimeFormat('en-NG', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

function formatSaleTime(sale: Sale) {
  const date = parseDate(sale.created_at);
  if (!date) return sale.sale_date;

  const todayKey = getDateKey(new Date());
  const saleDay = getDateKey(date);

  if (saleDay === todayKey) {
    return new Intl.DateTimeFormat('en-NG', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  }

  return new Intl.DateTimeFormat('en-NG', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function getStatusClasses(status: SaleStatus) {
  switch (status.toLowerCase()) {
    case 'completed':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'pending':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'cancelled':
    case 'canceled':
      return 'border-red-200 bg-red-50 text-red-800';
    default:
      return 'border-gray-200 bg-gray-50 text-gray-700';
  }
}

function StatusBadge({ status }: { status: SaleStatus }) {
  const label = status.charAt(0).toUpperCase() + status.slice(1);

  return (
    <span className={`inline-flex border px-2 py-1 text-[11px] font-medium ${getStatusClasses(status)}`}>
      {label}
    </span>
  );
}

function Metric({
  label,
  value,
  icon,
  description,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  description: string;
}) {
  return (
    <div className="border-b border-gray-200 p-5 sm:border-r lg:border-b-0">
      <div className="mb-4 flex items-center justify-between">
        <span className="text-sm text-gray-500">{label}</span>
        <span className="text-gray-400">{icon}</span>
      </div>

      <span className="text-2xl font-semibold tracking-tight text-gray-950">
        {value}
      </span>

      <p className="mt-1 text-xs text-gray-500">{description}</p>
    </div>
  );
}

function ProductIcon() {
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center border border-gray-200 bg-gray-50 text-emerald-900">
      <Package size={17} strokeWidth={1.7} />
    </div>
  );
}

function StatusSummary({
  label,
  count,
  total,
  className,
}: {
  label: string;
  count: number;
  total: number;
  className: string;
}) {
  const percentage =
    total === 0 ? 0 : Math.round((count / total) * 100);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs text-gray-600">{label}</span>
        <span className={`text-xs font-semibold ${className}`}>
          {percentage}%
        </span>
      </div>

      <div className="mb-2 h-1.5 bg-gray-100">
        <div
          className="h-full bg-emerald-900"
          style={{ width: `${percentage}%` }}
        />
      </div>

      <p className="text-xs font-medium text-gray-700">
        {formatNumber(count)} {count === 1 ? 'sale' : 'sales'}
      </p>
    </div>
  );
}

function makeCartKey() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function SalesPage() {
  const supabase = useMemo(() => createClient(), []);

  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [period, setPeriod] = useState<Period>('Today');
  const [selectedCurrency, setSelectedCurrency] = useState<Currency>('NGN');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All statuses');
  const [openSaleMenu, setOpenSaleMenu] = useState<string | null>(null);

  const [showRecordSale, setShowRecordSale] = useState(false);
  const [recordingSale, setRecordingSale] = useState(false);
  const [saleFormError, setSaleFormError] = useState<string | null>(null);

  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [saleQuantity, setSaleQuantity] = useState('1');
  const [saleUnitPrice, setSaleUnitPrice] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerReference, setCustomerReference] = useState('');
  const [saleDate, setSaleDate] = useState(getDateKey(new Date()));
  const [saleNotes, setSaleNotes] = useState('');
  const [saleExchangeRate, setSaleExchangeRate] = useState('');

  const [selectedSale, setSelectedSale] = useState<SaleGroup | null>(null);
  const [receiptSale, setReceiptSale] = useState<SaleGroup | null>(null);
  const [receiptUnlocked, setReceiptUnlocked] = useState(false);
  const [hasPaidPlan, setHasPaidPlan] = useState(false);

  const loadSales = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      setError(
        authError
          ? 'We could not verify your account.'
          : 'You need to be signed in to view your sales.'
      );
      setLoading(false);
      return;
    }

    const [salesResult, productsResult, subscriptionResult, entitlementResult] =
      await Promise.all([
        supabase
          .from('sales')
          .select(`
            id,
            user_id,
            product_id,
            transaction_id,
            quantity,
            unit_price,
            total_amount,
            currency,
            status,
            sale_date,
            customer_name,
            customer_reference,
            notes,
            created_at,
            updated_at,
            products ( id, name )
          `)
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),

        supabase
          .from('products')
          .select(`
            id,
            user_id,
            name,
            sku,
            unit,
            cost_price,
            selling_price,
            currency,
            current_stock,
            reserved_stock,
            available_stock,
            is_service,
            is_active
          `)
          .eq('user_id', user.id)
          .eq('is_active', true)
          .order('name', { ascending: true }),

        supabase
          .from('subscriptions')
          .select('plan,status,ends_at')
          .eq('user_id', user.id)
          .eq('status', 'active')
          .in('plan', ['growing_merchant', 'borderless_pro'])
          .gt('ends_at', new Date().toISOString())
          .limit(1),

        supabase
          .from('user_entitlements')
          .select('id,entitlement_key,metadata')
          .eq('user_id', user.id)
          .eq('entitlement_key', 'receipt_watermark_removal'),
      ]);

    if (salesResult.error) {
      console.error('Sales load error:', salesResult.error);
      setError('We could not load your sales.');
      setLoading(false);
      return;
    }

    if (productsResult.error) {
      console.error('Products load error:', productsResult.error);
      setError('We could not load your inventory.');
      setLoading(false);
      return;
    }

    const normalizedSales = (salesResult.data ?? []).reduce<Sale[]>(
      (result, sale: any) => {
        const productRelation = Array.isArray(sale.products)
          ? sale.products[0]
          : sale.products;

        const currency = normalizeCurrency(sale.currency);
        if (!currency) return result;

        result.push({
          id: String(sale.id),
          user_id: String(sale.user_id),
          product_id: sale.product_id ?? null,
          transaction_id: sale.transaction_id ?? null,
          product_name: productRelation?.name ?? 'Unlinked product',
          quantity: toNumber(sale.quantity),
          unit_price: toNumber(sale.unit_price),
          total_amount: toNumber(sale.total_amount),
          currency,
          status: sale.status ?? 'Completed',
          sale_date: String(sale.sale_date ?? ''),
          customer_name: sale.customer_name ?? null,
          customer_reference: sale.customer_reference ?? null,
          notes: sale.notes ?? null,
          created_at: String(sale.created_at ?? ''),
          updated_at: String(sale.updated_at ?? ''),
        });

        return result;
      },
      []
    );

    const normalizedProducts = (productsResult.data ?? []).reduce<Product[]>(
      (result, product) => {
        const currency = normalizeCurrency(product.currency);
        if (!currency) return result;

        result.push({
          id: String(product.id),
          user_id: String(product.user_id),
          name: String(product.name),
          sku: product.sku ?? null,
          unit: product.unit ?? null,
          cost_price: product.cost_price ?? null,
          selling_price: product.selling_price ?? null,
          currency,
          current_stock: product.current_stock ?? null,
          reserved_stock: product.reserved_stock ?? null,
          available_stock: product.available_stock ?? null,
          is_service: product.is_service ?? null,
          is_active: product.is_active ?? null,
        });

        return result;
      },
      []
    );

    setSales(normalizedSales);
    setProducts(normalizedProducts);

    const activeSubscription = subscriptionResult.data?.[0];
    setHasPaidPlan(Boolean(activeSubscription));

    // Entitlements are tied to an individual transaction.
    // They are checked again when a particular receipt is opened.
    void entitlementResult;

    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  const selectedProduct = useMemo(
    () => products.find((product) => product.id === selectedProductId) ?? null,
    [products, selectedProductId]
  );

  const selectedProductStock = useMemo(() => {
    if (!selectedProduct || selectedProduct.is_service) return null;
    return toNumber(selectedProduct.available_stock);
  }, [selectedProduct]);

  const currentLineTotal = useMemo(
    () => toNumber(saleQuantity) * toNumber(saleUnitPrice),
    [saleQuantity, saleUnitPrice]
  );

  const cartCurrency = cartItems[0]?.currency ?? selectedCurrency;

  const cartTotal = useMemo(
    () =>
      cartItems.reduce(
        (sum, item) =>
          sum + toNumber(item.quantity) * toNumber(item.unitPrice),
        0
      ),
    [cartItems]
  );

  const cartQuantity = useMemo(
    () => cartItems.reduce((sum, item) => sum + toNumber(item.quantity), 0),
    [cartItems]
  );

  function resetSaleForm() {
    setCartItems([]);
    setSelectedProductId('');
    setSaleQuantity('1');
    setSaleUnitPrice('');
    setCustomerName('');
    setCustomerReference('');
    setSaleDate(getDateKey(new Date()));
    setSaleNotes('');
    setSaleExchangeRate('');
    setSaleFormError(null);
  }

  function openSaleForm() {
    setError(null);
    setSaleFormError(null);
    setOpenSaleMenu(null);
    resetSaleForm();
    setShowRecordSale(true);
  }

  function closeSaleForm() {
    if (recordingSale) return;
    setShowRecordSale(false);
    resetSaleForm();
  }

  function handleProductChange(productId: string) {
    setSelectedProductId(productId);
    const product = products.find((item) => item.id === productId);

    if (!product) {
      setSaleUnitPrice('');
      setSaleFormError(null);
      return;
    }

    const currency = normalizeCurrency(product.currency);

    if (!currency) {
      setSaleFormError('This product does not have a supported NGN or XOF currency.');
      setSaleUnitPrice('');
      return;
    }

    if (cartItems.length > 0 && cartItems[0].currency !== currency) {
      setSaleFormError(
        `This purchase already contains ${cartItems[0].currency} items. You cannot mix NGN and XOF in one sale.`
      );
      setSaleUnitPrice('');
      return;
    }

    setSaleUnitPrice(String(toNumber(product.selling_price)));
    setSaleFormError(null);
  }

  function addCartItem() {
    setSaleFormError(null);

    if (!selectedProduct) {
      setSaleFormError('Select a product from your inventory.');
      return;
    }

    const currency = normalizeCurrency(selectedProduct.currency);
    if (!currency) {
      setSaleFormError('This product must use NGN or XOF before it can be sold.');
      return;
    }

    if (cartItems.length > 0 && cartItems[0].currency !== currency) {
      setSaleFormError('A single purchase cannot contain both NGN and XOF products.');
      return;
    }

    const quantity = toNumber(saleQuantity);
    const unitPrice = toNumber(saleUnitPrice);

    if (!Number.isFinite(quantity) || quantity <= 0) {
      setSaleFormError('Enter a quantity greater than zero.');
      return;
    }

    if (!selectedProduct.is_service && quantity !== Math.trunc(quantity)) {
      setSaleFormError('Inventory quantity must be a whole number.');
      return;
    }

    if (!selectedProduct.is_service && quantity > (selectedProductStock ?? 0)) {
      setSaleFormError(
        `Not enough stock. Only ${formatNumber(selectedProductStock ?? 0)} ${
          selectedProduct.unit || 'units'
        } are available.`
      );
      return;
    }

    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      setSaleFormError('Enter a valid unit price.');
      return;
    }

    if (!selectedProduct.is_service && selectedProduct.cost_price === null) {
      setSaleFormError('Add a cost price to this inventory product before recording a sale.');
      return;
    }

    const existing = cartItems.find((item) => item.productId === selectedProduct.id);

    if (existing) {
      const nextQuantity = toNumber(existing.quantity) + quantity;

      if (
        !selectedProduct.is_service &&
        nextQuantity > (selectedProductStock ?? 0)
      ) {
        setSaleFormError(
          `The total quantity for ${selectedProduct.name} exceeds available stock.`
        );
        return;
      }

      setCartItems((current) =>
        current.map((item) =>
          item.productId === selectedProduct.id
            ? { ...item, quantity: String(nextQuantity), unitPrice: String(unitPrice) }
            : item
        )
      );
    } else {
      setCartItems((current) => [
        ...current,
        {
          key: makeCartKey(),
          productId: selectedProduct.id,
          productName: selectedProduct.name,
          quantity: String(quantity),
          unitPrice: String(unitPrice),
          currency,
          isService: Boolean(selectedProduct.is_service),
          unit: selectedProduct.unit,
          availableStock: selectedProductStock,
          costPrice: selectedProduct.cost_price,
        },
      ]);
    }

    setSelectedProductId('');
    setSaleQuantity('1');
    setSaleUnitPrice('');
  }

  function updateCartItem(key: string, field: 'quantity' | 'unitPrice', value: string) {
    setCartItems((current) =>
      current.map((item) =>
        item.key === key ? { ...item, [field]: value } : item
      )
    );
  }

  function removeCartItem(key: string) {
    setCartItems((current) => current.filter((item) => item.key !== key));
  }

  async function handleSubmitSale(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaleFormError(null);
    setError(null);

    if (cartItems.length === 0) {
      setSaleFormError('Add at least one product to this sale.');
      return;
    }

    const currency = cartItems[0].currency;
    if (!SUPPORTED_CURRENCIES.includes(currency)) {
      setSaleFormError('Only NGN and XOF are currently supported.');
      return;
    }

    for (const item of cartItems) {
      const quantity = toNumber(item.quantity);
      const unitPrice = toNumber(item.unitPrice);

      if (!Number.isFinite(quantity) || quantity <= 0) {
        setSaleFormError(`Enter a valid quantity for ${item.productName}.`);
        return;
      }

      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        setSaleFormError(`Enter a valid unit price for ${item.productName}.`);
        return;
      }

      if (!item.isService && quantity !== Math.trunc(quantity)) {
        setSaleFormError(`${item.productName} must be sold in whole units.`);
        return;
      }

      if (
        !item.isService &&
        item.availableStock !== null &&
        quantity > item.availableStock
      ) {
        setSaleFormError(`There is not enough stock for ${item.productName}.`);
        return;
      }

      if (!item.isService && item.costPrice === null) {
        setSaleFormError(`Add a cost price to ${item.productName} before recording this sale.`);
        return;
      }
    }

    const exchangeRate =
      currency === 'NGN' ? 1 : Number(saleExchangeRate);

    if (
      currency === 'XOF' &&
      (!Number.isFinite(exchangeRate) || exchangeRate <= 0)
    ) {
      setSaleFormError('Enter the actual agreed exchange rate in NGN per 1 XOF.');
      return;
    }

    if (!saleDate) {
      setSaleFormError('Sale date is required.');
      return;
    }

    setRecordingSale(true);

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error('You need to be signed in to record a sale.');
      }

      // One RPC call creates one transaction and all its sale lines.
      // The database function handles stock deduction atomically.
      const { data, error: rpcError } = await supabase.rpc(
        'record_inventory_sale_multi',
        {
          p_items: cartItems.map((item) => ({
            product_id: item.productId,
            quantity: toNumber(item.quantity),
            unit_price: toNumber(item.unitPrice),
          })),
          p_currency: currency,
          p_exchange_rate: exchangeRate,
          p_sale_date: saleDate,
          p_customer_name: customerName.trim() || null,
          p_customer_reference: customerReference.trim() || null,
          p_notes: saleNotes.trim() || null,
        }
      );

      if (rpcError) throw rpcError;

      if (!data?.success || !data?.transaction_id) {
        throw new Error(
          data?.message || 'The sale was not recorded. Please try again.'
        );
      }

      setShowRecordSale(false);
      resetSaleForm();
      await loadSales(true);
    } catch (submissionError) {
      console.error('Record sale error:', submissionError);
      setSaleFormError(
        submissionError instanceof Error
          ? submissionError.message
          : 'We could not record this sale. Please try again.'
      );
    } finally {
      setRecordingSale(false);
    }
  }

  const supportedSales = useMemo(
    () => sales.filter((sale) => SUPPORTED_CURRENCIES.includes(sale.currency)),
    [sales]
  );

  const currencySales = useMemo(
    () => supportedSales.filter((sale) => sale.currency === selectedCurrency),
    [supportedSales, selectedCurrency]
  );

  // A transaction_id represents one purchase. Legacy rows without a transaction
  // ID remain separate purchases and are keyed by their individual sale ID.
  const allSaleGroups = useMemo(() => {
    const groups = new Map<string, SaleGroup>();

    for (const sale of currencySales) {
      const key = sale.transaction_id ?? `legacy-${sale.id}`;
      const existing = groups.get(key);

      if (existing) {
        existing.items.push(sale);
        existing.totalAmount += sale.total_amount;
        existing.totalQuantity += sale.quantity;

        if (!existing.productNames.includes(sale.product_name)) {
          existing.productNames.push(sale.product_name);
        }
      } else {
        groups.set(key, {
          id: key,
          transactionId: sale.transaction_id,
          reference: sale.transaction_id
            ? sale.transaction_id.slice(0, 8).toUpperCase()
            : sale.id.slice(0, 8).toUpperCase(),
          items: [sale],
          productNames: [sale.product_name],
          totalAmount: sale.total_amount,
          totalQuantity: sale.quantity,
          currency: sale.currency,
          status: sale.status,
          saleDate: sale.sale_date,
          createdAt: sale.created_at,
          customerName: sale.customer_name,
          customerReference: sale.customer_reference,
          notes: sale.notes,
        });
      }
    }

    return Array.from(groups.values()).sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [currencySales]);

  const periodGroups = useMemo(() => {
    const { start, end } = getPeriodRange(period);

    return allSaleGroups.filter((group) => {
      const date = parseDate(group.saleDate);
      return Boolean(date && date >= start && date <= end);
    });
  }, [allSaleGroups, period]);

  const completedGroups = useMemo(
    () => periodGroups.filter(isCompletedGroup),
    [periodGroups]
  );

  const revenue = useMemo(
    () => completedGroups.reduce((sum, group) => sum + group.totalAmount, 0),
    [completedGroups]
  );

  const averageSale = revenue / Math.max(completedGroups.length, 1);

  const totalUnits = useMemo(
    () => completedGroups.reduce((sum, group) => sum + group.totalQuantity, 0),
    [completedGroups]
  );

  const filteredGroups = useMemo(() => {
    const query = search.trim().toLowerCase();

    return periodGroups.filter((group) => {
      const searchable = [
        group.reference,
        group.transactionId ?? '',
        group.customerName ?? '',
        group.customerReference ?? '',
        ...group.productNames,
      ]
        .join(' ')
        .toLowerCase();

      const matchesSearch = !query || searchable.includes(query);
      const matchesStatus =
        statusFilter === 'All statuses' ||
        group.status.toLowerCase() === statusFilter.toLowerCase();

      return matchesSearch && matchesStatus;
    });
  }, [periodGroups, search, statusFilter]);

  const productPerformance = useMemo(() => {
    const grouped = new Map<string, ProductPerformance>();

    completedGroups.forEach((group) => {
      group.items.forEach((sale) => {
        const key = sale.product_id ?? `unlinked-${sale.product_name}`;
        const existing = grouped.get(key);

        if (existing) {
          existing.units += sale.quantity;
          existing.revenue += sale.total_amount;
        } else {
          grouped.set(key, {
            id: key,
            name: sale.product_name,
            units: sale.quantity,
            revenue: sale.total_amount,
            currency: selectedCurrency,
          });
        }
      });
    });

    return Array.from(grouped.values())
      .sort((a, b) => b.units - a.units)
      .slice(0, 5);
  }, [completedGroups, selectedCurrency]);

  const dailySales = useMemo(() => {
    const now = new Date();
    const monday = new Date(now);
    const day = monday.getDay();
    const difference = day === 0 ? 6 : day - 1;

    monday.setDate(monday.getDate() - difference);
    monday.setHours(0, 0, 0, 0);

    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(monday);
      date.setDate(monday.getDate() + index);

      return {
        key: getDateKey(date),
        day: new Intl.DateTimeFormat('en-NG', { weekday: 'short' }).format(date),
        amount: 0,
      };
    });

    completedGroups.forEach((group) => {
      const day = days.find((item) => item.key === group.saleDate);
      if (day) day.amount += group.totalAmount;
    });

    return days;
  }, [completedGroups]);

  const highestDay = Math.max(...dailySales.map((item) => item.amount), 0);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};

    periodGroups.forEach((group) => {
      const status =
        group.status.charAt(0).toUpperCase() + group.status.slice(1);

      counts[status] = (counts[status] ?? 0) + 1;
    });

    return counts;
  }, [periodGroups]);

  const completedCount = statusCounts.Completed ?? 0;
  const pendingCount = statusCounts.Pending ?? 0;

  function refreshSales() {
    setOpenSaleMenu(null);
    setRefreshing(true);
    loadSales(true).finally(() => setRefreshing(false));
  }

  async function openReceipt(group: SaleGroup) {
    setReceiptSale(group);
    setReceiptUnlocked(hasPaidPlan);

    if (hasPaidPlan) return;

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { data, error: entitlementError } = await supabase
      .from('user_entitlements')
      .select('id,metadata')
      .eq('user_id', user.id)
      .eq('entitlement_key', 'receipt_watermark_removal');

    if (entitlementError) {
      console.error('Receipt entitlement lookup failed:', entitlementError);
      return;
    }

    const unlocked = (data ?? []).some((entitlement: any) => {
      const metadata = entitlement.metadata ?? {};
      return (
        metadata.receiptTransactionId === group.transactionId ||
        metadata.receipt_transaction_id === group.transactionId
      );
    });

    setReceiptUnlocked(unlocked);
  }

  function printReceipt() {
    if (!receiptSale) return;
    window.print();
  }

  return (
    <div className="min-h-screen bg-[#f1f1f1] px-5 py-6 sm:px-8 lg:px-10 lg:py-8">
      <div className="mx-auto max-w-[1600px]">
        <div className="mb-8 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-gray-500">
              Revenue
            </p>

            <h1 className="text-3xl font-semibold tracking-tight text-gray-950 sm:text-4xl">
              Sales
            </h1>

            <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600">
              Record sales and see what is moving across your business.
            </p>

            <p className="mt-2 text-xs text-gray-500">
              Reporting in{' '}
              <span className="font-semibold text-gray-700">{selectedCurrency}</span>.
              NGN and XOF sales are kept separate.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={refreshSales}
              disabled={loading || refreshing}
              className="inline-flex items-center gap-2 border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
            >
              <RefreshCw
                size={16}
                className={loading || refreshing ? 'animate-spin' : ''}
              />
              Refresh
            </button>

            <div className="flex h-11 border border-gray-200 bg-white" role="group">
              {SUPPORTED_CURRENCIES.map((currency) => (
                <button
                  key={currency}
                  type="button"
                  onClick={() => setSelectedCurrency(currency)}
                  aria-pressed={selectedCurrency === currency}
                  className={`min-w-[58px] px-3 text-xs font-semibold transition ${
                    selectedCurrency === currency
                      ? 'bg-emerald-900 text-white'
                      : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {currency}
                </button>
              ))}
            </div>

            <div className="relative">
              <CalendarDays
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <select
                value={period}
                onChange={(event) => setPeriod(event.target.value as Period)}
                className="appearance-none border border-gray-200 bg-white py-2.5 pl-9 pr-9 text-sm text-gray-700 outline-none focus:border-emerald-900"
              >
                <option>Today</option>
                <option>This week</option>
                <option>This month</option>
                <option>Last month</option>
              </select>
              <ChevronDown
                size={15}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
              />
            </div>

            <button
              type="button"
              onClick={openSaleForm}
              className="inline-flex items-center gap-2 border border-emerald-900 bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-800"
            >
              <Plus size={17} />
              Record sale
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-6 flex items-start justify-between gap-4 border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
            <div className="flex items-start gap-3">
              <AlertCircle size={17} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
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

        <div className="mb-8 grid grid-cols-1 border border-gray-200 bg-white sm:grid-cols-2 lg:grid-cols-4">
          <Metric
            label="Sales revenue"
            value={loading ? '—' : formatCurrency(revenue, selectedCurrency)}
            icon={<CircleDollarSign size={18} />}
            description={`${period.toLowerCase()} completed ${selectedCurrency} sales`}
          />
          <Metric
            label="Sales"
            value={loading ? '—' : formatNumber(completedCount)}
            icon={<ShoppingBag size={18} />}
            description={`Completed ${selectedCurrency} purchases`}
          />
          <Metric
            label="Units sold"
            value={loading ? '—' : formatNumber(totalUnits)}
            icon={<Package size={18} />}
            description="Products moved"
          />
          <Metric
            label="Average sale"
            value={loading ? '—' : formatCurrency(averageSale, selectedCurrency)}
            icon={<TrendingUp size={18} />}
            description="Average completed purchase"
          />
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-6">
            <section className="border border-gray-200 bg-white p-5 sm:p-6">
              <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-gray-900">Sales movement</p>
                  <p className="mt-1 text-xs text-gray-500">
                    Daily completed {selectedCurrency} sales for the current week
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-gray-500">Peak day</p>
                  <p className="mt-1 text-sm font-semibold text-gray-900">
                    {formatCurrency(highestDay, selectedCurrency)}
                  </p>
                </div>
              </div>

              {loading ? (
                <div className="flex h-[230px] items-center justify-center text-sm text-gray-500">
                  <Loader2 size={17} className="mr-2 animate-spin" />
                  Loading sales...
                </div>
              ) : (
                <div className="flex h-[230px] items-end gap-2 border-b border-gray-200 pb-0 sm:gap-4">
                  {dailySales.map((item) => {
                    const height =
                      highestDay === 0
                        ? 8
                        : Math.max(8, Math.round((item.amount / highestDay) * 100));

                    return (
                      <div
                        key={item.key}
                        className="flex h-full flex-1 flex-col items-center justify-end"
                      >
                        <div className="mb-2 hidden text-[10px] text-gray-500 sm:block">
                          {item.amount > 0
                            ? formatCurrency(item.amount, selectedCurrency)
                            : '—'}
                        </div>
                        <div
                          className="w-full max-w-[54px] bg-emerald-900 transition hover:bg-emerald-800"
                          style={{ height: `${height}%` }}
                        />
                        <span className="mt-3 text-[11px] text-gray-500">
                          {item.day}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="border border-gray-200 bg-white">
              <div className="border-b border-gray-200 p-4 sm:p-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <p className="text-sm font-semibold text-gray-900">Recent sales</p>
                    <p className="mt-1 text-xs text-gray-500">
                      Purchases recorded in {selectedCurrency} for {period.toLowerCase()}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <div className="relative">
                      <Search
                        size={16}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                      />
                      <input
                        type="text"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Search sales"
                        className="w-full border border-gray-200 bg-[#f8f8f8] py-2.5 pl-9 pr-3 text-sm outline-none placeholder:text-gray-400 focus:border-emerald-900 sm:w-[220px]"
                      />
                    </div>

                    <select
                      value={statusFilter}
                      onChange={(event) => setStatusFilter(event.target.value)}
                      className="border border-gray-200 bg-[#f8f8f8] px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-emerald-900"
                    >
                      <option>All statuses</option>
                      <option>Completed</option>
                      <option>Pending</option>
                      <option>Cancelled</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[850px]">
                  <thead>
                    <tr className="border-b border-gray-200 bg-[#fafafa] text-left">
                      <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        Purchase
                      </th>
                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        Customer
                      </th>
                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        Items
                      </th>
                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        Amount
                      </th>
                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        Date
                      </th>
                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        Status
                      </th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>

                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan={7}>
                          <div className="flex min-h-[300px] items-center justify-center text-sm text-gray-500">
                            <Loader2 size={17} className="mr-2 animate-spin" />
                            Loading sales...
                          </div>
                        </td>
                      </tr>
                    ) : filteredGroups.length === 0 ? (
                      <tr>
                        <td colSpan={7}>
                          <div className="flex min-h-[300px] flex-col items-center justify-center px-6 text-center">
                            <div className="flex h-12 w-12 items-center justify-center bg-gray-50 text-gray-400">
                              <ShoppingBag size={21} />
                            </div>
                            <p className="mt-4 text-sm font-medium text-gray-900">
                              {periodGroups.length === 0
                                ? `No ${selectedCurrency} sales recorded`
                                : 'No sales found'}
                            </p>
                            <p className="mt-1 max-w-sm text-xs leading-5 text-gray-400">
                              {periodGroups.length === 0
                                ? `There are no ${selectedCurrency} sales recorded for ${period.toLowerCase()}.`
                                : 'Try changing your search or status filter.'}
                            </p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredGroups.map((group) => (
                        <tr
                          key={group.id}
                          className="border-b border-gray-100 transition hover:bg-[#fafafa]"
                        >
                          <td className="px-5 py-4">
                            <div className="flex items-center gap-3">
                              <ProductIcon />
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-gray-900">
                                  {group.productNames.length === 1
                                    ? group.productNames[0]
                                    : `${group.productNames[0]} + ${group.productNames.length - 1} more`}
                                </p>
                                <p className="mt-0.5 text-xs text-gray-500">
                                  {group.reference}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-4">
                            <p className="text-sm text-gray-700">
                              {group.customerName || 'Walk-in customer'}
                            </p>
                            {group.customerReference && (
                              <p className="mt-1 text-xs text-gray-400">
                                {group.customerReference}
                              </p>
                            )}
                          </td>

                          <td className="px-4 py-4 text-sm text-gray-700">
                            {group.items.length} {group.items.length === 1 ? 'line' : 'lines'}
                            <p className="mt-1 text-xs text-gray-400">
                              {formatNumber(group.totalQuantity)} units
                            </p>
                          </td>

                          <td className="px-4 py-4">
                            <p className="text-sm font-semibold text-gray-900">
                              {formatCurrency(group.totalAmount, group.currency)}
                            </p>
                          </td>

                          <td className="px-4 py-4">
                            <p className="text-sm text-gray-500">
                              {formatSaleDate(group.saleDate)}
                            </p>
                            <p className="mt-1 text-xs text-gray-400">
                              {formatSaleTime(group.items[0])}
                            </p>
                          </td>

                          <td className="px-4 py-4">
                            <StatusBadge status={group.status} />
                          </td>

                          <td className="relative px-4 py-4">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenSaleMenu((current) =>
                                  current === group.id ? null : group.id
                                )
                              }
                              className="p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
                              aria-label="Purchase actions"
                            >
                              <MoreHorizontal size={18} />
                            </button>

                            {openSaleMenu === group.id && (
                              <div className="absolute right-3 top-12 z-20 w-44 border border-gray-200 bg-white py-1 shadow-lg">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedSale(group);
                                    setOpenSaleMenu(null);
                                  }}
                                  className="w-full px-4 py-2.5 text-left text-xs text-gray-700 hover:bg-gray-50"
                                >
                                  View purchase
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenSaleMenu(null);
                                    openReceipt(group);
                                  }}
                                  className="w-full px-4 py-2.5 text-left text-xs text-gray-700 hover:bg-gray-50"
                                >
                                  View receipt
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden">
                {loading ? (
                  <div className="flex min-h-[300px] items-center justify-center text-sm text-gray-500">
                    <Loader2 size={17} className="mr-2 animate-spin" />
                    Loading sales...
                  </div>
                ) : filteredGroups.length === 0 ? (
                  <div className="flex min-h-[300px] flex-col items-center justify-center px-6 text-center">
                    <ShoppingBag size={28} className="text-gray-300" />
                    <p className="mt-4 text-sm font-medium text-gray-900">
                      {periodGroups.length === 0
                        ? `No ${selectedCurrency} sales recorded`
                        : 'No sales found'}
                    </p>
                    <p className="mt-1 text-xs leading-5 text-gray-400">
                      Try changing your search or status filter.
                    </p>
                  </div>
                ) : (
                  filteredGroups.map((group) => (
                    <div
                      key={group.id}
                      className="border-b border-gray-200 p-4 last:border-b-0"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <ProductIcon />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-gray-900">
                              {group.productNames.length === 1
                                ? group.productNames[0]
                                : `${group.productNames[0]} + ${group.productNames.length - 1} more`}
                            </p>
                            <p className="mt-1 text-xs text-gray-500">
                              {group.reference}
                            </p>
                          </div>
                        </div>
                        <p className="shrink-0 text-sm font-semibold text-gray-900">
                          {formatCurrency(group.totalAmount, group.currency)}
                        </p>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-4 border-t border-gray-100 pt-4">
                        <div>
                          <p className="text-xs text-gray-500">Customer</p>
                          <p className="mt-1 truncate text-sm text-gray-800">
                            {group.customerName || 'Walk-in customer'}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500">Items</p>
                          <p className="mt-1 text-sm text-gray-800">
                            {group.items.length} lines · {formatNumber(group.totalQuantity)} units
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500">Sale date</p>
                          <p className="mt-1 text-sm text-gray-800">
                            {formatSaleDate(group.saleDate)}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500">Status</p>
                          <div className="mt-1">
                            <StatusBadge status={group.status} />
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 flex gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedSale(group)}
                          className="flex-1 border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700"
                        >
                          View details
                        </button>
                        <button
                          type="button"
                          onClick={() => openReceipt(group)}
                          className="flex-1 border border-emerald-900 px-3 py-2 text-xs font-medium text-emerald-900"
                        >
                          Receipt
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="border-t border-gray-200 px-5 py-4">
                <p className="text-xs text-gray-500">
                  Showing {filteredGroups.length} of {periodGroups.length} {selectedCurrency} purchases
                </p>
              </div>
            </section>
          </div>

          <aside className="space-y-6">
            <section className="border border-gray-200 bg-white p-5">
              <div className="mb-5">
                <p className="text-sm font-semibold text-gray-900">Sales status</p>
                <p className="mt-1 text-xs text-gray-500">
                  {selectedCurrency} purchases by status
                </p>
              </div>

              <div className="space-y-4">
                <StatusSummary
                  label="Completed"
                  count={completedCount}
                  total={periodGroups.length}
                  className="text-emerald-700"
                />
                <StatusSummary
                  label="Pending"
                  count={pendingCount}
                  total={periodGroups.length}
                  className="text-amber-700"
                />
                <StatusSummary
                  label="Other"
                  count={Math.max(
                    periodGroups.length - completedCount - pendingCount,
                    0
                  )}
                  total={periodGroups.length}
                  className="text-gray-600"
                />
              </div>
            </section>

            <section className="border border-gray-200 bg-white p-5">
              <div className="mb-5">
                <p className="text-sm font-semibold text-gray-900">
                  Best-selling products
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  Based on units sold in {selectedCurrency}
                </p>
              </div>

              {productPerformance.length === 0 ? (
                <div className="py-6 text-center">
                  <Package size={22} className="mx-auto text-gray-300" />
                  <p className="mt-3 text-xs text-gray-500">
                    No {selectedCurrency} product sales yet.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {productPerformance.map((product, index) => (
                    <div key={product.id} className="flex items-center gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center border border-gray-200 text-xs font-semibold text-gray-500">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-gray-900">
                          {product.name}
                        </p>
                        <p className="mt-0.5 text-xs text-gray-500">
                          {formatNumber(product.units)} units
                        </p>
                      </div>
                      <p className="text-xs font-medium text-gray-700">
                        {formatCurrency(product.revenue, product.currency)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="border border-emerald-900 bg-emerald-900 p-5 text-white">
              <div className="mb-4 flex items-center gap-2">
                <TrendingUp size={17} />
                <span className="text-xs font-semibold uppercase tracking-[0.14em]">
                  Monietar Insight
                </span>
              </div>

              {periodGroups.length === 0 ? (
                <p className="text-sm leading-6 text-emerald-50">
                  Once you start recording {selectedCurrency} sales, Monietar will use them to give you a clearer view of what is moving and how sales contribute to your cash flow.
                </p>
              ) : completedCount === 0 ? (
                <p className="text-sm leading-6 text-emerald-50">
                  You have recorded {periodGroups.length} {selectedCurrency} purchases for this period, but none are marked as completed yet.
                </p>
              ) : (
                <p className="text-sm leading-6 text-emerald-50">
                  You recorded{' '}
                  <span className="font-medium text-white">
                    {formatNumber(completedCount)} completed purchases
                  </span>{' '}
                  with{' '}
                  <span className="font-medium text-white">
                    {formatNumber(totalUnits)} units
                  </span>{' '}
                  moved during this period.
                </p>
              )}

              <p className="mt-3 text-xs leading-5 text-emerald-200">
                Insights are based on the sales information you've recorded.
              </p>
            </section>

            <section className="border border-gray-200 bg-white">
              <div className="border-b border-gray-200 px-5 py-4">
                <p className="text-sm font-semibold text-gray-900">Quick actions</p>
              </div>
              <div className="divide-y divide-gray-100">
                <button
                  type="button"
                  onClick={openSaleForm}
                  className="flex w-full items-center justify-between px-5 py-4 text-left text-sm text-gray-700 transition hover:bg-[#fafafa]"
                >
                  <span>Record a sale</span>
                  <Plus size={16} className="text-gray-400" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = '/dashboard/transactions';
                  }}
                  className="flex w-full items-center justify-between px-5 py-4 text-left text-sm text-gray-700 transition hover:bg-[#fafafa]"
                >
                  <span>View transactions</span>
                  <ArrowUpRight size={16} className="text-gray-400" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = '/dashboard/inventory';
                  }}
                  className="flex w-full items-center justify-between px-5 py-4 text-left text-sm text-gray-700 transition hover:bg-[#fafafa]"
                >
                  <span>View inventory</span>
                  <ArrowUpRight size={16} className="text-gray-400" />
                </button>
              </div>
            </section>

            <section className="border border-gray-200 bg-white p-5">
              <div className="mb-4 flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center border border-gray-200 bg-gray-50 text-emerald-900">
                  <Clock3 size={16} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-900">Live sales data</p>
                  <p className="text-xs text-gray-500">Connected to your account</p>
                </div>
              </div>
              <p className="text-xs leading-5 text-gray-500">
                Sales shown here come directly from your Monietar sales records and are filtered to your account and selected currency.
              </p>
            </section>
          </aside>
        </div>

        <div className="mt-6 border-t border-gray-200 pt-5">
          <div className="flex flex-col gap-2 text-xs text-gray-500 sm:flex-row sm:items-center sm:justify-between">
            <p>Sales are linked directly to your account.</p>
            <p className="text-gray-400">
              Revenue is calculated from completed {selectedCurrency} purchases only.
            </p>
          </div>
        </div>
      </div>

      {/* Multi-item sale modal */}
      {showRecordSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-6">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto border border-gray-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 sm:px-6">
              <div>
                <p className="text-sm font-semibold text-gray-900">Record a sale</p>
                <p className="mt-1 text-xs text-gray-500">
                  Add every product included in this customer's purchase.
                </p>
              </div>
              <button
                type="button"
                onClick={closeSaleForm}
                disabled={recordingSale}
                className="p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 disabled:opacity-50"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitSale}>
              <div className="space-y-5 p-5 sm:p-6">
                {saleFormError && (
                  <div className="flex items-start gap-3 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    <AlertCircle size={17} className="mt-0.5 shrink-0" />
                    <span>{saleFormError}</span>
                  </div>
                )}

                {products.length === 0 ? (
                  <div className="border border-amber-200 bg-amber-50 px-4 py-4">
                    <p className="text-sm font-medium text-amber-900">
                      No supported products are available in your inventory.
                    </p>
                    <p className="mt-1 text-xs leading-5 text-amber-800">
                      Add an active product priced in NGN or XOF before recording a sale.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="border border-gray-200 bg-gray-50 p-4">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-gray-700">
                          Add a product
                        </p>
                        {cartItems.length > 0 && (
                          <span className="text-xs text-gray-500">
                            Purchase currency: {cartCurrency}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                          <label htmlFor="sale-product" className="mb-2 block text-xs font-medium text-gray-700">
                            Product
                          </label>
                          <div className="relative">
                            <select
                              id="sale-product"
                              value={selectedProductId}
                              onChange={(event) => handleProductChange(event.target.value)}
                              disabled={recordingSale}
                              className="w-full appearance-none border border-gray-200 bg-white px-3 py-2.5 pr-9 text-sm text-gray-700 outline-none focus:border-emerald-900 disabled:bg-gray-50"
                            >
                              <option value="">Select a product</option>
                              {products.map((product) => (
                                <option
                                  key={product.id}
                                  value={product.id}
                                  disabled={
                                    cartItems.length > 0 &&
                                    product.currency !== cartCurrency
                                  }
                                >
                                  {product.name}
                                  {product.sku ? ` · ${product.sku}` : ''}
                                  {' · '}
                                  {product.currency}
                                </option>
                              ))}
                            </select>
                            <ChevronDown
                              size={15}
                              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
                            />
                          </div>
                        </div>

                        <div>
                          <label htmlFor="sale-quantity" className="mb-2 block text-xs font-medium text-gray-700">
                            Quantity
                          </label>
                          <input
                            id="sale-quantity"
                            type="number"
                            min="0"
                            step={selectedProduct?.is_service ? '0.01' : '1'}
                            value={saleQuantity}
                            onChange={(event) => setSaleQuantity(event.target.value)}
                            disabled={recordingSale}
                            className="w-full border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-emerald-900 disabled:bg-gray-50"
                          />
                        </div>

                        <div>
                          <label htmlFor="sale-unit-price" className="mb-2 block text-xs font-medium text-gray-700">
                            Unit price
                          </label>
                          <input
                            id="sale-unit-price"
                            type="number"
                            min="0"
                            step="0.01"
                            value={saleUnitPrice}
                            onChange={(event) => setSaleUnitPrice(event.target.value)}
                            disabled={recordingSale}
                            placeholder="0"
                            className="w-full border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-emerald-900 disabled:bg-gray-50"
                          />
                        </div>
                      </div>

                      {selectedProduct && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-3">
                          <div className="text-xs text-gray-500">
                            {selectedProduct.is_service
                              ? 'Service'
                              : `Available: ${formatNumber(selectedProductStock ?? 0)} ${selectedProduct.unit || 'units'}`}
                            {' · '}
                            Currency: {selectedProduct.currency}
                          </div>
                          <div className="text-xs font-medium text-gray-800">
                            Line total: {formatCurrency(currentLineTotal, selectedProduct.currency ?? 'NGN')}
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={addCartItem}
                        disabled={!selectedProduct || recordingSale}
                        className="mt-4 inline-flex items-center gap-2 border border-emerald-900 bg-emerald-900 px-4 py-2.5 text-xs font-medium text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Plus size={15} />
                        Add product to sale
                      </button>
                    </div>

                    <div>
                      <div className="mb-3 flex items-center justify-between">
                        <p className="text-xs font-semibold uppercase tracking-wide text-gray-700">
                          Products in this sale
                        </p>
                        <span className="text-xs text-gray-500">
                          {cartItems.length} {cartItems.length === 1 ? 'product' : 'products'}
                        </span>
                      </div>

                      {cartItems.length === 0 ? (
                        <div className="border border-dashed border-gray-300 px-4 py-8 text-center">
                          <ShoppingBag size={22} className="mx-auto text-gray-300" />
                          <p className="mt-3 text-sm font-medium text-gray-700">
                            No products added yet
                          </p>
                          <p className="mt-1 text-xs text-gray-400">
                            Select a product above and add it to this purchase.
                          </p>
                        </div>
                      ) : (
                        <div className="divide-y divide-gray-100 border border-gray-200">
                          {cartItems.map((item) => (
                            <div key={item.key} className="p-3 sm:p-4">
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-gray-900">
                                    {item.productName}
                                  </p>
                                  <p className="mt-1 text-xs text-gray-500">
                                    {item.currency} · {item.unit || (item.isService ? 'service' : 'unit')}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeCartItem(item.key)}
                                  disabled={recordingSale}
                                  className="p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
                                  aria-label={`Remove ${item.productName}`}
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>

                              <div className="mt-3 grid grid-cols-2 gap-3">
                                <div>
                                  <label className="mb-1 block text-[11px] text-gray-500">
                                    Quantity
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    step={item.isService ? '0.01' : '1'}
                                    value={item.quantity}
                                    onChange={(event) =>
                                      updateCartItem(item.key, 'quantity', event.target.value)
                                    }
                                    disabled={recordingSale}
                                    className="w-full border border-gray-200 px-2.5 py-2 text-sm outline-none focus:border-emerald-900"
                                  />
                                </div>
                                <div>
                                  <label className="mb-1 block text-[11px] text-gray-500">
                                    Unit price
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={item.unitPrice}
                                    onChange={(event) =>
                                      updateCartItem(item.key, 'unitPrice', event.target.value)
                                    }
                                    disabled={recordingSale}
                                    className="w-full border border-gray-200 px-2.5 py-2 text-sm outline-none focus:border-emerald-900"
                                  />
                                </div>
                              </div>

                              <div className="mt-3 flex items-center justify-between">
                                <span className="text-xs text-gray-500">Line total</span>
                                <span className="text-sm font-semibold text-gray-900">
                                  {formatCurrency(
                                    toNumber(item.quantity) * toNumber(item.unitPrice),
                                    item.currency
                                  )}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {cartItems.length > 0 && cartCurrency === 'XOF' && (
                      <div className="space-y-2 border border-amber-200 bg-amber-50/60 p-3">
                        <label htmlFor="sale-exchange-rate" className="block text-xs font-medium text-gray-700">
                          Actual exchange rate
                        </label>
                        <div className="flex border border-gray-200 bg-white">
                          <span className="border-r border-gray-200 px-3 py-2.5 text-xs text-gray-500">
                            ₦ per 1 XOF
                          </span>
                          <input
                            id="sale-exchange-rate"
                            type="number"
                            min="0.000001"
                            step="any"
                            inputMode="decimal"
                            value={saleExchangeRate}
                            onChange={(event) => setSaleExchangeRate(event.target.value)}
                            disabled={recordingSale}
                            required
                            placeholder="Enter agreed rate"
                            className="min-w-0 flex-1 px-3 py-2.5 text-sm text-gray-700 outline-none disabled:bg-gray-50"
                          />
                        </div>
                        <p className="text-[11px] leading-5 text-gray-600">
                          Use the actual rate agreed for this purchase. The naira value is calculated from the combined sale total.
                        </p>
                        {cartTotal > 0 && Number(saleExchangeRate) > 0 && (
                          <p className="text-xs font-medium text-gray-800">
                            Naira value: {formatCurrency(cartTotal * Number(saleExchangeRate), 'NGN')}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="customer-name" className="mb-2 block text-xs font-medium text-gray-700">
                          Customer
                        </label>
                        <input
                          id="customer-name"
                          type="text"
                          value={customerName}
                          onChange={(event) => setCustomerName(event.target.value)}
                          disabled={recordingSale}
                          placeholder="Walk-in customer"
                          className="w-full border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none placeholder:text-gray-400 focus:border-emerald-900 disabled:bg-gray-50"
                        />
                      </div>

                      <div>
                        <label htmlFor="customer-reference" className="mb-2 block text-xs font-medium text-gray-700">
                          Reference
                        </label>
                        <input
                          id="customer-reference"
                          type="text"
                          value={customerReference}
                          onChange={(event) => setCustomerReference(event.target.value)}
                          disabled={recordingSale}
                          placeholder="Optional"
                          className="w-full border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none placeholder:text-gray-400 focus:border-emerald-900 disabled:bg-gray-50"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="sale-date" className="mb-2 block text-xs font-medium text-gray-700">
                        Sale date
                      </label>
                      <input
                        id="sale-date"
                        type="date"
                        value={saleDate}
                        onChange={(event) => setSaleDate(event.target.value)}
                        disabled={recordingSale}
                        className="w-full border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-emerald-900 disabled:bg-gray-50"
                      />
                    </div>

                    <div>
                      <label htmlFor="sale-notes" className="mb-2 block text-xs font-medium text-gray-700">
                        Notes
                      </label>
                      <textarea
                        id="sale-notes"
                        value={saleNotes}
                        onChange={(event) => setSaleNotes(event.target.value)}
                        disabled={recordingSale}
                        rows={3}
                        placeholder="Optional sale notes"
                        className="w-full resize-none border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none placeholder:text-gray-400 focus:border-emerald-900 disabled:bg-gray-50"
                      />
                    </div>

                    <div className="border border-gray-200 bg-gray-50 px-4 py-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-gray-500">
                          Purchase total
                        </span>
                        <span className="text-lg font-semibold text-gray-950">
                          {formatCurrency(cartTotal, cartCurrency)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between">
                        <span className="text-xs text-gray-500">
                          Total quantity
                        </span>
                        <span className="text-xs font-medium text-gray-700">
                          {formatNumber(cartQuantity)}
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-gray-200 px-5 py-4 sm:px-6">
                <button
                  type="button"
                  onClick={closeSaleForm}
                  disabled={recordingSale}
                  className="border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={recordingSale || cartItems.length === 0}
                  className="inline-flex items-center gap-2 border border-emerald-900 bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {recordingSale && <Loader2 size={16} className="animate-spin" />}
                  {recordingSale ? 'Recording...' : 'Record purchase'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Purchase details */}
      {selectedSale && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 px-4 py-6">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto border border-gray-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <p className="text-sm font-semibold text-gray-900">Purchase details</p>
                <p className="mt-1 text-xs text-gray-500">
                  Reference {selectedSale.reference}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSale(null)}
                className="p-1.5 text-gray-400 hover:bg-gray-100"
                aria-label="Close purchase details"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-5 p-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-gray-500">Customer</p>
                  <p className="mt-1 text-sm font-medium text-gray-900">
                    {selectedSale.customerName || 'Walk-in customer'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Date</p>
                  <p className="mt-1 text-sm font-medium text-gray-900">
                    {formatSaleDate(selectedSale.saleDate)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Status</p>
                  <div className="mt-1">
                    <StatusBadge status={selectedSale.status} />
                  </div>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Reference</p>
                  <p className="mt-1 text-sm font-medium text-gray-900">
                    {selectedSale.reference}
                  </p>
                </div>
              </div>

              <div>
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-600">
                  Items purchased
                </p>
                <div className="divide-y divide-gray-100 border border-gray-200">
                  {selectedSale.items.map((item) => (
                    <div key={item.id} className="flex items-start justify-between gap-4 p-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-gray-900">
                          {item.product_name}
                        </p>
                        <p className="mt-1 text-xs text-gray-500">
                          {formatNumber(item.quantity)} × {formatCurrency(item.unit_price, item.currency)}
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-semibold text-gray-900">
                        {formatCurrency(item.total_amount, item.currency)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {selectedSale.notes && (
                <div>
                  <p className="text-xs text-gray-500">Notes</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-gray-700">
                    {selectedSale.notes}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between border border-gray-200 bg-gray-50 px-4 py-3">
                <span className="text-xs text-gray-500">Purchase total</span>
                <span className="text-base font-semibold text-gray-950">
                  {formatCurrency(selectedSale.totalAmount, selectedSale.currency)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  const group = selectedSale;
                  setSelectedSale(null);
                  openReceipt(group);
                }}
                className="inline-flex w-full items-center justify-center gap-2 border border-emerald-900 bg-emerald-900 px-4 py-3 text-sm font-medium text-white hover:bg-emerald-800"
              >
                <Receipt size={16} />
                View receipt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Receipt preview */}
      {receiptSale && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 px-4 py-6">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto border border-gray-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 print:hidden">
              <div>
                <p className="text-sm font-semibold text-gray-900">Receipt preview</p>
                <p className="mt-1 text-xs text-gray-500">
                  {receiptUnlocked || hasPaidPlan
                    ? 'Watermark-free receipt'
                    : 'Free plan receipt preview'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptSale(null)}
                className="p-1.5 text-gray-400 hover:bg-gray-100"
                aria-label="Close receipt"
              >
                <X size={18} />
              </button>
            </div>

            <div id="monietar-receipt" className="relative overflow-hidden bg-white p-6 sm:p-9">
              {!receiptUnlocked && !hasPaidPlan && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
                  <span className="-rotate-[32deg] whitespace-nowrap text-5xl font-black tracking-[0.18em] text-gray-200/70 sm:text-6xl">
                    MONIETAR
                  </span>
                </div>
              )}

              <div className="relative">
                <div className="border-b border-gray-200 pb-5 text-center">
                  <p className="text-xl font-bold tracking-tight text-emerald-900">
                    MONIETAR
                  </p>
                  <p className="mt-1 text-xs text-gray-500">Sales receipt</p>
                </div>

                <div className="mt-5 flex justify-between gap-4">
                  <div>
                    <p className="text-xs text-gray-500">Receipt reference</p>
                    <p className="mt-1 text-sm font-semibold text-gray-900">
                      {receiptSale.reference}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-gray-500">Date</p>
                    <p className="mt-1 text-sm font-medium text-gray-900">
                      {formatSaleDate(receiptSale.saleDate)}
                    </p>
                  </div>
                </div>

                <div className="mt-5">
                  <p className="text-xs text-gray-500">Customer</p>
                  <p className="mt-1 text-sm font-medium text-gray-900">
                    {receiptSale.customerName || 'Walk-in customer'}
                  </p>
                </div>

                <div className="mt-6">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] border-b border-gray-200 pb-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    <span>Item</span>
                    <span className="text-right">Amount</span>
                  </div>

                  {receiptSale.items.map((item) => (
                    <div
                      key={item.id}
                      className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b border-gray-100 py-3"
                    >
                      <div>
                        <p className="text-sm font-medium text-gray-900">
                          {item.product_name}
                        </p>
                        <p className="mt-1 text-xs text-gray-500">
                          {formatNumber(item.quantity)} × {formatCurrency(item.unit_price, item.currency)}
                        </p>
                      </div>
                      <p className="text-sm font-medium text-gray-900">
                        {formatCurrency(item.total_amount, item.currency)}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-gray-300 pt-4">
                  <span className="text-sm font-semibold text-gray-900">Total paid</span>
                  <span className="text-lg font-bold text-gray-950">
                    {formatCurrency(receiptSale.totalAmount, receiptSale.currency)}
                  </span>
                </div>

                <div className="mt-8 border-t border-gray-200 pt-4 text-center">
                  <p className="text-xs text-gray-500">Thank you for your purchase.</p>
                  <p className="mt-1 text-[10px] text-gray-400">
                    Generated with Monietar
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2 border-t border-gray-200 p-4 print:hidden sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs text-gray-500">
                {receiptUnlocked || hasPaidPlan
                  ? 'This receipt is eligible for watermark-free printing.'
                  : 'Free receipts include a Monietar watermark.'}
              </div>
              <button
                type="button"
                onClick={printReceipt}
                className="inline-flex items-center justify-center gap-2 border border-emerald-900 bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-800"
              >
                <Printer size={16} />
                Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}

      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden !important;
          }

          #monietar-receipt,
          #monietar-receipt * {
            visibility: visible !important;
          }

          #monietar-receipt {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            padding: 24px !important;
          }

          @page {
            size: auto;
            margin: 12mm;
          }
        }
      `}</style>
    </div>
  );
}
