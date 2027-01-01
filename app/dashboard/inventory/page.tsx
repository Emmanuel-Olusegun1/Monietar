'use client';

import {
  AlertCircle,
  ArrowUp,
  Boxes,
  CircleAlert,
  CheckCircle2,
  DollarSign,
  Loader2,
  MoreHorizontal,
  Package,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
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

type Currency = 'NGN' | 'XOF';

type ProductStatus =
  | 'Healthy'
  | 'Low stock'
  | 'Out of stock'
  | 'Service';

type InventoryFilter =
  | 'all'
  | 'healthy'
  | 'low'
  | 'out'
  | 'services';

type StockAction = 'add' | 'adjust';

interface ProductCategory {
  id: string;
  name: string;
}

interface InventoryCacheSnapshot {
  activeBusinessId: string;
  products: Product[];
  categories: ProductCategory[];
}

interface Product {
  id: string;
  user_id: string;
  category_id: string | null;
  category_name: string;
  sku: string | null;
  barcode: string | null;
  name: string;
  description: string | null;
  image_url: string | null;
  unit: string | null;
  cost_price: number;
  selling_price: number;
  currency: Currency;
  minimum_stock: number;
  reorder_level: number;
  current_stock: number;
  reserved_stock: number;
  available_stock: number;
  is_service: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface ProductForm {
  name: string;
  sku: string;
  barcode: string;
  category_id: string;
  description: string;
  unit: string;
  cost_price: string;
  selling_price: string;
  currency: Currency;
  minimum_stock: string;
  reorder_level: string;
  current_stock: string;
  is_service: boolean;
}

interface StockForm {
  quantity: string;
}

interface ProductQueryRow {
  id: string;
  user_id: string;
  category_id: string | null;
  sku: string | null;
  barcode: string | null;
  name: string;
  description: string | null;
  image_url: string | null;
  unit: string | null;
  cost_price: number | string | null;
  selling_price: number | string | null;
  currency: string | null;
  minimum_stock: number | string | null;
  reorder_level: number | string | null;
  current_stock: number | string | null;
  reserved_stock: number | string | null;
  available_stock: number | string | null;
  is_service: boolean | null;
  is_active: boolean | null;
  created_at: string;
  updated_at: string;
  product_categories:
    | ProductCategory
    | ProductCategory[]
    | null;
}

interface PaidInventoryInsight {
  product_id: string;
  product_name: string;
  currency: string;
  current_stock: number | string;
  available_stock: number | string;
  reorder_level: number | string;
  sold_units: number | string;
  average_daily_sales: number | string;
  suggested_quantity: number | null;
  has_sales_history: boolean;
}

const EMPTY_FORM: ProductForm = {
  name: '',
  sku: '',
  barcode: '',
  category_id: '',
  description: '',
  unit: 'piece',
  cost_price: '',
  selling_price: '',
  currency: 'NGN',
  minimum_stock: '',
  reorder_level: '',
  current_stock: '',
  is_service: false,
};

const EMPTY_STOCK_FORM: StockForm = {
  quantity: '',
};

function formatMoney(
  amount: number,
  currency: Currency = 'NGN'
) {
  if (currency === 'XOF') {
    return `CFA ${Math.round(amount).toLocaleString(
      'en-US'
    )}`;
  }

  return `₦${amount.toLocaleString('en-NG', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

function formatNumber(amount: number) {
  return new Intl.NumberFormat('en-NG', {
    maximumFractionDigits: 0,
  }).format(amount);
}

function toNumber(
  value: number | string | null | undefined
) {
  if (value === null || value === undefined) {
    return 0;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeCurrency(
  value: unknown
): Currency {
  return String(value).toUpperCase() === 'XOF'
    ? 'XOF'
    : 'NGN';
}

function getAvailableStock(product: Product) {
  return Math.max(
    toNumber(
      product.available_stock ??
        product.current_stock -
          product.reserved_stock
    ),
    0
  );
}

function getProductStatus(
  product: Product
): ProductStatus {
  if (product.is_service) {
    return 'Service';
  }

  const availableStock =
    getAvailableStock(product);

  if (availableStock <= 0) {
    return 'Out of stock';
  }

  const threshold = Math.max(
    toNumber(product.reorder_level),
    toNumber(product.minimum_stock)
  );

  if (
    threshold > 0 &&
    availableStock <= threshold
  ) {
    return 'Low stock';
  }

  return 'Healthy';
}

function getStockValue(product: Product) {
  if (product.is_service) {
    return 0;
  }

  return (
    getAvailableStock(product) *
    toNumber(product.cost_price)
  );
}

function getStatusClasses(
  status: ProductStatus
) {
  switch (status) {
    case 'Out of stock':
      return 'border-red-200 bg-red-50 text-red-700';

    case 'Low stock':
      return 'border-amber-200 bg-amber-50 text-amber-700';

    case 'Service':
      return 'border-blue-200 bg-blue-50 text-blue-700';

    default:
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
}

function getCategoryName(
  relation:
    | ProductCategory
    | ProductCategory[]
    | null
    | undefined
) {
  if (Array.isArray(relation)) {
    return relation[0]?.name ?? 'Uncategorized';
  }

  return relation?.name ?? 'Uncategorized';
}

function normalizeProduct(
  product: ProductQueryRow
): Product {
  const currentStock = toNumber(
    product.current_stock
  );

  const reservedStock = toNumber(
    product.reserved_stock
  );

  const availableStock = toNumber(
    product.available_stock ??
      currentStock - reservedStock
  );

  return {
    id: product.id,
    user_id: product.user_id,
    category_id:
      product.category_id ?? null,
    category_name: getCategoryName(
      product.product_categories
    ),
    sku: product.sku ?? null,
    barcode: product.barcode ?? null,
    name: product.name,
    description:
      product.description ?? null,
    image_url:
      product.image_url ?? null,
    unit: product.unit ?? 'piece',
    cost_price: toNumber(
      product.cost_price
    ),
    selling_price: toNumber(
      product.selling_price
    ),
    currency: normalizeCurrency(
      product.currency
    ),
    minimum_stock: toNumber(
      product.minimum_stock
    ),
    reorder_level: toNumber(
      product.reorder_level
    ),
    current_stock: currentStock,
    reserved_stock: reservedStock,
    available_stock: availableStock,
    is_service: Boolean(
      product.is_service
    ),
    is_active:
      product.is_active !== false,
    created_at: product.created_at,
    updated_at: product.updated_at,
  };
}

function ProductImage({
  product,
  large = false,
}: {
  product: Product;
  large?: boolean;
}) {
  if (product.image_url) {
    return (
      <div
        className={`shrink-0 overflow-hidden border border-gray-200 bg-gray-50 ${
          large
            ? 'h-14 w-14'
            : 'h-11 w-11'
        }`}
      >
        <img
          src={product.image_url}
          alt={product.name}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center border border-gray-200 bg-gray-50 text-emerald-900 ${
        large
          ? 'h-14 w-14'
          : 'h-11 w-11'
      }`}
    >
      <Package
        size={large ? 20 : 17}
        strokeWidth={1.6}
      />
    </div>
  );
}

function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string;
  value: string;
  detail: string;
  icon: typeof Package;
}) {
  return (
    <div className="border border-gray-200 bg-white p-5">
      <div className="mb-5 flex items-start justify-between">
        <div className="flex h-10 w-10 items-center justify-center border border-gray-200 bg-[#f8f8f8]">
          <Icon
            size={18}
            strokeWidth={1.7}
            className="text-emerald-900"
          />
        </div>
      </div>

      <p className="text-sm text-gray-500">
        {label}
      </p>

      <p className="mt-1 text-2xl font-semibold tracking-tight text-gray-950">
        {value}
      </p>

      <p className="mt-2 text-xs text-gray-500">
        {detail}
      </p>
    </div>
  );
}

function StatusBadge({
  status,
}: {
  status: ProductStatus;
}) {
  return (
    <span
      className={`inline-flex border px-2.5 py-1 text-[11px] font-medium ${getStatusClasses(
        status
      )}`}
    >
      {status}
    </span>
  );
}

