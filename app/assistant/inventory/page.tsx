
'use client';

import {
  AlertTriangle,
  ArrowDownToLine,
  Box,
  Package,
  RefreshCw,
  Search,
  TrendingDown,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

type Product = {
  id: string;
  name: string;
  is_active: boolean;
  is_service: boolean;
  available_stock: number;
  current_stock: number;
  currency: string;
  cost_price: number;
  updated_at: string | null;
};

type InventoryResponse = {
  success: boolean;
  data?: {
    products: Product[];
  };
  message?: string;
};

type StockFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock' | 'services';

const formatMoney = (amount: number, currency = 'NGN') => {
  try {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount || 0);
  } catch {
    return `${currency} ${(amount || 0).toLocaleString()}`;
  }
};

const formatNumber = (value: number) =>
  new Intl.NumberFormat('en-NG', {
    maximumFractionDigits: 2,
  }).format(value || 0);

const getStockStatus = (product: Product) => {
  if (product.is_service) {
    return {
      label: 'Service',
      className: 'bg-blue-50 text-blue-700',
    };
  }

  if (product.available_stock <= 0) {
    return {
      label: 'Out of stock',
      className: 'bg-red-50 text-red-700',
    };
  }

  if (product.available_stock <= 5) {
    return {
      label: 'Low stock',
      className: 'bg-amber-50 text-amber-700',
    };
  }

  return {
    label: 'In stock',
    className: 'bg-emerald-50 text-emerald-700',
  };
};

