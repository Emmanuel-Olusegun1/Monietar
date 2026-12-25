
'use client';

import {
  AlertCircle,
  ArrowUp,
  Boxes,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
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
  useState,
  type FormEvent,
} from 'react';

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

interface InventoryPermissions {
  can_view: boolean;
  can_create: boolean;
  can_update: boolean;
  can_delete: boolean;
}

interface InventoryResponse {
  success: boolean;
  message?: string;
  data?: {
    products?: Product[];
    categories?: ProductCategory[];
    business?: {
      id: string;
      name: string;
      currency?: string;
    };
    permissions?: unknown;
  };
}

const DEFAULT_PERMISSIONS: InventoryPermissions = {
  can_view: false,
  can_create: false,
  can_update: false,
  can_delete: false,
};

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

function toNumber(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatMoney(amount: number, currency: Currency = 'NGN') {
  if (currency === 'XOF') {
    return `CFA ${Math.round(amount).toLocaleString('en-US')}`;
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

function getAvailableStock(product: Product) {
  return Math.max(
    toNumber(
      product.available_stock ??
        product.current_stock - product.reserved_stock,
    ),
    0,
  );
}

function getProductStatus(product: Product): ProductStatus {
  if (product.is_service) return 'Service';

  const stock = getAvailableStock(product);

  if (stock <= 0) return 'Out of stock';

  const threshold = Math.max(
    toNumber(product.reorder_level),
    toNumber(product.minimum_stock),
  );

  if (threshold > 0 && stock <= threshold) return 'Low stock';

  return 'Healthy';
}

function getStockValue(product: Product) {
  if (product.is_service) return 0;

  return getAvailableStock(product) * toNumber(product.cost_price);
}

function getStatusClasses(status: ProductStatus) {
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

function normalizePermissions(value: unknown): InventoryPermissions {
  if (!value || typeof value !== 'object') {
    return { ...DEFAULT_PERMISSIONS };
  }

  if (Array.isArray(value)) {
    const inventoryPermission = value.find(
      (permission) =>
        permission &&
        typeof permission === 'object' &&
        permission.module === 'inventory',
    );

    if (!inventoryPermission) {
      return { ...DEFAULT_PERMISSIONS };
    }

    return {
      can_view: inventoryPermission.can_view === true,
      can_create: inventoryPermission.can_create === true,
      can_update: inventoryPermission.can_update === true,
      can_delete: inventoryPermission.can_delete === true,
    };
  }

  const permissions = value as Record<string, unknown>;

  const inventoryPermission =
    permissions.inventory &&
    typeof permissions.inventory === 'object'
      ? (permissions.inventory as Record<string, unknown>)
      : permissions;

  return {
    can_view: inventoryPermission.can_view === true,
    can_create: inventoryPermission.can_create === true,
    can_update: inventoryPermission.can_update === true,
    can_delete: inventoryPermission.can_delete === true,
  };
}

function normalizeProduct(product: Partial<Product>): Product {
  const currentStock = toNumber(product.current_stock);
  const reservedStock = toNumber(product.reserved_stock);

  const availableStock =
    product.available_stock === undefined ||
    product.available_stock === null
      ? Math.max(currentStock - reservedStock, 0)
      : toNumber(product.available_stock);

  return {
    id: product.id ?? '',
    user_id: product.user_id ?? '',
    category_id: product.category_id ?? null,
    category_name: product.category_name ?? 'Uncategorised',
    sku: product.sku ?? null,
    barcode: product.barcode ?? null,
    name: product.name ?? '',
    description: product.description ?? null,
    image_url: product.image_url ?? null,
    unit: product.unit ?? 'piece',
    cost_price: toNumber(product.cost_price),
    selling_price: toNumber(product.selling_price),
    currency:
      String(product.currency).toUpperCase() === 'XOF'
        ? 'XOF'
        : 'NGN',
    minimum_stock: toNumber(product.minimum_stock),
    reorder_level: toNumber(product.reorder_level),
    current_stock: currentStock,
    reserved_stock: reservedStock,
    available_stock: availableStock,
    is_service: product.is_service === true,
    is_active: product.is_active !== false,
    created_at: product.created_at ?? new Date().toISOString(),
    updated_at: product.updated_at ?? new Date().toISOString(),
  };
}

function StatusBadge({ status }: { status: ProductStatus }) {
  return (
    <span
      className={`inline-flex items-center border px-2.5 py-1 text-[11px] font-medium ${getStatusClasses(status)}`}
    >
      {status}
    </span>
  );
}

function ProductImage({
  product,
  large = false,
}: {
  product: Product;
  large?: boolean;
}) {
  const size = large ? 'h-12 w-12' : 'h-10 w-10';

  return (
    <div
      className={`${size} flex shrink-0 items-center justify-center overflow-hidden border border-gray-100 bg-gray-50`}
    >
      {product.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={product.image_url}
          alt={product.name}
          className="h-full w-full object-cover"
        />
      ) : (
        <Package size={large ? 20 : 17} className="text-gray-400" />
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  description,
  icon,
}: {
  label: string;
  value: string;
  description: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="border border-gray-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-gray-500">{label}</p>
          <p className="mt-3 text-2xl font-semibold tracking-tight text-gray-950">
            {value}
          </p>
          <p className="mt-1 text-xs text-gray-400">{description}</p>
        </div>

        <div className="flex h-9 w-9 items-center justify-center bg-gray-50 text-emerald-900">
          {icon}
        </div>
      </div>
    </div>
  );
}

export default function AssistantInventoryPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<ProductCategory[]>([]);

  const [permissions, setPermissions] =
    useState<InventoryPermissions>(DEFAULT_PERMISSIONS);

  const [businessName, setBusinessName] = useState('Your business');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const [inventoryFilter, setInventoryFilter] =
    useState<InventoryFilter>('all');

  const [showFilters, setShowFilters] = useState(false);
  const [openProductMenu, setOpenProductMenu] =
    useState<string | null>(null);

  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] =
    useState<Product | null>(null);

  const [productForm, setProductForm] =
    useState<ProductForm>(EMPTY_FORM);

  const [savingProduct, setSavingProduct] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);

  const [showNewCategory, setShowNewCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  const [stockAction, setStockAction] = useState<StockAction | null>(null);

  const [selectedStockProduct, setSelectedStockProduct] =
    useState<Product | null>(null);

  const [stockQuantity, setStockQuantity] = useState('');
  const [savingStock, setSavingStock] = useState(false);

  const [stockFormError, setStockFormError] = useState<string | null>(null);

  const canCreate = permissions.can_create === true;
  const canUpdate = permissions.can_update === true;

  const loadData = useCallback(async (showLoader = true) => {
    if (showLoader) setLoading(true);

    setError(null);

    try {
      const response = await fetch('/api/assistant/inventory', {
        method: 'GET',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
        },
      });

      let result: InventoryResponse;

      try {
        result = (await response.json()) as InventoryResponse;
      } catch {
        throw new Error(
          'The inventory API returned an invalid response. Please check the server route.',
        );
      }

      if (!response.ok || !result.success || !result.data) {
        throw new Error(
          result.message || 'Unable to load inventory.',
        );
      }

      setProducts(
        (result.data.products ?? []).map(normalizeProduct),
      );

      setCategories(result.data.categories ?? []);

      setPermissions(
        normalizePermissions(result.data.permissions),
      );

      setBusinessName(
        result.data.business?.name || 'Your business',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'We could not load your inventory. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void loadData(false);
      }
    };

    document.addEventListener(
      'visibilitychange',
      handleVisibilityChange,
    );

    return () => {
      document.removeEventListener(
        'visibilitychange',
        handleVisibilityChange,
      );
    };
  }, [loadData]);

  const totalProducts = useMemo(
    () => products.filter((product) => product.is_active).length,
    [products],
  );

  const physicalProducts = useMemo(
    () =>
      products.filter(
        (product) => product.is_active && !product.is_service,
      ),
    [products],
  );

  const totalUnits = useMemo(
    () =>
      physicalProducts.reduce(
        (total, product) =>
          total + getAvailableStock(product),
        0,
      ),
    [physicalProducts],
  );

  const lowStockProducts = useMemo(
    () =>
      physicalProducts.filter(
        (product) => getProductStatus(product) === 'Low stock',
      ),
    [physicalProducts],
  );

  const outOfStockProducts = useMemo(
    () =>
      physicalProducts.filter(
        (product) => getProductStatus(product) === 'Out of stock',
      ),
    [physicalProducts],
  );

  const stockValueByCurrency = useMemo(() => {
    return physicalProducts.reduce(
      (totals, product) => {
        totals[product.currency] += getStockValue(product);
        return totals;
      },
      { NGN: 0, XOF: 0 },
    );
  }, [physicalProducts]);

  const stockValueDisplay = useMemo(() => {
    const parts: string[] = [];

    if (
      stockValueByCurrency.NGN > 0 ||
      stockValueByCurrency.XOF === 0
    ) {
      parts.push(
        formatMoney(stockValueByCurrency.NGN, 'NGN'),
      );
    }

    if (stockValueByCurrency.XOF > 0) {
      parts.push(
        formatMoney(stockValueByCurrency.XOF, 'XOF'),
      );
    }

    return parts.join(' · ');
  }, [stockValueByCurrency]);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();

    return products.filter((product) => {
      if (!product.is_active) return false;

      const matchesSearch =
        !query ||
        product.name.toLowerCase().includes(query) ||
        (product.sku ?? '').toLowerCase().includes(query) ||
        (product.barcode ?? '').toLowerCase().includes(query) ||
        product.category_name.toLowerCase().includes(query);

      const matchesCategory =
        categoryFilter === 'all' ||
        product.category_id === categoryFilter;

      const status = getProductStatus(product);

      const matchesStatus =
        inventoryFilter === 'all' ||
        (inventoryFilter === 'healthy' && status === 'Healthy') ||
        (inventoryFilter === 'low' && status === 'Low stock') ||
        (inventoryFilter === 'out' && status === 'Out of stock') ||
        (inventoryFilter === 'services' && status === 'Service');

      return (
        matchesSearch &&
        matchesCategory &&
        matchesStatus
      );
    });
  }, [
    products,
    search,
    categoryFilter,
    inventoryFilter,
  ]);

  const attentionProducts = useMemo(
    () =>
      [...lowStockProducts, ...outOfStockProducts].sort(
        (a, b) =>
          getAvailableStock(a) - getAvailableStock(b),
      ),
    [lowStockProducts, outOfStockProducts],
  );

  function updateProductForm(
    field: keyof ProductForm,
    value: string | boolean,
  ) {
    setProductForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function showSuccess(message: string) {
    setSuccess(message);
    window.setTimeout(() => setSuccess(null), 3500);
  }

  function openAddProduct() {
    if (!canCreate) return;

    setEditingProduct(null);
    setProductForm(EMPTY_FORM);
    setFormError(null);
    setShowOptionalDetails(false);
    setShowNewCategory(false);
    setCategoryError(null);
    setShowProductModal(true);
  }

  function openEditProduct(product: Product) {
    if (!canUpdate) return;

    setOpenProductMenu(null);
    setEditingProduct(product);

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
      minimum_stock: String(
        Math.max(
          product.minimum_stock,
          product.reorder_level,
        ),
      ),
      reorder_level: String(
        Math.max(
          product.minimum_stock,
          product.reorder_level,
        ),
      ),
      current_stock: String(product.current_stock),
      is_service: product.is_service,
    });

    setFormError(null);

    setShowOptionalDetails(
      Boolean(
        product.sku ||
          product.barcode ||
          product.description,
      ),
    );

    setShowProductModal(true);
  }

  async function handleAddCategory() {
    if (!canCreate) return;

    const name = newCategoryName.trim();

    if (!name) {
      setCategoryError('Enter a category name.');
      return;
    }

    const existing = categories.find(
      (category) =>
        category.name.toLowerCase() === name.toLowerCase(),
    );

    if (existing) {
      setProductForm((current) => ({
        ...current,
        category_id: existing.id,
      }));

      setShowNewCategory(false);
      setNewCategoryName('');
      setCategoryError(null);
      return;
    }

    setSavingCategory(true);
    setCategoryError(null);

    try {
      const response = await fetch(
        '/api/assistant/inventory',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            action: 'create_category',
            name,
          }),
        },
      );

      const result = await response.json();

      if (
        !response.ok ||
        !result.success ||
        !result.data?.category
      ) {
        throw new Error(
          result.message || 'Unable to create category.',
        );
      }

      const created =
        result.data.category as ProductCategory;

      setCategories((current) =>
        [...current, created].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      );

      setProductForm((current) => ({
        ...current,
        category_id: created.id,
      }));

      setNewCategoryName('');
      setShowNewCategory(false);
    } catch (err) {
      setCategoryError(
        err instanceof Error
          ? err.message
          : 'Unable to create category.',
      );
    } finally {
      setSavingCategory(false);
    }
  }

  async function handleSaveProduct(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (editingProduct ? !canUpdate : !canCreate) return;

    const name = productForm.name.trim();

    const costPrice = Number(
      productForm.cost_price || 0,
    );

    const sellingPrice = Number(
      productForm.selling_price || 0,
    );

    const currentStock = Number(
      productForm.current_stock || 0,
    );

    const reorderLevel = Number(
      productForm.reorder_level ||
        productForm.minimum_stock ||
        0,
    );

    if (!name) {
      setFormError('Enter a product name.');
      return;
    }

    if (
      !Number.isFinite(costPrice) ||
      costPrice < 0 ||
      !Number.isFinite(sellingPrice) ||
      sellingPrice < 0
    ) {
      setFormError('Enter valid product prices.');
      return;
    }

    if (
      !Number.isFinite(currentStock) ||
      currentStock < 0 ||
      !Number.isFinite(reorderLevel) ||
      reorderLevel < 0
    ) {
      setFormError('Enter valid stock values.');
      return;
    }

    if (
      !productForm.is_service &&
      !editingProduct &&
      !Number.isInteger(currentStock)
    ) {
      setFormError('Stock quantity must be a whole number.');
      return;
    }

    setSavingProduct(true);
    setFormError(null);

    const payload = {
      action: editingProduct
        ? 'update_product'
        : 'create_product',

      product_id: editingProduct?.id,

      product: {
        category_id: productForm.category_id || null,
        sku: productForm.sku.trim() || null,
        barcode: productForm.barcode.trim() || null,
        name,
        description:
          productForm.description.trim() || null,
        unit: productForm.unit.trim() || 'piece',
        cost_price: costPrice,
        selling_price: sellingPrice,
        currency: productForm.currency,
        minimum_stock: Math.round(reorderLevel),
        reorder_level: Math.round(reorderLevel),
        is_service: productForm.is_service,

        ...(productForm.is_service
          ? { current_stock: 0 }
          : !editingProduct
            ? {
                current_stock: Math.round(currentStock),
              }
            : {}),
      },
    };

    try {
      const response = await fetch(
        '/api/assistant/inventory',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(payload),
        },
      );

      const result = await response.json();

      if (
        !response.ok ||
        !result.success ||
        !result.data?.product
      ) {
        throw new Error(
          result.message || 'Unable to save product.',
        );
      }

      const savedProduct = normalizeProduct(
        result.data.product,
      );

      setProducts((current) =>
        editingProduct
          ? current.map((item) =>
              item.id === savedProduct.id
                ? savedProduct
                : item,
            )
          : [savedProduct, ...current],
      );

      setShowProductModal(false);
      setEditingProduct(null);
      setProductForm(EMPTY_FORM);

      showSuccess(
        editingProduct
          ? 'Product updated.'
          : 'Product added.',
      );
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Unable to save this product.',
      );
    } finally {
      setSavingProduct(false);
    }
  }

  function openStockModal(
    product: Product,
    action: StockAction,
  ) {
    if (!canUpdate || product.is_service) return;

    setOpenProductMenu(null);
    setSelectedStockProduct(product);
    setStockAction(action);
    setStockQuantity('');
    setStockFormError(null);
  }

  function closeStockModal() {
    if (savingStock) return;

    setStockAction(null);
    setSelectedStockProduct(null);
    setStockQuantity('');
    setStockFormError(null);
  }

  async function handleStockUpdate(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (
      !canUpdate ||
      !stockAction ||
      !selectedStockProduct
    ) {
      return;
    }

    const quantity = Number(stockQuantity);

    if (!Number.isInteger(quantity) || quantity <= 0) {
      setStockFormError(
        'Enter a whole number greater than zero.',
      );
      return;
    }

    if (
      stockAction === 'adjust' &&
      quantity < selectedStockProduct.reserved_stock
    ) {
      setStockFormError(
        `Stock cannot be set below the ${formatNumber(
          selectedStockProduct.reserved_stock,
        )} items currently reserved.`,
      );
      return;
    }

    setSavingStock(true);
    setStockFormError(null);

    try {
      const response = await fetch(
        '/api/assistant/inventory',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            action:
              stockAction === 'add'
                ? 'receive_stock'
                : 'adjust_stock',
            product_id: selectedStockProduct.id,
            quantity,
          }),
        },
      );

      const result = await response.json();

      if (
        !response.ok ||
        !result.success ||
        !result.data?.product
      ) {
        throw new Error(
          result.message || 'Unable to update stock.',
        );
      }

      const updatedProduct = normalizeProduct(
        result.data.product,
      );

      setProducts((current) =>
        current.map((item) =>
          item.id === updatedProduct.id
            ? updatedProduct
            : item,
        ),
      );

      showSuccess(
        stockAction === 'add'
          ? 'Received stock recorded.'
          : 'Stock quantity corrected.',
      );

      closeStockModal();
    } catch (err) {
      setStockFormError(
        err instanceof Error
          ? err.message
          : 'Unable to update stock.',
      );
    } finally {
      setSavingStock(false);
    }
  }

  async function refreshInventory() {
    setRefreshing(true);
    setOpenProductMenu(null);

    try {
      await loadData(false);
    } finally {
      setRefreshing(false);
    }
  }

  if (!loading && !permissions.can_view && !error) {
    return (
      <div className="min-h-[70vh] bg-[#f7f7f5] px-5 py-12">
        <div className="mx-auto max-w-lg border border-gray-200 bg-white p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center bg-amber-50 text-amber-700">
            <CircleAlert size={22} />
          </div>

          <h1 className="mt-4 text-lg font-semibold text-gray-950">
            Inventory access unavailable
          </h1>

          <p className="mt-2 text-sm leading-6 text-gray-500">
            Your business owner has not granted you permission
            to view inventory. Contact them if you need access.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f7f7f5] text-gray-900">
      <div className="mx-auto max-w-[1600px] px-5 py-6 sm:px-8 lg:px-10 lg:py-8">
        <div className="mb-8 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div>
            <div className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-emerald-900">
              <Boxes size={14} />
              {businessName}
            </div>

            <h1 className="text-3xl font-semibold tracking-tight text-gray-950 sm:text-4xl">
              Inventory
            </h1>

            <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-500">
              View products, monitor stock levels and keep the
              catalogue up to date.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={refreshInventory}
              disabled={refreshing}
              className="flex h-11 items-center justify-center gap-2 border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
            >
              <RefreshCw
                size={15}
                className={refreshing ? 'animate-spin' : ''}
              />
              Refresh
            </button>

            {canCreate && (
              <button
                type="button"
                onClick={openAddProduct}
                className="flex h-11 items-center justify-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white hover:bg-emerald-800"
              >
                <Plus size={16} />
                Add product
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="mb-6 flex items-start gap-3 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle size={17} className="mt-0.5 shrink-0" />

            <div className="flex-1">{error}</div>

            <button
              type="button"
              onClick={() => void loadData()}
              className="text-xs font-semibold underline"
            >
              Try again
            </button>
          </div>
        )}

        {success && (
          <div className="mb-6 flex items-center gap-2 border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <CheckCircle2 size={16} />
            {success}
          </div>
        )}

        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Active products"
            value={formatNumber(totalProducts)}
            description="Products and services in your catalogue"
            icon={<Package size={18} />}
          />

          <MetricCard
            label="Available units"
            value={formatNumber(totalUnits)}
            description="Physical stock available for sale"
            icon={<Boxes size={18} />}
          />

          <MetricCard
            label="Needs attention"
            value={formatNumber(
              lowStockProducts.length +
                outOfStockProducts.length,
            )}
            description={`${lowStockProducts.length} low stock · ${outOfStockProducts.length} out of stock`}
            icon={<CircleAlert size={18} />}
          />

          <MetricCard
            label="Estimated stock value"
            value={stockValueDisplay}
            description="Based on available stock and cost price"
            icon={<ArrowUp size={18} />}
          />
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_330px]">
          <div className="min-w-0">
            <section className="border border-gray-200 bg-white">
              <div className="border-b border-gray-200 p-5">
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                  <div>
                    <h2 className="text-base font-semibold text-gray-950">
                      Product catalogue
                    </h2>

                    <p className="mt-1 text-xs text-gray-500">
                      {formatNumber(filteredProducts.length)} products shown
                    </p>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <div className="relative min-w-0 sm:w-64">
                      <Search
                        size={16}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                      />

                      <input
                        value={search}
                        onChange={(event) =>
                          setSearch(event.target.value)
                        }
                        placeholder="Search products, SKU..."
                        className="h-10 w-full border border-gray-300 bg-white pl-9 pr-3 text-sm outline-none focus:border-emerald-900"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setShowFilters((value) => !value)
                      }
                      className={`flex h-10 items-center justify-center gap-2 border px-3 text-sm ${
                        showFilters
                          ? 'border-emerald-900 bg-emerald-50 text-emerald-900'
                          : 'border-gray-300 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      <SlidersHorizontal size={15} />
                      Filters

                      <ChevronDown
                        size={14}
                        className={
                          showFilters ? 'rotate-180' : ''
                        }
                      />
                    </button>
                  </div>
                </div>

                {showFilters && (
                  <div className="mt-4 grid gap-3 border-t border-gray-100 pt-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-gray-600">
                        Category
                      </label>

                      <select
                        value={categoryFilter}
                        onChange={(event) =>
                          setCategoryFilter(event.target.value)
                        }
                        className="h-10 w-full border border-gray-300 bg-white px-3 text-sm outline-none focus:border-emerald-900"
                      >
                        <option value="all">
                          All categories
                        </option>

                        {categories.map((category) => (
                          <option
                            key={category.id}
                            value={category.id}
                          >
                            {category.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-gray-600">
                        Stock status
                      </label>

                      <select
                        value={inventoryFilter}
                        onChange={(event) =>
                          setInventoryFilter(
                            event.target.value as InventoryFilter,
                          )
                        }
                        className="h-10 w-full border border-gray-300 bg-white px-3 text-sm outline-none focus:border-emerald-900"
                      >
                        <option value="all">All statuses</option>
                        <option value="healthy">Healthy</option>
                        <option value="low">Low stock</option>
                        <option value="out">Out of stock</option>
                        <option value="services">Services</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[900px]">
                  <thead className="bg-gray-50">
                    <tr className="border-b border-gray-200 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                      <th className="px-5 py-3">Product</th>
                      <th className="px-5 py-3">Selling price</th>
                      <th className="px-5 py-3">Available stock</th>
                      <th className="px-5 py-3">Warning level</th>
                      <th className="px-5 py-3">Stock value</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-3 py-3" />
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-gray-100">
                    {loading ? (
                      <tr>
                        <td colSpan={7} className="py-20 text-center">
                          <div className="flex items-center justify-center gap-2 text-sm text-gray-500">
                            <Loader2
                              size={17}
                              className="animate-spin"
                            />
                            Loading inventory...
                          </div>
                        </td>
                      </tr>
                    ) : filteredProducts.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-20 text-center">
                          <Package
                            size={25}
                            className="mx-auto text-gray-300"
                          />

                          <p className="mt-3 text-sm font-medium text-gray-900">
                            {products.length === 0
                              ? 'No products yet'
                              : 'No products found'}
                          </p>

                          <p className="mt-1 text-xs text-gray-400">
                            {products.length === 0
                              ? 'Products added to this business will appear here.'
                              : 'Try changing your search or filters.'}
                          </p>

                          {products.length === 0 && canCreate && (
                            <button
                              type="button"
                              onClick={openAddProduct}
                              className="mt-4 bg-emerald-900 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                            >
                              Add first product
                            </button>
                          )}
                        </td>
                      </tr>
                    ) : (
                      filteredProducts.map((product) => {
                        const status = getProductStatus(product);
                        const availableStock =
                          getAvailableStock(product);

                        return (
                          <tr
                            key={product.id}
                            className="hover:bg-gray-50/70"
                          >
                            <td className="px-5 py-4">
                              <div className="flex min-w-0 items-center gap-3">
                                <ProductImage product={product} />

                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-gray-900">
                                    {product.name}
                                  </p>

                                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-400">
                                    <span>
                                      {product.category_name}
                                    </span>

                                    {product.sku && (
                                      <>
                                        <span>·</span>
                                        <span>
                                          SKU {product.sku}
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
                                  product.currency,
                                )}
                              </p>

                              <p className="mt-1 text-xs text-gray-400">
                                per {product.unit || 'unit'}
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
                                    {formatNumber(availableStock)}
                                  </p>

                                  <p className="mt-1 text-xs text-gray-400">
                                    {product.unit || 'pieces'}
                                  </p>
                                </>
                              )}
                            </td>

                            <td className="px-5 py-4 text-sm text-gray-700">
                              {product.is_service
                                ? '—'
                                : Math.max(
                                    product.reorder_level,
                                    product.minimum_stock,
                                  ) > 0
                                  ? formatNumber(
                                      Math.max(
                                        product.reorder_level,
                                        product.minimum_stock,
                                      ),
                                    )
                                  : 'Not set'}
                            </td>

                            <td className="px-5 py-4 text-sm font-medium text-gray-900">
                              {product.is_service
                                ? '—'
                                : formatMoney(
                                    getStockValue(product),
                                    product.currency,
                                  )}
                            </td>

                            <td className="px-5 py-4">
                              <StatusBadge status={status} />
                            </td>

                            <td className="relative px-3 py-4">
                              {(canUpdate || canCreate) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpenProductMenu((current) =>
                                      current === product.id
                                        ? null
                                        : product.id,
                                    )
                                  }
                                  className="flex h-8 w-8 items-center justify-center text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                                  aria-label={`Actions for ${product.name}`}
                                >
                                  <MoreHorizontal size={17} />
                                </button>
                              )}

                              {openProductMenu === product.id && (
                                <div className="absolute right-3 top-12 z-20 w-52 border border-gray-200 bg-white py-1 shadow-lg">
                                  {canUpdate && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openEditProduct(product)
                                      }
                                      className="w-full px-4 py-2.5 text-left text-xs text-gray-700 hover:bg-gray-50"
                                    >
                                      Edit product
                                    </button>
                                  )}

                                  {!product.is_service && canUpdate && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openStockModal(product, 'add')
                                        }
                                        className="w-full px-4 py-2.5 text-left text-xs text-gray-700 hover:bg-gray-50"
                                      >
                                        Record stock received
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() =>
                                          openStockModal(product, 'adjust')
                                        }
                                        className="w-full px-4 py-2.5 text-left text-xs text-gray-700 hover:bg-gray-50"
                                      >
                                        Correct stock quantity
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden">
                {loading ? (
                  <div className="flex min-h-[280px] items-center justify-center gap-2 text-sm text-gray-500">
                    <Loader2
                      size={17}
                      className="animate-spin"
                    />
                    Loading inventory...
                  </div>
                ) : filteredProducts.length === 0 ? (
                  <div className="flex min-h-[280px] flex-col items-center justify-center px-6 text-center">
                    <Package size={25} className="text-gray-300" />

                    <p className="mt-3 text-sm font-medium text-gray-900">
                      {products.length === 0
                        ? 'No products yet'
                        : 'No products found'}
                    </p>

                    <p className="mt-1 text-xs text-gray-400">
                      {products.length === 0
                        ? 'Products added to this business will appear here.'
                        : 'Try changing your search or filters.'}
                    </p>

                    {products.length === 0 && canCreate && (
                      <button
                        type="button"
                        onClick={openAddProduct}
                        className="mt-4 bg-emerald-900 px-4 py-2 text-xs font-medium text-white"
                      >
                        Add first product
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-gray-100">
                    {filteredProducts.map((product) => (
                      <div key={product.id} className="p-5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <ProductImage
                              product={product}
                              large
                            />

                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-gray-900">
                                {product.name}
                              </p>

                              <p className="mt-1 truncate text-xs text-gray-400">
                                {product.category_name}
                              </p>
                            </div>
                          </div>

                          <StatusBadge
                            status={getProductStatus(product)}
                          />
                        </div>

                        <div className="mt-5 grid grid-cols-2 gap-4">
                          <div>
                            <p className="text-xs text-gray-400">
                              Selling price
                            </p>

                            <p className="mt-1 text-sm font-medium text-gray-900">
                              {formatMoney(
                                product.selling_price,
                                product.currency,
                              )}
                            </p>
                          </div>

                          <div>
                            <p className="text-xs text-gray-400">
                              Available stock
                            </p>

                            <p className="mt-1 text-sm font-medium text-gray-900">
                              {product.is_service
                                ? 'Service'
                                : `${formatNumber(
                                    getAvailableStock(product),
                                  )} ${product.unit || 'pieces'}`}
                            </p>
                          </div>
                        </div>

                        {!product.is_service && (
                          <>
                            <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-4">
                              <span className="text-xs text-gray-400">
                                Low-stock warning
                              </span>

                              <span className="text-xs font-medium text-gray-700">
                                {Math.max(
                                  product.reorder_level,
                                  product.minimum_stock,
                                ) > 0
                                  ? formatNumber(
                                      Math.max(
                                        product.reorder_level,
                                        product.minimum_stock,
                                      ),
                                    )
                                  : 'Not set'}
                              </span>
                            </div>

                            <div className="mt-3 flex items-center justify-between">
                              <span className="text-xs text-gray-400">
                                Stock value
                              </span>

                              <span className="text-xs font-medium text-gray-700">
                                {formatMoney(
                                  getStockValue(product),
                                  product.currency,
                                )}
                              </span>
                            </div>
                          </>
                        )}

                        {(canUpdate || canCreate) && (
                          <div className="mt-4 grid grid-cols-2 gap-2">
                            {!product.is_service && canUpdate && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openStockModal(product, 'add')
                                  }
                                  className="flex items-center justify-center gap-2 border border-gray-300 px-3 py-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                                >
                                  <Plus size={14} />
                                  Receive stock
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    openStockModal(product, 'adjust')
                                  }
                                  className="flex items-center justify-center gap-2 border border-gray-300 px-3 py-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                                >
                                  <Settings2 size={14} />
                                  Correct quantity
                                </button>
                              </>
                            )}

                            {canUpdate && (
                              <button
                                type="button"
                                onClick={() =>
                                  openEditProduct(product)
                                }
                                className="border border-gray-300 px-3 py-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                              >
                                Edit product
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <div className="mt-4 border border-gray-200 bg-white px-5 py-4">
              <p className="text-sm font-medium text-gray-900">
                Keep stock records accurate
              </p>

              <p className="mt-1 text-xs leading-5 text-gray-500">
                Record new stock when items arrive and correct
                quantities after a physical stock count. Available
                stock excludes reserved items.
              </p>
            </div>
          </div>

          <div className="space-y-6 xl:self-start">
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
                    size={18}
                    className="text-amber-600"
                  />
                </div>
              </div>

              <div className="divide-y divide-gray-100">
                {attentionProducts.length === 0 ? (
                  <div className="px-5 py-8 text-center">
                    <CheckCircle2
                      size={22}
                      className="mx-auto text-emerald-600"
                    />

                    <p className="mt-3 text-sm font-medium text-gray-900">
                      Everything looks good
                    </p>

                    <p className="mt-1 text-xs text-gray-400">
                      No low-stock or out-of-stock products.
                    </p>
                  </div>
                ) : (
                  attentionProducts.slice(0, 7).map((product) => (
                    <div
                      key={product.id}
                      className="flex items-center justify-between gap-3 px-5 py-4"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <ProductImage product={product} />

                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-gray-900">
                            {product.name}
                          </p>

                          <p className="mt-1 text-xs text-gray-400">
                            {formatNumber(
                              getAvailableStock(product),
                            )}{' '}
                            {product.unit || 'pieces'} available
                          </p>
                        </div>
                      </div>

                      <StatusBadge
                        status={getProductStatus(product)}
                      />
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="border border-gray-200 bg-white">
              <div className="border-b border-gray-200 p-5">
                <h2 className="text-sm font-semibold text-gray-950">
                  Inventory summary
                </h2>
              </div>

              <div className="space-y-4 p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-500">
                    Healthy products
                  </span>

                  <span className="text-sm font-semibold text-emerald-700">
                    {
                      physicalProducts.filter(
                        (product) =>
                          getProductStatus(product) === 'Healthy',
                      ).length
                    }
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-500">
                    Low stock
                  </span>

                  <span className="text-sm font-semibold text-amber-700">
                    {lowStockProducts.length}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-500">
                    Out of stock
                  </span>

                  <span className="text-sm font-semibold text-red-700">
                    {outOfStockProducts.length}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-500">
                    Services
                  </span>

                  <span className="text-sm font-semibold text-gray-900">
                    {
                      products.filter(
                        (product) => product.is_service,
                      ).length
                    }
                  </span>
                </div>

                <div className="border-t border-gray-100 pt-4">
                  <p className="text-xs leading-5 text-gray-400">
                    Stock value is estimated from available
                    quantities and recorded cost prices. Services
                    are excluded.
                  </p>
                </div>
              </div>
            </section>
          </div>
        </div>

        <div className="mt-6 border-t border-gray-200 pt-5">
          <p className="text-xs leading-5 text-gray-500">
            Inventory changes are recorded against the business
            catalogue. Your access to product and stock actions is
            controlled by the permissions granted by the business
            owner.
          </p>
        </div>
      </div>

      {showProductModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-5">
          <div className="flex max-h-[92vh] w-full max-w-xl flex-col border border-gray-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-gray-950">
                  {editingProduct
                    ? 'Edit product'
                    : 'Add a product'}
                </h2>

                <p className="mt-1 text-xs text-gray-500">
                  {editingProduct
                    ? 'Update the details saved in the business catalogue.'
                    : 'Add a product or service to the business catalogue.'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (savingProduct) return;

                  setShowProductModal(false);
                  setEditingProduct(null);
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
                <AlertCircle
                  size={15}
                  className="mt-0.5 shrink-0"
                />
                <span>{formError}</span>
              </div>
            )}

            <form
              id="assistant-inventory-product-form"
              onSubmit={handleSaveProduct}
              className="overflow-y-auto p-5"
            >
              <div className="space-y-5">
                <section>
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    1. Product details
                  </p>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1.5 block text-xs font-medium text-gray-700">
                        Product name{' '}
                        <span className="text-red-500">*</span>
                      </label>

                      <input
                        value={productForm.name}
                        onChange={(event) =>
                          updateProductForm(
                            'name',
                            event.target.value,
                          )
                        }
                        placeholder="e.g. Rice, bottled water, Ankara fabric"
                        className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                        required
                      />
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <label className="block text-xs font-medium text-gray-700">
                          Category
                        </label>

                        <button
                          type="button"
                          onClick={() => {
                            setShowNewCategory((value) => !value);
                            setNewCategoryName('');
                            setCategoryError(null);
                          }}
                          className="text-xs font-medium text-emerald-800 hover:text-emerald-950"
                        >
                          {showNewCategory
                            ? 'Choose existing'
                            : '+ Add your own'}
                        </button>
                      </div>

                      {!showNewCategory ? (
                        <select
                          value={productForm.category_id}
                          onChange={(event) =>
                            updateProductForm(
                              'category_id',
                              event.target.value,
                            )
                          }
                          className="h-11 w-full border border-gray-300 bg-white px-3 text-sm outline-none focus:border-emerald-900"
                        >
                          <option value="">No category</option>

                          {categories.map((category) => (
                            <option
                              key={category.id}
                              value={category.id}
                            >
                              {category.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="space-y-2">
                          <input
                            value={newCategoryName}
                            onChange={(event) =>
                              setNewCategoryName(
                                event.target.value,
                              )
                            }
                            placeholder="e.g. Drinks, Groceries, Clothing"
                            className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                            maxLength={60}
                          />

                          <button
                            type="button"
                            onClick={handleAddCategory}
                            disabled={
                              savingCategory ||
                              !newCategoryName.trim()
                            }
                            className="h-9 border border-emerald-800 px-3 text-xs font-medium text-emerald-900 hover:bg-emerald-50 disabled:opacity-50"
                          >
                            {savingCategory
                              ? 'Adding category...'
                              : 'Save category'}
                          </button>

                          {categoryError && (
                            <p className="text-xs text-amber-700">
                              {categoryError}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-gray-700">
                        Unit
                      </label>

                      <input
                        list="assistant-inventory-unit-suggestions"
                        value={productForm.unit}
                        onChange={(event) =>
                          updateProductForm(
                            'unit',
                            event.target.value,
                          )
                        }
                        placeholder="e.g. bag, bottle, kg"
                        className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                      />

                      <datalist id="assistant-inventory-unit-suggestions">
                        {[
                          'piece',
                          'bag',
                          'bottle',
                          'carton',
                          'pack',
                          'box',
                          'kg',
                          'gram',
                          'litre',
                          'metre',
                          'pair',
                          'dozen',
                          'sachet',
                          'crate',
                          'roll',
                        ].map((unit) => (
                          <option key={unit} value={unit} />
                        ))}
                      </datalist>
                    </div>
                  </div>

                  <label className="mt-4 flex cursor-pointer items-start gap-3 border border-gray-200 bg-gray-50 p-3">
                    <input
                      type="checkbox"
                      checked={productForm.is_service}
                      onChange={(event) =>
                        updateProductForm(
                          'is_service',
                          event.target.checked,
                        )
                      }
                      className="mt-0.5 h-4 w-4 accent-emerald-900"
                    />

                    <span>
                      <span className="block text-sm font-medium text-gray-900">
                        This is a service, not a physical product
                      </span>

                      <span className="mt-1 block text-xs leading-5 text-gray-500">
                        Use this for services that do not have stock quantities.
                      </span>
                    </span>
                  </label>
                </section>

                <section className="border-t border-gray-100 pt-5">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    2. Prices and stock
                  </p>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-gray-700">
                        Currency
                      </label>

                      <select
                        value={productForm.currency}
                        onChange={(event) =>
                          updateProductForm(
                            'currency',
                            event.target.value as Currency,
                          )
                        }
                        className="h-11 w-full border border-gray-300 bg-white px-3 text-sm outline-none focus:border-emerald-900"
                      >
                        <option value="NGN">NGN — Naira</option>
                        <option value="XOF">XOF — CFA Franc</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-gray-700">
                        Selling price
                      </label>

                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={productForm.selling_price}
                        onChange={(event) =>
                          updateProductForm(
                            'selling_price',
                            event.target.value,
                          )
                        }
                        placeholder="What do you sell it for?"
                        className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-gray-700">
                        Cost price{' '}
                        <span className="font-normal text-gray-400">
                          (optional)
                        </span>
                      </label>

                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={productForm.cost_price}
                        onChange={(event) =>
                          updateProductForm(
                            'cost_price',
                            event.target.value,
                          )
                        }
                        placeholder="What does it cost?"
                        className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                      />
                    </div>

                    {!editingProduct &&
                      !productForm.is_service && (
                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-gray-700">
                            Current quantity
                          </label>

                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={productForm.current_stock}
                            onChange={(event) =>
                              updateProductForm(
                                'current_stock',
                                event.target.value,
                              )
                            }
                            placeholder="e.g. 25"
                            className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                          />
                        </div>
                      )}

                    {!productForm.is_service && (
                      <div className="sm:col-span-2">
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">
                          Low-stock warning level
                        </label>

                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={
                            productForm.reorder_level ||
                            productForm.minimum_stock
                          }
                          onChange={(event) => {
                            const value = event.target.value;

                            setProductForm((current) => ({
                              ...current,
                              reorder_level: value,
                              minimum_stock: value,
                            }));
                          }}
                          placeholder="e.g. 5"
                          className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                        />

                        <p className="mt-1 text-xs text-gray-400">
                          Leave blank if you do not need a warning level.
                        </p>
                      </div>
                    )}
                  </div>
                </section>

                <section className="border-t border-gray-100 pt-4">
                  <button
                    type="button"
                    onClick={() =>
                      setShowOptionalDetails((value) => !value)
                    }
                    className="flex w-full items-center justify-between gap-3 text-left text-sm font-medium text-gray-700"
                    aria-expanded={showOptionalDetails}
                  >
                    <span>
                      <span className="block">
                        Extra product information{' '}
                        <span className="font-normal text-gray-400">
                          (optional)
                        </span>
                      </span>

                      <span className="mt-1 block text-xs font-normal text-gray-500">
                        Product code, barcode and description.
                      </span>
                    </span>

                    <span className="shrink-0 text-xs font-medium text-emerald-900">
                      {showOptionalDetails
                        ? 'Hide details'
                        : 'Show details'}
                    </span>
                  </button>

                  {showOptionalDetails && (
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">
                          SKU / product code
                        </label>

                        <input
                          value={productForm.sku}
                          onChange={(event) =>
                            updateProductForm(
                              'sku',
                              event.target.value,
                            )
                          }
                          placeholder="e.g. RICE-001"
                          className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">
                          Barcode
                        </label>

                        <input
                          value={productForm.barcode}
                          onChange={(event) =>
                            updateProductForm(
                              'barcode',
                              event.target.value,
                            )
                          }
                          placeholder="Scan or enter barcode"
                          className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">
                          Description
                        </label>

                        <textarea
                          value={productForm.description}
                          onChange={(event) =>
                            updateProductForm(
                              'description',
                              event.target.value,
                            )
                          }
                          placeholder="Add details that help identify this product."
                          rows={3}
                          className="w-full resize-none border border-gray-300 px-3 py-3 text-sm outline-none focus:border-emerald-900"
                        />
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

                  setShowProductModal(false);
                  setEditingProduct(null);
                }}
                disabled={savingProduct}
                className="h-10 border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>

              <button
                type="submit"
                form="assistant-inventory-product-form"
                disabled={savingProduct}
                className="flex h-10 items-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {savingProduct && (
                  <Loader2
                    size={15}
                    className="animate-spin"
                  />
                )}

                {editingProduct
                  ? 'Save changes'
                  : 'Add product'}
              </button>
            </div>
          </div>
        </div>
      )}

      {stockAction && selectedStockProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-5 py-6">
          <div className="w-full max-w-md border border-gray-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-gray-950">
                  {stockAction === 'add'
                    ? 'Record stock received'
                    : 'Correct stock quantity'}
                </h2>

                <p className="mt-1 text-xs text-gray-500">
                  {selectedStockProduct.name}
                </p>
              </div>

              <button
                type="button"
                onClick={closeStockModal}
                disabled={savingStock}
                className="text-gray-400 hover:text-gray-700"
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
                <span>{stockFormError}</span>
              </div>
            )}

            <form
              onSubmit={handleStockUpdate}
              className="p-5"
            >
              <div className="mb-5 border border-gray-200 bg-gray-50 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-500">
                    Current available stock
                  </span>

                  <span className="text-sm font-semibold text-gray-900">
                    {formatNumber(
                      getAvailableStock(selectedStockProduct),
                    )}{' '}
                    {selectedStockProduct.unit || 'pieces'}
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between">
                  <span className="text-xs text-gray-500">
                    Status
                  </span>

                  <StatusBadge
                    status={getProductStatus(
                      selectedStockProduct,
                    )}
                  />
                </div>
              </div>

              <label className="mb-1.5 block text-xs font-medium text-gray-600">
                {stockAction === 'add'
                  ? 'How many items did you receive?'
                  : 'What is the correct total quantity?'}
              </label>

              <input
                type="number"
                min="1"
                step="1"
                value={stockQuantity}
                onChange={(event) =>
                  setStockQuantity(event.target.value)
                }
                placeholder={
                  stockAction === 'add' ? 'e.g. 10' : 'e.g. 25'
                }
                className="h-11 w-full border border-gray-300 px-3 text-sm outline-none focus:border-emerald-900"
                required
              />

              <div className="mt-4 border border-gray-200 bg-gray-50 p-3">
                <p className="text-xs leading-5 text-gray-500">
                  Your available quantity will update after the
                  change is saved. Reserved quantities cannot be
                  reduced by a stock correction.
                </p>
              </div>

              <div className="mt-5 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={closeStockModal}
                  disabled={savingStock}
                  className="h-10 border border-gray-300 px-4 text-sm font-medium text-gray-700"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={savingStock}
                  className="flex h-10 items-center gap-2 bg-emerald-900 px-5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {savingStock && (
                    <Loader2
                      size={15}
                      className="animate-spin"
                    />
                  )}

                  {stockAction === 'add'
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