export default function InventoryPage() {
  const [supabase] = useState(() =>
    createClient()
  );
  const {
    features: planFeatures,
    loading: planLoading,
    error: planError,
  } = usePlanAccess();

  const [products, setProducts] =
    useState<Product[]>([]);

  const [categories, setCategories] =
    useState<ProductCategory[]>([]);

  const [activeBusinessId, setActiveBusinessId] =
    useState<string | null>(null);
  const [insightPeriodDays, setInsightPeriodDays] =
    useState<7 | 30>(7);
  const [paidInventoryInsights, setPaidInventoryInsights] =
    useState<PaidInventoryInsight[]>([]);
  const [paidInsightsLoading, setPaidInsightsLoading] =
    useState(false);
  const [paidInsightsError, setPaidInsightsError] =
    useState<string | null>(null);

  const [showNewCategory, setShowNewCategory] =
    useState(false);

  const [newCategoryName, setNewCategoryName] =
    useState('');

  const [savingCategory, setSavingCategory] =
    useState(false);

  const [categoryError, setCategoryError] =
    useState<string | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [refreshing, setRefreshing] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [search, setSearch] =
    useState('');

  const [categoryFilter, setCategoryFilter] =
    useState('all');

  const [inventoryFilter, setInventoryFilter] =
    useState<InventoryFilter>('all');

  const [showFilters, setShowFilters] =
    useState(false);

  const [showAddProduct, setShowAddProduct] =
    useState(false);

  const [editingProduct, setEditingProduct] =
    useState<Product | null>(null);

  const [showOptionalDetails, setShowOptionalDetails] =
    useState(false);

  const [savingProduct, setSavingProduct] =
    useState(false);

  const [formError, setFormError] =
    useState<string | null>(null);

  const [productForm, setProductForm] =
    useState<ProductForm>(EMPTY_FORM);

  const [openProductMenu, setOpenProductMenu] =
    useState<string | null>(null);

  const [stockAction, setStockAction] =
    useState<StockAction | null>(null);

  const [selectedStockProduct, setSelectedStockProduct] =
    useState<Product | null>(null);

  const [stockForm, setStockForm] =
    useState<StockForm>(EMPTY_STOCK_FORM);

  const [savingStock, setSavingStock] =
    useState(false);

  const [stockFormError, setStockFormError] =
    useState<string | null>(null);
  const loadRequest = useRef<Promise<void> | null>(null);

  const loadData = useCallback(
    async (showLoader = true, forceRefresh = false) => {
      if (loadRequest.current) return loadRequest.current;

      const request = (async () => {
      setError(null);

      if (showLoader) {
        setLoading(true);
      }

      const {
        data: { session },
        error: authError,
      } = await supabase.auth.getSession();
      const user = session?.user ?? null;

      if (authError || !user) {
        console.error(
          'Inventory authentication error:',
          authError
        );

        setError(
          authError
            ? 'We could not verify your account.'
            : 'You need to be signed in to view your inventory.'
        );

        setLoading(false);
        return;
      }

      const cacheKey = `inventory:${user.id}`;
      const cached = getDashboardCache<InventoryCacheSnapshot>(cacheKey);
      if (cached) {
        setActiveBusinessId(cached.value.activeBusinessId);
        setProducts(cached.value.products);
        setCategories(cached.value.categories);
        setLoading(false);

        if (!forceRefresh && isDashboardCacheFresh(cached)) return;
      } else {
        try {
          const savedSnapshot =
            await getUserOfflineSnapshot<InventoryCacheSnapshot>(
              user.id,
              'inventory-page',
            );
          if (savedSnapshot) {
            setActiveBusinessId(savedSnapshot.activeBusinessId);
            setProducts(savedSnapshot.products);
            setCategories(savedSnapshot.categories);
            setLoading(false);
          }
        } catch (cacheError) {
          console.error('Could not restore saved Inventory data:', cacheError);
        }
      }

      // Categories belong to a business, not directly to a user.
      // Match the business-selection convention used elsewhere in Monietar:
      // the earliest active business is the user's active business.
      const {
        data: businesses,
        error: businessError,
      } = await supabase
        .from('businesses')
        .select('id')
        .eq('owner_id', user.id)
        .eq('is_active', true)
        .order('created_at', { ascending: true })
        .limit(1);

      if (businessError) {
        console.error('Inventory business query error:', businessError);
        setError('We could not load your business information. Please try again.');
        setLoading(false);
        return;
      }

      let activeBusiness = businesses?.[0] ?? null;

      // Keep Inventory consistent with the rest of Monietar by provisioning
      // the default business profile if an authenticated user has none yet.
      if (!activeBusiness) {
        try {
          const provisionResponse = await fetch('/api/business/provision', {
            method: 'POST',
          });
          const provisionData = await provisionResponse.json();

          if (!provisionResponse.ok || !provisionData.business?.id) {
            console.error(
              'Inventory business provisioning error:',
              provisionData.error || 'Business profile unavailable'
            );
            setError('We could not find or set up your business profile. Please try again.');
            setLoading(false);
            return;
          }

          activeBusiness = { id: provisionData.business.id };
        } catch (provisionError) {
          console.error('Inventory business provisioning error:', provisionError);
          setError('We could not find or set up your business profile. Please try again.');
          setLoading(false);
          return;
        }
      }

      setActiveBusinessId(activeBusiness.id);

      const [
        productsResult,
        categoriesResult,
      ] = await Promise.all([
        supabase
          .from('products')
          .select(`
            id,
            user_id,
            category_id,
            sku,
            barcode,
            name,
            description,
            image_url,
            unit,
            cost_price,
            selling_price,
            currency,
            minimum_stock,
            reorder_level,
            current_stock,
            reserved_stock,
            available_stock,
            is_service,
            is_active,
            created_at,
            updated_at,
            product_categories (
              id,
              name
            )
          `)
          .eq('user_id', user.id)
          .order('created_at', {
            ascending: false,
          }),

        supabase
          .from('product_categories')
          .select('id, name')
          .eq('business_id', activeBusiness.id)
          .order('name', {
            ascending: true,
          }),
      ]);

      if (productsResult.error) {
        console.error(
          'Inventory products query error:',
          productsResult.error
        );
      }

      if (categoriesResult.error) {
        console.error(
          'Inventory categories query error:',
          categoriesResult.error
        );
      }

      if (
        productsResult.error ||
        categoriesResult.error
      ) {
        setError(
          productsResult.error
            ? `We could not load your products. ${
                productsResult.error.message ||
                ''
              }`.trim()
            : 'We could not load your product categories.'
        );

        setLoading(false);
        return;
      }

      const rawProducts =
        (productsResult.data ??
          []) as ProductQueryRow[];

      const normalizedProducts: Product[] =
        rawProducts.map(
          (product: ProductQueryRow) =>
            normalizeProduct(product)
        );

      setProducts(normalizedProducts);

      setCategories(
        (categoriesResult.data ??
          []) as ProductCategory[]
      );
      const snapshot: InventoryCacheSnapshot = {
        activeBusinessId: activeBusiness.id,
        products: normalizedProducts,
        categories: (categoriesResult.data ?? []) as ProductCategory[],
      };
      setDashboardCache<InventoryCacheSnapshot>(cacheKey, snapshot);
      void saveUserOfflineSnapshot(
        user.id,
        'inventory-page',
        snapshot,
      ).catch((cacheError) => {
        console.error('Could not save Inventory data for fast startup:', cacheError);
      });

      setLoading(false);
      })();

      loadRequest.current = request;
      try {
        await request;
      } finally {
        if (loadRequest.current === request) {
          loadRequest.current = null;
        }
      }
    },
    [supabase]
  );

  useEffect(() => {
    loadData(true);

    const handleVisibilityChange =
      () => {
        if (
          document.visibilityState ===
          'visible'
        ) {
          loadData(false);
        }
      };

    document.addEventListener(
      'visibilitychange',
      handleVisibilityChange
    );

    return () => {
      document.removeEventListener(
        'visibilitychange',
        handleVisibilityChange
      );
    };
  }, [loadData]);

  const totalProducts = useMemo(
    () =>
      products.filter(
        (product: Product) =>
          product.is_active
      ).length,
    [products]
  );

  const totalUnits = useMemo(
    () =>
      products
        .filter(
          (product: Product) =>
            product.is_active &&
            !product.is_service
        )
        .reduce(
          (
            total: number,
            product: Product
          ) =>
            total +
            Math.max(
              getAvailableStock(product),
              0
            ),
          0
        ),
    [products]
  );

  const lowStock = useMemo(
    () =>
      products.filter(
        (product: Product) =>
          product.is_active &&
          getProductStatus(product) ===
            'Low stock'
      ).length,
    [products]
  );

  const hasPaidInventoryInsights =
    planFeatures.inventory_restock_suggestions === true &&
    planFeatures.inventory_movement_analytics === true;

  useEffect(() => {
    let mounted = true;

    async function loadPaidInventoryInsights() {
      if (planLoading || !activeBusinessId) return;

      if (planError) {
        setPaidInsightsError(planError);
        setPaidInsightsLoading(false);
        return;
      }

      if (!hasPaidInventoryInsights) {
        setPaidInventoryInsights([]);
        setPaidInsightsError(null);
        setPaidInsightsLoading(false);
        return;
      }

      setPaidInsightsLoading(true);
      setPaidInsightsError(null);

      try {
        const parameters = new URLSearchParams({
          businessId: activeBusinessId,
          periodDays: String(insightPeriodDays),
        });
        const response = await fetch(
          `/api/inventory/insights?${parameters.toString()}`,
          { cache: 'no-store' }
        );
        const result = (await response.json()) as {
          products?: PaidInventoryInsight[];
          error?: string;
        };

        if (!response.ok || !Array.isArray(result.products)) {
          throw new Error(
            result.error || 'Unable to load paid inventory insights.'
          );
        }

        if (mounted) setPaidInventoryInsights(result.products);
      } catch (insightsError) {
        console.error('Paid inventory insights failed:', insightsError);
        if (mounted) {
          setPaidInventoryInsights([]);
          setPaidInsightsError(
            insightsError instanceof Error
              ? insightsError.message
              : 'Unable to load paid inventory insights.'
          );
        }
      } finally {
        if (mounted) setPaidInsightsLoading(false);
      }
    }

    void loadPaidInventoryInsights();

    return () => {
      mounted = false;
    };
  }, [
    activeBusinessId,
    hasPaidInventoryInsights,
    insightPeriodDays,
    planError,
    planLoading,
  ]);

  const movementProducts = paidInventoryInsights
    .filter((product) => product.has_sales_history)
    .sort((a, b) => toNumber(b.sold_units) - toNumber(a.sold_units));
  const fastMovingProducts = movementProducts.slice(0, 5);
  const slowMovingProducts = [...movementProducts]
    .reverse()
    .slice(0, 5);

  const stockValueByCurrency =
    useMemo(() => {
      const totals: Record<
        Currency,
        number
      > = {
        NGN: 0,
        XOF: 0,
      };

      products
        .filter(
          (product: Product) =>
            product.is_active &&
            !product.is_service
        )
        .forEach(
          (product: Product) => {
            totals[product.currency] +=
              getStockValue(product);
          }
        );

      return totals;
    }, [products]);

  const stockValueDisplay = useMemo(() => {
    const entries = (
      Object.entries(
        stockValueByCurrency
      ) as [
        Currency,
        number
      ][]
    ).filter(
      ([, value]: [Currency, number]) =>
        value > 0
    );

    if (entries.length === 0) {
      return '₦0';
    }

    if (entries.length === 1) {
      const [currency, value] =
        entries[0];

      return formatMoney(
        value,
        currency
      );
    }

    return `${formatMoney(
      entries.find(
        ([currency]: [
          Currency,
          number
        ]) => currency === 'NGN'
      )?.[1] ?? 0,
      'NGN'
    )} · ${formatMoney(
      entries.find(
        ([currency]: [
          Currency,
          number
        ]) => currency === 'XOF'
      )?.[1] ?? 0,
      'XOF'
    )}`;
  }, [stockValueByCurrency]);

  const filteredProducts = useMemo(() => {
    const query =
      search.trim().toLowerCase();

    return products.filter(
      (product: Product) => {
        if (!product.is_active) {
          return false;
        }

        const matchesSearch =
          !query ||
          product.name
            .toLowerCase()
            .includes(query) ||
          product.sku
            ?.toLowerCase()
            .includes(query) ||
          product.barcode
            ?.toLowerCase()
            .includes(query) ||
          product.category_name
            .toLowerCase()
            .includes(query);

        const matchesCategory =
          categoryFilter ===
            'all' ||
          product.category_id ===
            categoryFilter;

        const status =
          getProductStatus(product);

        let matchesInventory = true;

        switch (
          inventoryFilter
        ) {
          case 'healthy':
            matchesInventory =
              status === 'Healthy';
            break;

          case 'low':
            matchesInventory =
              status === 'Low stock';
            break;

          case 'out':
            matchesInventory =
              status ===
              'Out of stock';
            break;

          case 'services':
            matchesInventory =
              status === 'Service';
            break;

          default:
            matchesInventory = true;
        }

        return (
          matchesSearch &&
          matchesCategory &&
          matchesInventory
        );
      }
    );
  }, [
    products,
    search,
    categoryFilter,
    inventoryFilter,
  ]);

  const attentionProducts =
    useMemo(
      () =>
        products
          .filter(
            (product: Product) =>
              product.is_active &&
              !product.is_service &&
              (getProductStatus(
                product
              ) === 'Low stock' ||
                getProductStatus(
                  product
                ) === 'Out of stock')
          )
          .sort(
            (
              a: Product,
              b: Product
            ) => {
              const aStatus =
                getProductStatus(a);

              const bStatus =
                getProductStatus(b);

              if (
                aStatus ===
                  'Out of stock' &&
                bStatus !==
                  'Out of stock'
              ) {
                return -1;
              }

              if (
                aStatus !==
                  'Out of stock' &&
                bStatus ===
                  'Out of stock'
              ) {
                return 1;
              }

              return (
                getAvailableStock(a) -
                getAvailableStock(b)
              );
            }
          )
          .slice(0, 5),
      [products]
    );

  function resetProductForm() {
    setProductForm({
      ...EMPTY_FORM,
    });

    setFormError(null);
  }

  function openAddProduct() {
    setError(null);
    setEditingProduct(null);
    setShowOptionalDetails(false);
    setShowNewCategory(false);
    setNewCategoryName('');
    setCategoryError(null);
    resetProductForm();
    setShowAddProduct(true);
  }

  function openEditProduct(product: Product) {
    setError(null);
    setOpenProductMenu(null);
    setEditingProduct(product);
    setShowNewCategory(false);
    setNewCategoryName('');
    setCategoryError(null);
    setShowOptionalDetails(
      Boolean(product.sku || product.barcode || product.description)
    );
    setProductForm({
      name: product.name,
      sku: product.sku ?? '',
      barcode: product.barcode ?? '',
      category_id: product.category_id ?? '',
      description: product.description ?? '',
      unit: product.unit ?? 'piece',
      cost_price: String(product.cost_price),
      selling_price: String(product.selling_price),
      currency: product.currency,
      minimum_stock: String(Math.max(product.minimum_stock, product.reorder_level)),
      reorder_level: String(Math.max(product.minimum_stock, product.reorder_level)),
      current_stock: String(product.current_stock),
      is_service: product.is_service,
    });
    setFormError(null);
    setShowAddProduct(true);
  }

  async function handleAddCategory() {
    const name = newCategoryName.trim();
    if (!name) {
      setCategoryError('Enter a category name.');
      return;
    }

    if (!activeBusinessId) {
      setCategoryError('Your business profile is not ready. Refresh the page and try again.');
      return;
    }

    const existing = categories.find(
      (category) => category.name.trim().toLowerCase() === name.toLowerCase()
    );
    if (existing) {
      setProductForm((current) => ({ ...current, category_id: existing.id }));
      setCategoryError(null);
      setNewCategoryName('');
      setShowNewCategory(false);
      return;
    }

    setSavingCategory(true);
    setCategoryError(null);
    const { data, error: insertError } = await supabase
      .from('product_categories')
      .insert({
        business_id: activeBusinessId,
        name,
      })
      .select('id, name')
      .single();

    if (insertError || !data) {
      console.error('Category creation error:', insertError);
      setCategoryError(
        insertError?.code === '23505'
          ? 'This category already exists. Choose it from the category list.'
          : 'We could not add this category. Please try again.'
      );
      setSavingCategory(false);
      return;
    }

    const createdCategory = data as ProductCategory;
    setCategories((current) =>
      [...current, createdCategory].sort((a, b) => a.name.localeCompare(b.name))
    );
    setProductForm((current) => ({
      ...current,
      category_id: createdCategory.id,
    }));
    setNewCategoryName('');
    setShowNewCategory(false);
    setSavingCategory(false);
  }

  function updateProductForm(
    field: keyof ProductForm,
    value: string | boolean
  ) {
    setProductForm(
      (
        current: ProductForm
      ) => ({
        ...current,
        [field]: value,
      })
    );
  }

  async function handleCreateProduct(
    event?: FormEvent
  ) {
    event?.preventDefault();

    const name = productForm.name.trim();
    if (!name) {
      setFormError('Enter a product name.');
      return;
    }

    const costPrice = Number(productForm.cost_price || 0);
    const sellingPrice = Number(productForm.selling_price || 0);
    const currentStock = Number(productForm.current_stock || 0);
    const reorderLevel = Number(productForm.reorder_level || productForm.minimum_stock || 0);

    if (
      !Number.isFinite(costPrice) || costPrice < 0 ||
      !Number.isFinite(sellingPrice) || sellingPrice < 0
    ) {
      setFormError('Enter valid product prices.');
      return;
    }

    if (
      !Number.isFinite(currentStock) || currentStock < 0 ||
      !Number.isFinite(reorderLevel) || reorderLevel < 0
    ) {
      setFormError('Enter valid stock values.');
      return;
    }

    if (!productForm.is_service && !editingProduct && !Number.isInteger(currentStock)) {
      setFormError('Stock quantity must be a whole number.');
      return;
    }

    setSavingProduct(true);
    setFormError(null);
    setError(null);

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      setFormError(
        authError
          ? 'We could not verify your account.'
          : 'You need to be signed in to save this product.'
      );
      setSavingProduct(false);
      return;
    }

    // A product must belong to the active business so the owner INSERT RLS policy can verify ownership.
    if (!activeBusinessId) {
      setFormError('Your business profile could not be verified. Please refresh and try again.');
      setSavingProduct(false);
      return;
    }

    const productPayload = {
      category_id: productForm.category_id || null,
      sku: productForm.sku.trim() || null,
      barcode: productForm.barcode.trim() || null,
      name,
      description: productForm.description.trim() || null,
      unit: productForm.unit.trim() || 'piece',
      cost_price: costPrice,
      selling_price: sellingPrice,
      currency: productForm.currency,
      minimum_stock: Math.round(reorderLevel),
      reorder_level: Math.round(reorderLevel),
      is_service: productForm.is_service,
      ...(productForm.is_service ? { current_stock: 0 } : {}),
    };

    const productSelect = `
      id,
      user_id,
      category_id,
      sku,
      barcode,
      name,
      description,
      image_url,
      unit,
      cost_price,
      selling_price,
      currency,
      minimum_stock,
      reorder_level,
      current_stock,
      reserved_stock,
      available_stock,
      is_service,
      is_active,
      created_at,
      updated_at,
      product_categories (
        id,
        name
      )
    `;

    let data: ProductQueryRow | null = null;
    let productError: { code?: string; message?: string } | null = null;

    if (editingProduct) {
      const result = await supabase
        .from('products')
        .update({
          ...productPayload,
          updated_at: new Date().toISOString(),
        })
        .eq('id', editingProduct.id)
        .eq('user_id', user.id)
        .select(productSelect)
        .single();

      data = result.data as ProductQueryRow | null;
      productError = result.error;
    } else {
      const result = await supabase
        .from('products')
        .insert({
          ...productPayload,
          user_id: user.id,
          business_id: activeBusinessId,
          current_stock: productForm.is_service ? 0 : Math.round(currentStock),
          reserved_stock: 0,
          is_active: true,
        })
        .select(productSelect)
        .single();

      data = result.data as ProductQueryRow | null;
      productError = result.error;
    }

    if (productError || !data) {
      console.error('Product save error:', productError);
      setFormError(
        productError?.code === '23505'
          ? 'A product with this SKU or barcode may already exist.'
          : 'We could not save this product. Please check the details and try again.'
      );
      setSavingProduct(false);
      return;
    }

    const savedProduct = normalizeProduct(data as ProductQueryRow);
    setProducts((current) =>
      editingProduct
        ? current.map((item) => item.id === savedProduct.id ? savedProduct : item)
        : [savedProduct, ...current]
    );

    setShowAddProduct(false);
    setEditingProduct(null);
    setShowOptionalDetails(false);
    resetProductForm();
    setSavingProduct(false);
  }

  function openStockModal(
    product: Product | null,
    action: StockAction
  ) {
    if (product?.is_service) {
      return;
    }

    setOpenProductMenu(null);
    setSelectedStockProduct(
      product
    );
    setStockAction(action);
    setStockForm({
      ...EMPTY_STOCK_FORM,
    });
    setStockFormError(null);
  }

  function closeStockModal() {
    if (savingStock) {
      return;
    }

    setStockAction(null);
    setSelectedStockProduct(
      null
    );
    setStockForm({
      ...EMPTY_STOCK_FORM,
    });
    setStockFormError(null);
  }

  function handleStockProductChange(
    productId: string
  ) {
    const product =
      products.find(
        (item: Product) =>
          item.id === productId
      ) ?? null;

    setSelectedStockProduct(
      product
    );

    setStockFormError(null);
    setStockForm({
      ...EMPTY_STOCK_FORM,
    });
  }

  async function handleStockUpdate(
    event?: FormEvent
  ) {
    event?.preventDefault();

    if (!stockAction) {
      return;
    }

    if (!selectedStockProduct) {
      setStockFormError(
        'Select a product first.'
      );
      return;
    }

    const quantity = Number(
      stockForm.quantity
    );

    if (
      !Number.isFinite(
        quantity
      ) ||
      quantity <= 0
    ) {
      setStockFormError(
        'Enter a quantity greater than zero.'
      );
      return;
    }

    if (
      !Number.isInteger(quantity)
    ) {
      setStockFormError(
        'Stock quantity must be a whole number.'
      );
      return;
    }

    const product =
      selectedStockProduct;

    const currentStock =
      toNumber(
        product.current_stock
      );

    const reservedStock =
      toNumber(
        product.reserved_stock
      );

    let nextCurrentStock =
      currentStock;

    if (
      stockAction === 'add'
    ) {
      nextCurrentStock =
        currentStock +
        quantity;
    } else {
      nextCurrentStock =
        quantity;

      if (
        nextCurrentStock <
        reservedStock
      ) {
        setStockFormError(
          `Stock cannot be set below the ${formatNumber(
            reservedStock
          )} items currently reserved.`
        );
        return;
      }
    }

    setSavingStock(true);
    setStockFormError(null);

    const {
      data: { user },
      error: authError,
    } =
      await supabase.auth.getUser();

    if (
      authError ||
      !user
    ) {
      setStockFormError(
        authError
          ? 'We could not verify your account.'
          : 'You need to be signed in to update stock.'
      );
      setSavingStock(false);
      return;
    }

    /*
     * Fetch the latest stock value before updating.
     * This prevents the update from being based only
     * on an older value in the UI.
     */
    const {
      data: latestProduct,
      error: latestProductError,
    } = await supabase
      .from('products')
      .select(
        'id, current_stock, reserved_stock, is_service'
      )
      .eq(
        'id',
        product.id
      )
      .eq(
        'user_id',
        user.id
      )
      .single();

    if (
      latestProductError ||
      !latestProduct
    ) {
      setStockFormError(
        latestProductError?.message
          ? `We could not verify the latest stock. ${latestProductError.message}`
          : 'We could not verify the latest stock.'
      );

      setSavingStock(false);
      return;
    }

    if (
      latestProduct.is_service
    ) {
      setStockFormError(
        'Services do not use physical stock.'
      );
      setSavingStock(false);
      return;
    }

    const latestCurrentStock =
      toNumber(
        latestProduct.current_stock
      );

    const latestReservedStock =
      toNumber(
        latestProduct.reserved_stock
      );

    let finalCurrentStock =
      latestCurrentStock;

    if (
      stockAction === 'add'
    ) {
      finalCurrentStock =
        latestCurrentStock +
        quantity;
    } else {
      finalCurrentStock =
        quantity;

      if (
        finalCurrentStock <
        latestReservedStock
      ) {
        setStockFormError(
          `Stock cannot be set below the ${formatNumber(
            latestReservedStock
          )} items currently reserved.`
        );
        setSavingStock(false);
        return;
      }
    }

    const {
      data,
      error: updateError,
    } = await supabase
      .from('products')
      .update({
        current_stock:
          Math.round(
            finalCurrentStock
          ),
        updated_at:
          new Date().toISOString(),
      })
      .eq(
        'id',
        product.id
      )
      .eq(
        'user_id',
        user.id
      )
      .select(`
        id,
        user_id,
        category_id,
        sku,
        barcode,
        name,
        description,
        image_url,
        unit,
        cost_price,
        selling_price,
        currency,
        minimum_stock,
        reorder_level,
        current_stock,
        reserved_stock,
        available_stock,
        is_service,
        is_active,
        created_at,
        updated_at,
        product_categories (
          id,
          name
        )
      `)
      .single();

    if (
      updateError ||
      !data
    ) {
      console.error(
        'Stock update error:',
        updateError
      );

      setStockFormError(
        updateError?.message
          ? `We could not update the stock. ${updateError.message}`
          : 'We could not update the stock.'
      );

      setSavingStock(false);
      return;
    }

    const updatedProduct =
      normalizeProduct(
        data as ProductQueryRow
      );

    setProducts(
      (current: Product[]) =>
        current.map(
          (item: Product) =>
            item.id ===
            updatedProduct.id
              ? updatedProduct
              : item
        )
    );

    setSavingStock(false);
    setStockAction(null);
    setSelectedStockProduct(null);
    setStockForm({ ...EMPTY_STOCK_FORM });
    setStockFormError(null);
  }

  async function refreshInventory() {
    setOpenProductMenu(null);
    setRefreshing(true);

    try {
      await loadData(false, true);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f7f7f5] text-gray-900">
      <div className="mx-auto max-w-[1600px] px-5 py-6 sm:px-8 lg:px-10 lg:py-8">
        {/* Header */}
        <div className="mb-8 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div>
            <div className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-emerald-900">
              <Boxes size={14} />
              Business
            </div>

            <h1 className="text-3xl font-semibold tracking-tight text-gray-950 sm:text-4xl">
              Inventory
            </h1>

            <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-500">
              Manage your products, prices and
              stock in one place.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={
                refreshInventory
              }
              disabled={
                loading ||
                refreshing
              }
              className="flex h-11 items-center justify-center gap-2 border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw
                size={16}
                className={
                  loading ||
                  refreshing
                    ? 'animate-spin'
                    : ''
                }
              />
              Refresh
            </button>

            <button
              type="button"
              onClick={
                openAddProduct
              }
              disabled={loading}
              className="flex h-11 items-center justify-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-gray-300"
            >
              <Plus size={17} />
              Add product
            </button>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="mb-6 flex items-start justify-between gap-4 border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
            <div className="flex items-start gap-3">
              <AlertCircle
                size={17}
                className="mt-0.5 shrink-0"
              />

              <span>{error}</span>
            </div>

            <button
              type="button"
              onClick={() =>
                setError(null)
              }
              className="shrink-0"
              aria-label="Dismiss error"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Metrics */}
        <section className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Products"
            value={
              loading
                ? '—'
                : String(
                    totalProducts
                  )
            }
            detail="Active products in your catalogue"
            icon={Package}
          />

          <MetricCard
            label="Items in stock"
            value={
              loading
                ? '—'
                : formatNumber(
                    totalUnits
                  )
            }
            detail="Current available physical stock"
            icon={Boxes}
          />

          <MetricCard
            label="Stock value"
            value={
              loading
                ? '—'
                : stockValueDisplay
            }
            detail="Based on recorded cost prices"
            icon={DollarSign}
          />

          <MetricCard
            label="Low stock"
            value={
              loading
                ? '—'
                : String(
                    lowStock
                  )
            }
            detail="Based on your recorded stock levels"
            icon={CircleAlert}
          />
        </section>

        <section className="mb-6 border border-gray-200 bg-white">
          <div className="flex flex-col gap-4 border-b border-gray-200 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-900">
                Paid inventory insights
              </p>
              <h2 className="mt-1 text-base font-semibold text-gray-950">
                Restock and product movement
              </h2>
              <p className="mt-1 text-xs leading-5 text-gray-500">
                Use completed sales, current stock, and a rolling period to plan
                your next order.
              </p>
            </div>
            <div className="flex gap-2">
              {([7, 30] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setInsightPeriodDays(days)}
                  aria-pressed={insightPeriodDays === days}
                  className={`border px-3 py-2 text-xs font-medium ${
                    insightPeriodDays === days
                      ? 'border-emerald-900 bg-emerald-900 text-white'
                      : 'border-gray-300 bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {days} days
                </button>
              ))}
            </div>
          </div>

          {planLoading || paidInsightsLoading ? (
            <div className="p-6 text-sm text-gray-500">
              Loading inventory insights…
            </div>
          ) : planError || paidInsightsError ? (
            <div className="p-6 text-sm text-red-700">
              {planError || paidInsightsError}
            </div>
          ) : !hasPaidInventoryInsights ? (
            <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium text-gray-900">
                  Upgrade to unlock inventory insights
                </p>
                <p className="mt-1 max-w-3xl text-xs leading-5 text-gray-500">
                  Retail Starter keeps stock tracking, automatic stock
                  reduction, and in-app low-stock warnings. Paid plans add
                  email alerts, restock suggestions, and fast/slow-moving
                  rankings.
                </p>
              </div>
              <a
                href="/pricing"
                className="w-fit shrink-0 border border-emerald-900 px-4 py-2.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
              >
                Compare plans
              </a>
            </div>
          ) : (
            <div className="grid gap-0 xl:grid-cols-[1.2fr_1fr_1fr]">
              <div className="border-b border-gray-200 p-5 xl:border-b-0 xl:border-r">
                <h3 className="text-sm font-semibold text-gray-900">
                  Restock suggestions
                </h3>
                {paidInventoryInsights.length === 0 ? (
                  <p className="mt-4 text-xs text-gray-500">
                    Add products to see restock suggestions.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-gray-100">
                    {paidInventoryInsights.map((product) => (
                      <div
                        key={product.product_id}
                        className="flex items-center justify-between gap-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-gray-900">
                            {product.product_name}
                          </p>
                          <p className="mt-1 text-[11px] text-gray-500">
                            {formatNumber(toNumber(product.available_stock))}{' '}
                            available ·{' '}
                            {product.has_sales_history
                              ? `${toNumber(product.average_daily_sales).toFixed(1)} sold/day`
                              : 'Not enough sales history'}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-[10px] uppercase tracking-wide text-gray-400">
                            Suggested
                          </p>
                          <p className="mt-1 text-xs font-semibold text-emerald-900">
                            {product.suggested_quantity === null
                              ? 'Not enough sales history'
                              : product.suggested_quantity === 0
                                ? 'No restock needed'
                                : `${formatNumber(product.suggested_quantity)} units`}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {[
                { title: 'Fast-moving', products: fastMovingProducts },
                { title: 'Slow-moving', products: slowMovingProducts },
              ].map(({ title, products: rankedProducts }) => (
                <div
                  key={title}
                  className="border-b border-gray-200 p-5 last:border-b-0 xl:border-b-0 xl:border-r last:xl:border-r-0"
                >
                  <h3 className="text-sm font-semibold text-gray-900">
                    {title} · {insightPeriodDays} days
                  </h3>
                  {rankedProducts.length === 0 ? (
                    <p className="mt-4 text-xs text-gray-500">
                      Not enough sales history
                    </p>
                  ) : (
                    <ol className="mt-3 space-y-3">
                      {rankedProducts.map((product, index) => (
                        <li
                          key={product.product_id}
                          className="flex items-center justify-between gap-3 text-xs"
                        >
                          <span className="min-w-0 truncate text-gray-700">
                            <span className="mr-2 text-gray-400">
                              {index + 1}.
                            </span>
                            {product.product_name}
                          </span>
                          <span className="shrink-0 font-medium text-gray-900">
                            {formatNumber(toNumber(product.sold_units))} sold
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Main Layout */}
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0">
            <section className="border border-gray-200 bg-white">
              {/* Toolbar */}
              <div className="flex flex-col gap-3 border-b border-gray-200 p-4 lg:flex-row lg:items-center">
                <div className="relative min-w-0 flex-1">
                  <Search
                    size={17}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                  />

                  <input
                    value={search}
                    onChange={(
                      event
                    ) =>
                      setSearch(
                        event.target
                          .value
                      )
                    }
                    placeholder="Search products..."
                    className="h-11 w-full border border-gray-300 bg-white pl-10 pr-4 text-sm text-gray-900 outline-none transition-colors placeholder:text-gray-400 focus:border-emerald-900"
                  />
                </div>

                <select
                  value={
                    categoryFilter
                  }
                  onChange={(
                    event
                  ) =>
                    setCategoryFilter(
                      event.target
                        .value
                    )
                  }
                  className="h-11 border border-gray-300 bg-white px-3 text-sm text-gray-700 outline-none focus:border-emerald-900"
                >
                  <option value="all">
                    All categories
                  </option>

                  {categories.map(
                    (
                      category: ProductCategory
                    ) => (
                      <option
                        key={
                          category.id
                        }
                        value={
                          category.id
                        }
                      >
                        {
                          category.name
                        }
                      </option>
                    )
                  )}
                </select>

                <button
                  type="button"
                  onClick={() =>
                    setShowFilters(
                      (
                        current
                      ) =>
                        !current
                    )
                  }
                  className={`flex h-11 items-center justify-center gap-2 border px-4 text-sm font-medium transition-colors ${
                    showFilters ||
                    inventoryFilter !==
                      'all'
                      ? 'border-emerald-900 bg-emerald-900 text-white'
                      : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <SlidersHorizontal
                    size={16}
                  />
                  Filters
                </button>
              </div>

              {/* Filters */}
              {showFilters && (
                <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 bg-gray-50 px-4 py-3">
                  {(
                    [
                      [
                        'all',
                        'All products',
                      ],
                      [
                        'healthy',
                        'Healthy',
                      ],
                      [
                        'low',
                        'Low stock',
                      ],
                      [
                        'out',
                        'Out of stock',
                      ],
                      [
                        'services',
                        'Services',
                      ],
                    ] as const
                  ).map(
                    ([
                      value,
                      label,
                    ]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() =>
                          setInventoryFilter(
                            value
                          )
                        }
                        className={`border px-3 py-2 text-xs font-medium transition-colors ${
                          inventoryFilter ===
                          value
                            ? 'border-emerald-900 bg-emerald-900 text-white'
                            : 'border-gray-300 bg-white text-gray-600 hover:bg-gray-100'
                        }`}
                      >
                        {label}
                      </button>
                    )
                  )}
                </div>
              )}

              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[900px]">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50">
                      <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-500">
                        Product
                      </th>

                      <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-500">
                        Price
                      </th>

                      <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-500">
                        In stock
                      </th>

                      <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-500">
                        Low-stock warning
                      </th>

                      <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-500">
                        Stock value
                      </th>

                      <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-500">
                        Status
                      </th>

                      <th className="w-12 px-3 py-3" />
                    </tr>
                  </thead>

                  <tbody>
                    {loading ? (
                      <tr>
                        <td
                          colSpan={7}
                        >
                          <div className="flex min-h-[320px] items-center justify-center">
                            <div className="flex items-center gap-2 text-sm text-gray-500">
                              <Loader2
                                size={17}
                                className="animate-spin"
                              />
                              Loading inventory...
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : filteredProducts.length ===
                      0 ? (
                      <tr>
                        <td
                          colSpan={7}
                        >
                          <div className="flex min-h-[320px] flex-col items-center justify-center px-6 text-center">
                            <div className="flex h-12 w-12 items-center justify-center bg-gray-50 text-gray-400">
                              <Package
                                size={20}
                                strokeWidth={
                                  1.7
                                }
                              />
                            </div>

                            <p className="mt-4 text-sm font-medium text-gray-900">
                              {products.length ===
                              0
                                ? 'No products yet'
                                : 'No products found'}
                            </p>

                            <p className="mt-1 max-w-sm text-xs leading-5 text-gray-400">
                              {products.length ===
                              0
                                ? 'Add your first product to start building your catalogue.'
                                : 'Try changing your search or filters.'}
                            </p>

                            {products.length ===
                              0 && (
                              <button
                                type="button"
                                onClick={
                                  openAddProduct
                                }
                                className="mt-5 flex h-10 items-center gap-2 bg-emerald-900 px-4 text-sm font-medium text-white hover:bg-emerald-800"
                              >
                                <Plus
                                  size={
                                    15
                                  }
                                />
                                Add product
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredProducts.map(
                        (
                          product: Product
                        ) => {
                          const status =
                            getProductStatus(
                              product
                            );

                          const availableStock =
                            getAvailableStock(
                              product
                            );

                          return (
                            <tr
                              key={
                                product.id
                              }
                              className="border-b border-gray-100 last:border-b-0 hover:bg-gray-50/70"
                            >
                              <td className="px-5 py-4">
                                <div className="flex items-center gap-3">
                                  <ProductImage
                                    product={
                                      product
                                    }
                                  />

                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-medium text-gray-900">
                                      {
                                        product.name
                                      }
                                    </p>

                                    <div className="mt-1 flex items-center gap-2 text-xs text-gray-400">
                                      <span>
                                        {
                                          product.category_name
                                        }
                                      </span>

                                      {product.sku && (
                                        <>
                                          <span>
                                            •
                                          </span>

                                          <span>
                                            SKU{' '}
                                            {
                                              product.sku
                                            }
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              <td className="px-5 py-4">
                                <p className="text-sm font-medium text-gray-900">
                                  {formatMoney(
                                    product.selling_price,
                                    product.currency
                                  )}
                                </p>

                                <p className="mt-1 text-xs text-gray-400">
                                  per{' '}
                                  {product.unit ||
                                    'unit'}
                                </p>
                              </td>

                              <td className="px-5 py-4">
                                {product.is_service ? (
                                  <span className="text-sm text-gray-500">
                                    Service
                                  </span>
                                ) : (
                                  <>
                                    <p className="text-sm font-medium text-gray-900">
                                      {formatNumber(
                                        availableStock
                                      )}
                                    </p>

                                    <p className="mt-1 text-xs text-gray-400">
                                      {product.unit ||
                                        'pieces'}
                                    </p>
                                  </>
                                )}
                              </td>

                              <td className="px-5 py-4">
                                {product.is_service ? (
                                  <span className="text-xs text-gray-400">
                                    —
                                  </span>
                                ) : (
                                  <span className="text-sm text-gray-700">
                                    {Math.max(product.reorder_level, product.minimum_stock) > 0
                                      ? formatNumber(Math.max(product.reorder_level, product.minimum_stock))
                                      : 'Not set'}
                                  </span>
                                )}
                              </td>

                              <td className="px-5 py-4">
                                {product.is_service ? (
                                  <span className="text-xs text-gray-400">
                                    —
                                  </span>
                                ) : (
                                  <span className="text-sm font-medium text-gray-900">
                                    {formatMoney(
                                      getStockValue(
                                        product
                                      ),
                                      product.currency
                                    )}
                                  </span>
                                )}
                              </td>

                              <td className="px-5 py-4">
                                <StatusBadge
                                  status={
                                    status
                                  }
                                />
                              </td>

                              <td className="relative px-3 py-4">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpenProductMenu(
                                      (
                                        current
                                      ) =>
                                        current ===
                                        product.id
                                          ? null
                                          : product.id
                                    )
                                  }
                                  className="flex h-8 w-8 items-center justify-center text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                                  aria-label={`Actions for ${product.name}`}
                                >
                                  <MoreHorizontal
                                    size={
                                      17
                                    }
                                  />
                                </button>

                                {openProductMenu ===
                                  product.id && (
                                  <div className="absolute right-3 top-12 z-20 w-52 border border-gray-200 bg-white py-1 shadow-lg">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openEditProduct(product)
                                      }
                                      className="w-full px-4 py-2.5 text-left text-xs text-gray-700 hover:bg-gray-50"
                                    >
                                      Edit product
                                    </button>

                                    {!product.is_service && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            openStockModal(
                                              product,
                                              'add'
                                            )
                                          }
                                          className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs text-gray-700 hover:bg-gray-50"
                                        >
                                          <span>Record stock received</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() =>
                                            openStockModal(
                                              product,
                                              'adjust'
                                            )
                                          }
                                          className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs text-gray-700 hover:bg-gray-50"
                                        >
                                          <span>Correct stock quantity</span>
                                        </button>
                                      </>
                                    )}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        }
                      )
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden">
                {loading ? (
                  <div className="flex min-h-[320px] items-center justify-center">
                    <div className="flex items-center gap-2 text-sm text-gray-500">
                      <Loader2
                        size={17}
                        className="animate-spin"
                      />
                      Loading inventory...
                    </div>
                  </div>
                ) : filteredProducts.length ===
                  0 ? (
                  <div className="flex min-h-[320px] flex-col items-center justify-center px-6 text-center">
                    <div className="flex h-12 w-12 items-center justify-center bg-gray-50 text-gray-400">
                      <Package
                        size={20}
                        strokeWidth={
                          1.7
                        }
                      />
                    </div>

                    <p className="mt-4 text-sm font-medium text-gray-900">
                      {products.length ===
                      0
                        ? 'No products yet'
                        : 'No products found'}
                    </p>

                    <p className="mt-1 max-w-sm text-xs leading-5 text-gray-400">
                      {products.length ===
                      0
                        ? 'Add your first product to start building your catalogue.'
                        : 'Try changing your search or filters.'}
                    </p>

                    {products.length ===
                      0 && (
                      <button
                        type="button"
                        onClick={
                          openAddProduct
                        }
                        className="mt-5 flex h-10 items-center gap-2 bg-emerald-900 px-4 text-sm font-medium text-white hover:bg-emerald-800"
                      >
                        <Plus size={15} />
                        Add product
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-gray-100">
                    {filteredProducts.map(
                      (
                        product: Product
                      ) => {
                        const status =
                          getProductStatus(
                            product
                          );

                        const availableStock =
                          getAvailableStock(
                            product
                          );

                        return (
                          <div
                            key={
                              product.id
                            }
                            className="p-5"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex min-w-0 items-center gap-3">
                                <ProductImage
                                  product={
                                    product
                                  }
                                  large
                                />

                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-gray-900">
                                    {
                                      product.name
                                    }
                                  </p>

                                  <p className="mt-1 truncate text-xs text-gray-400">
                                    {
                                      product.category_name
                                    }
                                  </p>
                                </div>
                              </div>

                              <StatusBadge
                                status={
                                  status
                                }
                              />
                            </div>

                            <div className="mt-5 grid grid-cols-2 gap-4">
                              <div>
                                <p className="text-xs text-gray-400">
                                  Selling
                                  price
                                </p>

                                <p className="mt-1 text-sm font-medium text-gray-900">
                                  {formatMoney(
                                    product.selling_price,
                                    product.currency
                                  )}
                                </p>
                              </div>

                              <div>
                                <p className="text-xs text-gray-400">
                                  Stock
                                </p>

                                <p className="mt-1 text-sm font-medium text-gray-900">
                                  {product.is_service
                                    ? 'Service'
                                    : `${formatNumber(
                                        availableStock
                                      )} ${
                                        product.unit ||
                                        'pieces'
                                      }`}
                                </p>
                              </div>
                            </div>

                            {!product.is_service && (
                              <>
                                <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-4">
                                  <span className="text-xs text-gray-400">
                                    Low-stock warning
                                    level
                                  </span>

                                  <span className="text-xs font-medium text-gray-700">
                                    {Math.max(product.reorder_level, product.minimum_stock) > 0
                                      ? formatNumber(Math.max(product.reorder_level, product.minimum_stock))
                                      : 'Not set'}
                                  </span>
                                </div>

                                <div className="mt-4 flex items-center justify-between">
                                  <span className="text-xs text-gray-400">
                                    Stock
                                    value
                                  </span>

                                  <span className="text-xs font-medium text-gray-700">
                                    {formatMoney(
                                      getStockValue(
                                        product
                                      ),
                                      product.currency
                                    )}
                                  </span>
                                </div>
                              </>
                            )}

                            <div className="mt-4 grid grid-cols-2 gap-2">
                              {!product.is_service && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openStockModal(
                                        product,
                                        'add'
                                      )
                                    }
                                    className="flex items-center justify-center gap-2 border border-gray-300 bg-white px-3 py-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                                  >
                                    <Plus
                                      size={
                                        14
                                      }
                                    />
                                    Record stock received
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      openStockModal(
                                        product,
                                        'adjust'
                                      )
                                    }
                                    className="flex items-center justify-center gap-2 border border-gray-300 bg-white px-3 py-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                                  >
                                    <Settings2
                                      size={
                                        14
                                      }
                                    />
                                    Correct quantity
                                  </button>
                                </>
                              )}

                              <button
                                type="button"
                                onClick={() =>
                                  openEditProduct(product)
                                }
                                className={`border border-gray-300 bg-white px-3 py-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50 ${
                                  product.is_service
                                    ? 'col-span-2'
                                    : ''
                                }`}
                              >
                                Edit product
                              </button>
                            </div>
                          </div>
                        );
                      }
                    )}
                  </div>
                )}
              </div>
            </section>

            <div className="mt-4 border border-gray-200 bg-white px-5 py-4">
              <p className="text-sm font-medium text-gray-900">A simple way to stay organised</p>
              <p className="mt-1 text-xs leading-5 text-gray-500">
                Add each product once, record stock when new items arrive, and correct the quantity whenever you do a stock count. Low-stock labels are based on the warning level you set.
              </p>
            </div>
          </div>

          {/* Right Column */}
          <div className="space-y-6 xl:self-start">
            {/* Needs Attention */}
            <section className="border border-gray-200 bg-white">
              <div className="border-b border-gray-200 p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-gray-950">
                      Needs attention
                    </h2>

                    <p className="mt-1 text-xs text-gray-500">
                      Products that may need restocking
                    </p>
                  </div>

                  <CircleAlert
                    size={17}
                    className="text-amber-600"
                  />
                </div>
              </div>

              {attentionProducts.length ===
              0 ? (
                <div className="px-5 py-8 text-center">
                  <CheckCircle2
                    size={20}
                    className="mx-auto text-emerald-700"
                  />

                  <p className="mt-3 text-sm font-medium text-gray-900">
                    Nothing needs attention
                  </p>

                  <p className="mt-1 text-xs leading-5 text-gray-400">
                    Your recorded product levels do not currently show any low or out-of-stock products.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {attentionProducts.map(
                    (
                      product: Product
                    ) => {
                      const status =
                        getProductStatus(
                          product
                        );

                      return (
                        <div
                          key={
                            product.id
                          }
                          className="flex items-center gap-3 px-5 py-4"
                        >
                          <ProductImage
                            product={
                              product
                            }
                          />

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-gray-900">
                              {
                                product.name
                              }
                            </p>

                            <p className="mt-1 text-xs text-gray-400">
                              {formatNumber(
                                getAvailableStock(
                                  product
                                )
                              )}{' '}
                              available
                            </p>
                          </div>

                          <StatusBadge
                            status={
                              status
                            }
                          />
                        </div>
                      );
                    }
                  )}
                </div>
              )}

              <div className="border-t border-gray-200 bg-gray-50 px-5 py-3">
                <p className="text-[11px] leading-5 text-gray-500">
                  These labels update when you record or correct stock. Check this list when planning your next restock.
                </p>
              </div>
            </section>

      

            {/* Quick Actions */}
            <section className="border border-gray-200 bg-white">
              <div className="border-b border-gray-200 p-5">
                <h2 className="text-sm font-semibold text-gray-950">
                  Quick actions
                </h2>
              </div>

              <div className="divide-y divide-gray-100">
                <button
                  type="button"
                  onClick={
                    openAddProduct
                  }
                  className="flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-gray-50"
                >
                  <span className="flex items-center gap-3">
                    <Plus
                      size={16}
                      className="text-emerald-900"
                    />

                    <span className="text-sm text-gray-700">
                      Add product
                    </span>
                  </span>

                  <ArrowUp
                    size={15}
                    className="rotate-45 text-gray-400"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const hasPhysicalProduct =
                      products.some(
                        (
                          product: Product
                        ) =>
                          product.is_active &&
                          !product.is_service
                      );

                    if (
                      !hasPhysicalProduct
                    ) {
                      setError(
                        'Add a physical product before adding stock.'
                      );
                      return;
                    }

                    openStockModal(
                      null,
                      'add'
                    );
                  }}
                  className="flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-gray-50"
                >
                  <span className="flex items-center gap-3">
                    <Plus
                      size={16}
                      className="text-emerald-900"
                    />

                    <span className="text-sm text-gray-700">
                      Record stock received
                    </span>
                  </span>

                  <ArrowUp
                    size={15}
                    className="rotate-45 text-gray-400"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const hasPhysicalProduct =
                      products.some(
                        (
                          product: Product
                        ) =>
                          product.is_active &&
                          !product.is_service
                      );

                    if (
                      !hasPhysicalProduct
                    ) {
                      setError(
                        'Add a physical product before adjusting stock.'
                      );
                      return;
                    }

                    openStockModal(
                      null,
                      'adjust'
                    );
                  }}
                  className="flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-gray-50"
                >
                  <span className="flex items-center gap-3">
                    <Settings2
                      size={16}
                      className="text-emerald-900"
                    />

                    <span className="text-sm text-gray-700">
                      Correct stock quantity
                    </span>
                  </span>

                  <ArrowUp
                    size={15}
                    className="rotate-45 text-gray-400"
                  />
                </button>
              </div>
            </section>
          </div>
        </div>

        {/* Bottom Note */}
        <div className="mt-6 border-t border-gray-200 pt-5">
          <div className="flex flex-col gap-2 text-xs text-gray-500 sm:flex-row sm:items-center sm:justify-between">
            <p>
              Retail Starter includes your basic product catalogue, manual stock management and sales summaries.
            </p>

          </div>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      {showAddProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-5">
          <div className="flex max-h-[92vh] w-full max-w-xl flex-col border border-gray-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-gray-950">
                  {editingProduct ? 'Edit product' : 'Add a product'}
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  {editingProduct ? 'Update the details saved in your catalogue.' : 'Start with the details you use every day. You can add more later.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (savingProduct) return;
                  setShowAddProduct(false);
                  setEditingProduct(null);
                  resetProductForm();
                }}
                disabled={savingProduct}
                className="text-gray-400 hover:text-gray-700 disabled:opacity-50"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            {formError && (
              <div className="mx-5 mt-4 flex items-start gap-3 border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form id="inventory-product-form" onSubmit={handleCreateProduct} className="overflow-y-auto p-5">
              <div className="space-y-5">
                <section>
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500">1. Product details</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1.5 block text-xs font-medium text-gray-700">What is the product called? <span className="text-red-500">*</span></label>
                      <input
                        value={productForm.name}
                        onChange={(event) => updateProductForm('name', event.target.value)}
                        placeholder="e.g. Rice, bottled water, Ankara fabric"
                        className="h-11 w-full border border-gray-300 px-3 text-sm text-gray-900 outline-none focus:border-emerald-900"
                        autoFocus
                        required
                      />
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <label className="block text-xs font-medium text-gray-700">Category</label>
                        <button
                          type="button"
                          onClick={() => {
                            setShowNewCategory((value) => !value);
                            setNewCategoryName('');
                            setCategoryError(null);
                          }}
                          className="text-xs font-medium text-emerald-800 hover:text-emerald-950"
                        >
                          {showNewCategory ? 'Choose existing' : '+ Add your own'}
                        </button>
                      </div>
                      {!showNewCategory ? (
                        <select
                          value={productForm.category_id}
                          onChange={(event) => updateProductForm('category_id', event.target.value)}
                          className="h-11 w-full border border-gray-300 bg-white px-3 text-sm text-gray-700 outline-none focus:border-emerald-900"
                        >
                          <option value="">No category</option>
                          {categories.map((category) => (
                            <option key={category.id} value={category.id}>{category.name}</option>
                          ))}
                        </select>
                      ) : (
                        <div className="space-y-2">
                          <input
                            value={newCategoryName}
                            onChange={(event) => setNewCategoryName(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') {
                                event.preventDefault();
                                handleAddCategory();
                              }
                            }}
                            placeholder="e.g. Drinks, Groceries, Clothing"
                            className="h-11 w-full border border-gray-300 px-3 text-sm text-gray-900 outline-none focus:border-emerald-900"
                            maxLength={60}
                          />
                          <button
                            type="button"
                            onClick={handleAddCategory}
                            disabled={savingCategory || !newCategoryName.trim()}
                            className="h-9 border border-emerald-800 px-3 text-xs font-medium text-emerald-900 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {savingCategory ? 'Adding category…' : 'Save category'}
                          </button>
                          {categoryError && <p className="text-xs text-amber-700">{categoryError}</p>}
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-gray-700">What do you sell it by?</label>
                      <input
                        list="inventory-unit-suggestions"
                        value={productForm.unit}
                        onChange={(event) => updateProductForm('unit', event.target.value)}
                        placeholder="e.g. bag, bottle, kg"
                        className="h-11 w-full border border-gray-300 px-3 text-sm text-gray-900 outline-none focus:border-emerald-900"
                      />
                      <datalist id="inventory-unit-suggestions">
                        {['piece', 'bag', 'bottle', 'carton', 'pack', 'box', 'kg', 'gram', 'litre', 'metre', 'pair', 'dozen', 'sachet', 'crate', 'roll'].map((unit) => (
                          <option key={unit} value={unit} />
                        ))}
                      </datalist>
                      <p className="mt-1 text-xs text-gray-400">Choose a suggestion or type the word your customers understand, such as “basket” or “cup”.</p>
                    </div>
                  </div>
                  <label className="mt-4 flex cursor-pointer items-start gap-3 border border-gray-200 bg-gray-50 p-3">
                    <input
                      type="checkbox"
                      checked={productForm.is_service}
                      onChange={(event) => updateProductForm('is_service', event.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-emerald-900"
                    />
                    <span>
                      <span className="block text-sm font-medium text-gray-900">This is a service, not a physical product</span>
                      <span className="mt-1 block text-xs leading-5 text-gray-500">Use this for services that do not have stock quantities.</span>
                    </span>
                  </label>
                </section>

                <section className="border-t border-gray-100 pt-5">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500">2. Prices and stock</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-gray-700">Currency</label>
                      <select
                        value={productForm.currency}
                        onChange={(event) => updateProductForm('currency', event.target.value as Currency)}
                        className="h-11 w-full border border-gray-300 bg-white px-3 text-sm text-gray-700 outline-none focus:border-emerald-900"
                      >
                        <option value="NGN">NGN — Naira</option>
                        <option value="XOF">XOF — CFA Franc</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-gray-700">Selling price</label>
                      <input
                        type="number" min="0" step="0.01"
                        value={productForm.selling_price}
                        onChange={(event) => updateProductForm('selling_price', event.target.value)}
                        placeholder="What do you sell it for?"
                        className="h-11 w-full border border-gray-300 px-3 text-sm text-gray-900 outline-none focus:border-emerald-900"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-gray-700">Cost price <span className="font-normal text-gray-400">(optional)</span></label>
                      <input
                        type="number" min="0" step="0.01"
                        value={productForm.cost_price}
                        onChange={(event) => updateProductForm('cost_price', event.target.value)}
                        placeholder="What does it cost you?"
                        className="h-11 w-full border border-gray-300 px-3 text-sm text-gray-900 outline-none focus:border-emerald-900"
                      />
                    </div>
                    {!editingProduct && !productForm.is_service && (
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">How many do you have now?</label>
                        <input
                          type="number" min="0" step="1"
                          value={productForm.current_stock}
                          onChange={(event) => updateProductForm('current_stock', event.target.value)}
                          placeholder="e.g. 25"
                          className="h-11 w-full border border-gray-300 px-3 text-sm text-gray-900 outline-none focus:border-emerald-900"
                        />
                      </div>
                    )}
                    {!productForm.is_service && (
                      <div className="sm:col-span-2">
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">Show a low-stock warning when quantity reaches</label>
                        <input
                          type="number" min="0" step="1"
                          value={productForm.reorder_level || productForm.minimum_stock}
                          onChange={(event) => {
                            updateProductForm('reorder_level', event.target.value);
                            updateProductForm('minimum_stock', event.target.value);
                          }}
                          placeholder="e.g. 5"
                          className="h-11 w-full border border-gray-300 px-3 text-sm text-gray-900 outline-none focus:border-emerald-900"
                        />
                        <p className="mt-1 text-xs text-gray-400">Leave blank if you do not need a warning level.</p>
                      </div>
                    )}
                  </div>
                </section>

                <section className="border-t border-gray-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowOptionalDetails((value) => !value)}
                    className="flex w-full items-center justify-between gap-3 text-left text-sm font-medium text-gray-700 hover:text-gray-950"
                    aria-expanded={showOptionalDetails}
                  >
                    <span>
                      <span className="block">Extra product information <span className="font-normal text-gray-400">(optional)</span></span>
                      <span className="mt-1 block text-xs font-normal leading-5 text-gray-500">Add a product code, barcode, or a short description to help you identify this item. You can skip this if you do not need them.</span>
                    </span>
                    <span className="shrink-0 text-xs font-medium text-emerald-900">{showOptionalDetails ? 'Hide details' : 'Show details'}</span>
                  </button>
                  {showOptionalDetails && (
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">SKU / product code</label>
                        <input value={productForm.sku} onChange={(event) => updateProductForm('sku', event.target.value)} placeholder="e.g. RICE-001" className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900" />
                        <p className="mt-1 text-xs text-gray-400">A short code you create to find this product quickly.</p>
                      </div>
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">Barcode</label>
                        <input value={productForm.barcode} onChange={(event) => updateProductForm('barcode', event.target.value)} placeholder="Scan or enter the barcode" className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900" />
                        <p className="mt-1 text-xs text-gray-400">Use the number printed under the product barcode, if it has one.</p>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">Description</label>
                        <textarea value={productForm.description} onChange={(event) => updateProductForm('description', event.target.value)} placeholder="e.g. 5kg bag of locally sourced rice" rows={3} className="w-full resize-none border border-gray-300 px-3 py-3 text-sm outline-none focus:border-emerald-900" />
                        <p className="mt-1 text-xs text-gray-400">Add details that help you or your staff recognise the product.</p>
                      </div>
                    </div>
                  )}
                </section>
              </div>
            </form>

            <div className="flex justify-end gap-3 border-t border-gray-200 px-5 py-4">
              <button
                type="button"
                onClick={() => {
                  if (savingProduct) return;
                  setShowAddProduct(false);
                  setEditingProduct(null);
                  resetProductForm();
                }}
                disabled={savingProduct}
                className="h-10 border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >Cancel</button>
              <button
                type="submit"
                form="inventory-product-form"
                disabled={savingProduct}
                className="flex h-10 items-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {savingProduct && <Loader2 size={15} className="animate-spin" />}
                {editingProduct ? 'Save changes' : 'Add product'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stock Modal */}
      {stockAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-5 py-6">
          <div className="w-full max-w-md border border-gray-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-gray-950">
                  {stockAction ===
                  'add'
                    ? 'Record stock received'
                    : 'Correct stock quantity'}
                </h2>

                <p className="mt-1 text-xs text-gray-500">
                  {selectedStockProduct
                    ? selectedStockProduct.name
                    : 'Select a product to continue'}
                </p>
              </div>

              <button
                type="button"
                onClick={
                  closeStockModal
                }
                disabled={
                  savingStock
                }
                className="text-gray-400 hover:text-gray-700 disabled:opacity-50"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            {stockFormError && (
              <div className="mx-5 mt-5 flex items-start gap-3 border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                <AlertCircle
                  size={15}
                  className="mt-0.5 shrink-0"
                />

                <span>
                  {
                    stockFormError
                  }
                </span>
              </div>
            )}

            <form
              onSubmit={
                handleStockUpdate
              }
              className="p-5"
            >
              {!selectedStockProduct && (
                <div className="mb-5">
                  <label className="mb-1.5 block text-xs font-medium text-gray-600">
                    Select product
                  </label>

                  <select
                    value=""
                    onChange={(
                      event
                    ) =>
                      handleStockProductChange(
                        event.target
                          .value
                      )
                    }
                    className="h-11 w-full border border-gray-300 bg-white px-3 text-sm text-gray-700 outline-none focus:border-emerald-900"
                    autoFocus
                  >
                    <option value="">
                      Select a product
                    </option>

                    {products
                      .filter(
                        (
                          product: Product
                        ) =>
                          product.is_active &&
                          !product.is_service
                      )
                      .map(
                        (
                          product: Product
                        ) => (
                          <option
                            key={
                              product.id
                            }
                            value={
                              product.id
                            }
                          >
                            {product.name} —{' '}
                            {formatNumber(
                              getAvailableStock(
                                product
                              )
                            )}{' '}
                            {product.unit ||
                              'pieces'}{' '}
                            in stock
                          </option>
                        )
                      )}
                  </select>
                </div>
              )}

              {selectedStockProduct && (
                <>
                  <div className="mb-5">
                    <label className="mb-1.5 block text-xs font-medium text-gray-600">
                      Product
                    </label>

                    <select
                      value={
                        selectedStockProduct.id
                      }
                      onChange={(
                        event
                      ) =>
                        handleStockProductChange(
                          event.target
                            .value
                        )
                      }
                      className="h-11 w-full border border-gray-300 bg-white px-3 text-sm text-gray-700 outline-none focus:border-emerald-900"
                    >
                      <option value="">
                        Select a product
                      </option>

                      {products
                        .filter(
                          (
                            product: Product
                          ) =>
                            product.is_active &&
                            !product.is_service
                        )
                        .map(
                          (
                            product: Product
                          ) => (
                            <option
                              key={
                                product.id
                              }
                              value={
                                product.id
                              }
                            >
                              {product.name} —{' '}
                              {formatNumber(
                                getAvailableStock(
                                  product
                                )
                              )}{' '}
                              {product.unit ||
                                'pieces'}{' '}
                              in stock
                            </option>
                          )
                        )}
                    </select>
                  </div>

                  <div className="mb-5 border border-gray-200 bg-gray-50 p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-gray-500">
                        Current stock
                      </span>

                      <span className="text-sm font-semibold text-gray-900">
                        {formatNumber(
                          getAvailableStock(
                            selectedStockProduct
                          )
                        )}{' '}
                        {selectedStockProduct.unit ||
                          'pieces'}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-xs text-gray-500">
                        Status
                      </span>

                      <StatusBadge
                        status={getProductStatus(
                          selectedStockProduct
                        )}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-gray-600">
                      {stockAction ===
                      'add'
                        ? 'How many items did you receive?'
                        : 'What is the correct total quantity?'}
                    </label>

                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={
                        stockForm.quantity
                      }
                      onChange={(
                        event
                      ) =>
                        setStockForm(
                          (
                            current: StockForm
                          ) => ({
                            ...current,
                            quantity:
                              event
                                .target
                                .value,
                          })
                        )
                      }
                      placeholder={
                        stockAction ===
                        'add'
                          ? 'e.g. 10'
                          : 'e.g. 25'
                      }
                      className="h-11 w-full border border-gray-300 px-3 text-sm text-gray-900 outline-none focus:border-emerald-900"
                    />
                  </div>

                  <div className="mt-4 border border-gray-200 bg-gray-50 p-3">
                    <p className="text-xs leading-5 text-gray-500">
                      Your available quantity will update after you save. Use this when new items arrive or when you correct a stock count.
                    </p>
                  </div>
                </>
              )}

              <div className="mt-5 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={
                    closeStockModal
                  }
                  disabled={
                    savingStock
                  }
                  className="h-10 border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={
                    savingStock ||
                    !selectedStockProduct
                  }
                  className="flex h-10 items-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {savingStock && (
                    <Loader2
                      size={15}
                      className="animate-spin"
                    />
                  )}

                  {stockAction ===
                  'add'
                    ? 'Save received stock'
                    : 'Save correction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}