export default function AssistantInventoryPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const loadInventory = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError('');

    try {
      const response = await fetch('/api/assistant/inventory', {
        method: 'GET',
        cache: 'no-store',
      });

      const result: InventoryResponse = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Unable to load inventory.');
      }

      setProducts(result.data?.products ?? []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Something went wrong while loading inventory.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadInventory();
  }, [loadInventory]);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();

    return products.filter((product) => {
      const matchesSearch =
        !query ||
        product.name.toLowerCase().includes(query) ||
        product.id.toLowerCase().includes(query);

      if (!matchesSearch) return false;

      switch (stockFilter) {
        case 'in_stock':
          return !product.is_service && product.available_stock > 5;
        case 'low_stock':
          return (
            !product.is_service &&
            product.available_stock > 0 &&
            product.available_stock <= 5
          );
        case 'out_of_stock':
          return !product.is_service && product.available_stock <= 0;
        case 'services':
          return product.is_service;
        default:
          return true;
      }
    });
  }, [products, search, stockFilter]);

  const summary = useMemo(() => {
    const physicalProducts = products.filter((p) => !p.is_service);

    const totalUnits = physicalProducts.reduce(
      (total, product) => total + Math.max(0, product.available_stock),
      0,
    );

    const lowStock = physicalProducts.filter(
      (product) =>
        product.available_stock > 0 && product.available_stock <= 5,
    ).length;

    const outOfStock = physicalProducts.filter(
      (product) => product.available_stock <= 0,
    ).length;

    const activeProducts = products.filter((p) => p.is_active).length;

    return {
      totalProducts: products.length,
      activeProducts,
      totalUnits,
      lowStock,
      outOfStock,
      services: products.filter((p) => p.is_service).length,
    };
  }, [products]);

  const exportCSV = () => {
    const headers = [
      'Product',
      'Type',
      'Current Stock',
      'Available Stock',
      'Cost Price',
      'Currency',
      'Status',
    ];

    const rows = filteredProducts.map((product) => [
      product.name,
      product.is_service ? 'Service' : 'Physical product',
      product.current_stock,
      product.available_stock,
      product.cost_price,
      product.currency,
      getStockStatus(product).label,
    ]);

    const csv = [headers, ...rows]
      .map((row) =>
        row
          .map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`)
          .join(','),
      )
      .join('\n');

    const blob = new Blob([csv], {
      type: 'text/csv;charset=utf-8;',
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = `monietar-inventory-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const filters: { label: string; value: StockFilter }[] = [
    { label: 'All items', value: 'all' },
    { label: 'In stock', value: 'in_stock' },
    { label: 'Low stock', value: 'low_stock' },
    { label: 'Out of stock', value: 'out_of_stock' },
    { label: 'Services', value: 'services' },
  ];

  return (
    <div className="min-h-screen space-y-6 bg-gray-50/60 px-4 py-6 text-gray-900 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <Package size={16} />
            <span>Assistant workspace</span>
            <span>/</span>
            <span className="text-gray-800">Inventory</span>
          </div>

          <h1 className="mt-2 text-2xl font-bold tracking-tight">
            Inventory
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Monitor your business products and available stock.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => void loadInventory(true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
          >
            <RefreshCw
              size={16}
              className={refreshing ? 'animate-spin' : ''}
            />
            Refresh
          </button>

          <button
            onClick={exportCSV}
            disabled={filteredProducts.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ArrowDownToLine size={16} />
            Export CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <div className="flex items-start gap-2">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            <p>{error}</p>
          </div>
          <button
            onClick={() => void loadInventory(true)}
            className="font-semibold underline"
          >
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          label="Total products"
          value={formatNumber(summary.totalProducts)}
          description={`${formatNumber(summary.activeProducts)} active products`}
          icon={<Package size={20} />}
        />

        <SummaryCard
          label="Available units"
          value={formatNumber(summary.totalUnits)}
          description="Across physical products"
          icon={<Box size={20} />}
        />

        <SummaryCard
          label="Low stock"
          value={formatNumber(summary.lowStock)}
          description="Products with 5 or fewer units"
          icon={<TrendingDown size={20} />}
          warning={summary.lowStock > 0}
        />

        <SummaryCard
          label="Out of stock"
          value={formatNumber(summary.outOfStock)}
          description={`${summary.services} service listings excluded`}
          icon={<AlertTriangle size={20} />}
          danger={summary.outOfStock > 0}
        />
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-semibold">Product inventory</h2>
            <p className="mt-1 text-sm text-gray-500">
              {filteredProducts.length} of {products.length} products
            </p>
          </div>

          <div className="relative w-full lg:max-w-sm">
            <Search
              size={18}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search products..."
              className="w-full rounded-xl border border-gray-200 bg-gray-50 py-2.5 pl-10 pr-4 text-sm outline-none transition placeholder:text-gray-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
            />
          </div>
        </div>

        <div className="mt-5 flex gap-2 overflow-x-auto pb-1">
          {filters.map((filter) => (
            <button
              key={filter.value}
              onClick={() => setStockFilter(filter.value)}
              className={`whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition ${
                stockFilter === filter.value
                  ? 'bg-emerald-600 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left">
            <thead>
              <tr className="border-b border-gray-100 text-xs uppercase tracking-wide text-gray-400">
                <th className="px-3 py-3 font-semibold">Product</th>
                <th className="px-3 py-3 font-semibold">Type</th>
                <th className="px-3 py-3 font-semibold">Current stock</th>
                <th className="px-3 py-3 font-semibold">Available</th>
                <th className="px-3 py-3 font-semibold">Cost price</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, index) => (
                  <tr key={index}>
                    {Array.from({ length: 7 }).map((__, cell) => (
                      <td key={cell} className="px-3 py-5">
                        <div className="h-4 animate-pulse rounded bg-gray-100" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-16 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-100 text-gray-400">
                      <Package size={23} />
                    </div>
                    <p className="mt-3 font-semibold text-gray-700">
                      No products found
                    </p>
                    <p className="mt-1 text-sm text-gray-500">
                      Try changing your search or stock filter.
                    </p>
                    {(search || stockFilter !== 'all') && (
                      <button
                        onClick={() => {
                          setSearch('');
                          setStockFilter('all');
                        }}
                        className="mt-3 text-sm font-semibold text-emerald-700 hover:underline"
                      >
                        Clear filters
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredProducts.map((product) => {
                  const status = getStockStatus(product);

                  return (
                    <tr
                      key={product.id}
                      className="transition hover:bg-gray-50/80"
                    >
                      <td className="px-3 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                            <Package size={19} />
                          </div>
                          <div className="min-w-0">
                            <p className="max-w-[220px] truncate text-sm font-semibold text-gray-800">
                              {product.name}
                            </p>
                            <p className="mt-1 text-xs text-gray-400">
                              ID: {product.id.slice(0, 8)}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-4 text-sm text-gray-600">
                        {product.is_service ? 'Service' : 'Product'}
                      </td>

                      <td className="px-3 py-4 text-sm font-medium text-gray-700">
                        {product.is_service
                          ? '—'
                          : formatNumber(product.current_stock)}
                      </td>

                      <td className="px-3 py-4 text-sm font-semibold text-gray-800">
                        {product.is_service
                          ? '—'
                          : formatNumber(product.available_stock)}
                      </td>

                      <td className="px-3 py-4 text-sm text-gray-600">
                        {product.is_service
                          ? '—'
                          : formatMoney(
                              product.cost_price,
                              product.currency,
                            )}
                      </td>

                      <td className="px-3 py-4">
                        <span
                          className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${status.className}`}
                        >
                          {status.label}
                        </span>
                      </td>

                      <td className="px-3 py-4 text-right">
                        <button
                          onClick={() => setSelectedProduct(product)}
                          className="rounded-lg px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50"
                        >
                          Details
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  Product details
                </p>
                <h3 className="mt-1 text-lg font-bold text-gray-900">
                  {selectedProduct.name}
                </h3>
              </div>

              <button
                onClick={() => setSelectedProduct(null)}
                className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                aria-label="Close details"
              >
                <X size={19} />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <DetailRow
                label="Product type"
                value={selectedProduct.is_service ? 'Service' : 'Physical product'}
              />
              <DetailRow
                label="Current stock"
                value={
                  selectedProduct.is_service
                    ? 'Not applicable'
                    : formatNumber(selectedProduct.current_stock)
                }
              />
              <DetailRow
                label="Available stock"
                value={
                  selectedProduct.is_service
                    ? 'Not applicable'
                    : formatNumber(selectedProduct.available_stock)
                }
              />
              <DetailRow
                label="Cost price"
                value={
                  selectedProduct.is_service
                    ? 'Not applicable'
                    : formatMoney(
                        selectedProduct.cost_price,
                        selectedProduct.currency,
                      )
                }
              />
              <DetailRow
                label="Status"
                value={getStockStatus(selectedProduct).label}
              />
              <DetailRow
                label="Product ID"
                value={selectedProduct.id}
              />
              <DetailRow
                label="Last updated"
                value={
                  selectedProduct.updated_at
                    ? new Date(selectedProduct.updated_at).toLocaleString(
                        'en-NG',
                        {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        },
                      )
                    : 'Not available'
                }
              />
            </div>

            <button
              onClick={() => setSelectedProduct(null)}
              className="mt-6 w-full rounded-xl bg-gray-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-gray-800"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  description,
  icon,
  warning,
  danger,
}: {
  label: string;
  value: string;
  description: string;
  icon: React.ReactNode;
  warning?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-gray-500">{label}</p>
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-xl ${
            danger
              ? 'bg-red-50 text-red-600'
              : warning
                ? 'bg-amber-50 text-amber-600'
                : 'bg-emerald-50 text-emerald-700'
          }`}
        >
          {icon}
        </div>
      </div>
      <p className="mt-4 text-2xl font-bold tracking-tight text-gray-900">
        {value}
      </p>
      <p className="mt-1 text-xs text-gray-500">{description}</p>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-gray-100 pb-3">
      <span className="text-sm text-gray-500">{label}</span>
      <span className="max-w-[65%] break-all text-right text-sm font-semibold text-gray-800">
        {value}
      </span>
    </div>
  );
}
