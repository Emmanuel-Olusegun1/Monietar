
import { NextRequest, NextResponse } from 'next/server';

import { supabaseAdmin } from '@/lib/supabase/admin';

import {
  getAssistantAccess,
  hasAssistantPermission,
} from '@/lib/assistant/access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ProductInput = {
  category_id?: string | null;
  sku?: string | null;
  barcode?: string | null;
  name?: string;
  description?: string | null;
  image_url?: string | null;
  unit?: string | null;
  cost_price?: number;
  selling_price?: number;
  currency?: string;
  minimum_stock?: number;
  reorder_level?: number;
  current_stock?: number;
  is_service?: boolean;
};

type RequestBody = {
  action?: string;
  product_id?: string;
  product?: ProductInput;
  name?: string;
  quantity?: number;
};

const jsonError = (message: string, status: number) =>
  NextResponse.json(
    { success: false, message },
    { status },
  );

const jsonSuccess = (data: Record<string, unknown>) =>
  NextResponse.json({
    success: true,
    data,
  });

function isValidNumber(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value)
  );
}

function cleanNullableString(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  const cleaned = value.trim();

  return cleaned.length ? cleaned : null;
}

async function getBusiness(context: {
  businessId: string;
}) {
  const { data, error } = await supabaseAdmin
    .from('businesses')
    .select('id, owner_id, name, currency, is_active')
    .eq('id', context.businessId)
    .maybeSingle();

  if (error) {
    console.error(
      'Assistant inventory business lookup error:',
      error,
    );

    throw new Error('Unable to load business information.');
  }

  if (!data || data.is_active !== true) {
    throw new Error('The business is unavailable.');
  }

  return data;
}

async function validateCategory(
  categoryId: string | null | undefined,
  businessId: string,
) {
  if (!categoryId) return true;

  const { data, error } = await supabaseAdmin
    .from('product_categories')
    .select('id')
    .eq('id', categoryId)
    .eq('business_id', businessId)
    .maybeSingle();

  if (error) {
    console.error(
      'Assistant inventory category validation error:',
      error,
    );

    throw new Error('Unable to verify the selected category.');
  }

  return Boolean(data);
}

async function attachCategoryNames(
  products: Record<string, unknown>[],
  businessId: string,
) {
  const categoryIds = [
    ...new Set(
      products
        .map((product) => product.category_id)
        .filter(
          (id): id is string =>
            typeof id === 'string' && id.length > 0,
        ),
    ),
  ];

  let categoryMap = new Map<string, string>();

  if (categoryIds.length > 0) {
    const { data, error } = await supabaseAdmin
      .from('product_categories')
      .select('id, name')
      .eq('business_id', businessId)
      .in('id', categoryIds);

    if (error) {
      console.error(
        'Assistant inventory category lookup error:',
        error,
      );

      throw new Error('Unable to load product categories.');
    }

    categoryMap = new Map(
      (data ?? []).map((category) => [
        category.id,
        category.name,
      ]),
    );
  }

  return products.map((product) => ({
    ...product,
    category_name:
      typeof product.category_id === 'string'
        ? categoryMap.get(product.category_id) ?? 'Uncategorised'
        : 'Uncategorised',
  }));
}

async function getProduct(
  productId: string,
  ownerId: string,
) {
  const { data, error } = await supabaseAdmin
    .from('products')
    .select('*')
    .eq('id', productId)
    .eq('user_id', ownerId)
    .maybeSingle();

  if (error) {
    console.error(
      'Assistant inventory product lookup error:',
      error,
    );

    throw new Error('Unable to retrieve the product.');
  }

  return data;
}

function validateProductInput(product: ProductInput) {
  const name =
    typeof product.name === 'string'
      ? product.name.trim()
      : '';

  if (!name) {
    return 'Product name is required.';
  }

  if (name.length > 200) {
    return 'Product name is too long.';
  }

  const numericFields = [
    ['Cost price', product.cost_price],
    ['Selling price', product.selling_price],
    ['Minimum stock', product.minimum_stock],
    ['Reorder level', product.reorder_level],
  ] as const;

  for (const [label, value] of numericFields) {
    if (
      value !== undefined &&
      (!isValidNumber(value) || value < 0)
    ) {
      return `${label} must be a valid non-negative number.`;
    }
  }

  if (
    product.current_stock !== undefined &&
    (!isValidNumber(product.current_stock) ||
      product.current_stock < 0)
  ) {
    return 'Current stock must be a valid non-negative number.';
  }

  if (
    product.current_stock !== undefined &&
    !Number.isInteger(product.current_stock)
  ) {
    return 'Stock quantity must be a whole number.';
  }

  if (
    product.currency !== undefined &&
    !['NGN', 'XOF'].includes(product.currency.toUpperCase())
  ) {
    return 'Currency must be NGN or XOF.';
  }

  return null;
}

function buildProductPayload(
  product: ProductInput,
  ownerId: string,
) {
  return {
    user_id: ownerId,
    category_id: product.category_id || null,
    sku: cleanNullableString(product.sku),
    barcode: cleanNullableString(product.barcode),
    name: product.name!.trim(),
    description: cleanNullableString(product.description),
    image_url: cleanNullableString(product.image_url),
    unit: cleanNullableString(product.unit) || 'piece',
    cost_price: product.cost_price ?? 0,
    selling_price: product.selling_price ?? 0,
    currency: (product.currency || 'NGN').toUpperCase(),
    minimum_stock: product.minimum_stock ?? 0,
    reorder_level:
      product.reorder_level ??
      product.minimum_stock ??
      0,
    is_service: product.is_service === true,
    is_active: true,
  };
}

export async function GET() {
  try {
    const accessResult = await getAssistantAccess();

    if (!accessResult.success) {
      return jsonError(
        accessResult.message,
        accessResult.status,
      );
    }

    const { context } = accessResult;

    if (
      !hasAssistantPermission(
        context.permissions,
        'inventory',
        'can_view',
      )
    ) {
      return jsonError(
        'You do not have permission to view inventory.',
        403,
      );
    }

    const business = await getBusiness(context);

    const { data: products, error: productsError } =
      await supabaseAdmin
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
          updated_at
        `)
        .eq('business_id', context.businessId)
        .eq('user_id', business.owner_id)
        .order('updated_at', { ascending: false })
        .limit(2000);

    if (productsError) {
      console.error(
        'Assistant inventory products lookup error:',
        productsError,
      );

      return jsonError('Unable to load inventory.', 500);
    }

    const { data: categories, error: categoriesError } =
      await supabaseAdmin
        .from('product_categories')
        .select('id, name')
        .eq('business_id', context.businessId)
        .order('name', { ascending: true });

    if (categoriesError) {
      console.error(
        'Assistant inventory categories lookup error:',
        categoriesError,
      );

      return jsonError(
        'Unable to load inventory categories.',
        500,
      );
    }

    const enrichedProducts = await attachCategoryNames(
      (products ?? []) as Record<string, unknown>[],
      context.businessId,
    );

    const inventoryPermission =
      context.permissions.find(
        (permission) => permission.module === 'inventory',
      );

    return jsonSuccess({
      products: enrichedProducts,
      categories: categories ?? [],
      business: {
        id: business.id,
        name: business.name,
        currency: business.currency ?? 'NGN',
      },
      permissions: {
        can_view: inventoryPermission?.can_view === true,
        can_create: inventoryPermission?.can_create === true,
        can_update: inventoryPermission?.can_update === true,
        can_delete: inventoryPermission?.can_delete === true,
      },
    });
  } catch (error) {
    console.error(
      'Unexpected assistant inventory GET error:',
      error,
    );

    return jsonError(
      error instanceof Error
        ? error.message
        : 'An unexpected error occurred while loading inventory.',
      500,
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const accessResult = await getAssistantAccess();

    if (!accessResult.success) {
      return jsonError(
        accessResult.message,
        accessResult.status,
      );
    }

    const { context } = accessResult;

    let body: RequestBody;

    try {
      body = (await request.json()) as RequestBody;
    } catch {
      return jsonError('Invalid request body.', 400);
    }

    const action = body.action;

    const allowedActions = [
      'create_category',
      'create_product',
      'update_product',
      'receive_stock',
      'adjust_stock',
    ];

    if (!action || !allowedActions.includes(action)) {
      return jsonError('Invalid inventory action.', 400);
    }

    const permissionAction =
      action === 'create_category' ||
      action === 'create_product'
        ? 'can_create'
        : 'can_update';

    if (
      !hasAssistantPermission(
        context.permissions,
        'inventory',
        permissionAction,
      )
    ) {
      return jsonError(
        `You do not have permission to ${permissionAction === 'can_create' ? 'create' : 'update'} inventory.`,
        403,
      );
    }

    const business = await getBusiness(context);
    const ownerId = business.owner_id;

    // Create a category.
    if (action === 'create_category') {
      const name = cleanNullableString(body.name);

      if (!name) {
        return jsonError(
          'Category name is required.',
          400,
        );
      }

      if (name.length > 60) {
        return jsonError(
          'Category name cannot exceed 60 characters.',
          400,
        );
      }

      const { data: existingCategory, error: existingError } =
        await supabaseAdmin
          .from('product_categories')
          .select('id, name')
          .eq('business_id', context.businessId)
          .ilike('name', name)
          .maybeSingle();

      if (existingError) {
        console.error(
          'Assistant category duplicate lookup error:',
          existingError,
        );

        return jsonError(
          'Unable to verify category name.',
          500,
        );
      }

      if (existingCategory) {
        return jsonError(
          'A category with this name already exists.',
          409,
        );
      }

      const { data: category, error } = await supabaseAdmin
        .from('product_categories')
        .insert({
          business_id: context.businessId,
          name,
        })
        .select('id, name')
        .single();

      if (error) {
        console.error(
          'Assistant category creation error:',
          error,
        );

        return jsonError(
          'Unable to create category.',
          500,
        );
      }

      return jsonSuccess({ category });
    }

    // Create a product.
    if (action === 'create_product') {
      const product = body.product;

      if (!product) {
        return jsonError(
          'Product details are required.',
          400,
        );
      }

      const validationError = validateProductInput(product);

      if (validationError) {
        return jsonError(validationError, 400);
      }

      if (
        product.is_service !== true &&
        product.current_stock !== undefined &&
        !Number.isInteger(product.current_stock)
      ) {
        return jsonError(
          'Stock quantity must be a whole number.',
          400,
        );
      }

      const validCategory = await validateCategory(
        product.category_id,
        context.businessId,
      );

      if (!validCategory) {
        return jsonError(
          'The selected category does not belong to this business.',
          400,
        );
      }

      const insertPayload = {
        ...buildProductPayload(product, ownerId),
        current_stock:
          product.is_service === true
            ? 0
            : product.current_stock ?? 0,
        reserved_stock: 0,
      };

      const { data: createdProduct, error } =
        await supabaseAdmin
          .from('products')
          .insert(insertPayload)
          .select('*')
          .single();

      if (error) {
        console.error(
          'Assistant product creation error:',
          error,
        );

        return jsonError(
          'Unable to create product.',
          500,
        );
      }

      const [enrichedProduct] = await attachCategoryNames(
        [createdProduct as Record<string, unknown>],
        context.businessId,
      );

      return jsonSuccess({
        product: enrichedProduct,
      });
    }

    // Update product details.
    if (action === 'update_product') {
      const productId = body.product_id;
      const product = body.product;

      if (!productId || !product) {
        return jsonError(
          'Product ID and product details are required.',
          400,
        );
      }

      const validationError = validateProductInput(product);

      if (validationError) {
        return jsonError(validationError, 400);
      }

      const existingProduct = await getProduct(
        productId,
        ownerId,
      );

      if (!existingProduct) {
        return jsonError('Product not found.', 404);
      }

      const validCategory = await validateCategory(
        product.category_id,
        context.businessId,
      );

      if (!validCategory) {
        return jsonError(
          'The selected category does not belong to this business.',
          400,
        );
      }

      // Product editing must not modify stock quantities.
      const updatePayload = {
        category_id: product.category_id || null,
        sku: cleanNullableString(product.sku),
        barcode: cleanNullableString(product.barcode),
        name: product.name!.trim(),
        description: cleanNullableString(product.description),
        image_url: cleanNullableString(product.image_url),
        unit: cleanNullableString(product.unit) || 'piece',
        cost_price: product.cost_price ?? 0,
        selling_price: product.selling_price ?? 0,
        currency: (product.currency || 'NGN').toUpperCase(),
        minimum_stock: product.minimum_stock ?? 0,
        reorder_level:
          product.reorder_level ??
          product.minimum_stock ??
          0,
        is_service: product.is_service === true,
      };

      const { data: updatedProduct, error } =
        await supabaseAdmin
          .from('products')
          .update(updatePayload)
          .eq('id', productId)
          .eq('user_id', ownerId)
          .select('*')
          .single();

      if (error) {
        console.error(
          'Assistant product update error:',
          error,
        );

        return jsonError(
          'Unable to update product.',
          500,
        );
      }

      const [enrichedProduct] = await attachCategoryNames(
        [updatedProduct as Record<string, unknown>],
        context.businessId,
      );

      return jsonSuccess({
        product: enrichedProduct,
      });
    }

    // Receive stock or correct stock quantity.
    if (
      action === 'receive_stock' ||
      action === 'adjust_stock'
    ) {
      const productId = body.product_id;
      const quantity = body.quantity;

      if (!productId) {
        return jsonError(
          'Product ID is required.',
          400,
        );
      }

      if (
        !isValidNumber(quantity) ||
        !Number.isInteger(quantity) ||
        quantity <= 0
      ) {
        return jsonError(
          'Enter a valid whole-number quantity greater than zero.',
          400,
        );
      }

      const existingProduct = await getProduct(
        productId,
        ownerId,
      );

      if (!existingProduct) {
        return jsonError('Product not found.', 404);
      }

      if (existingProduct.is_service === true) {
        return jsonError(
          'Stock cannot be changed for a service.',
          400,
        );
      }

      const currentStock = Number(
        existingProduct.current_stock ?? 0,
      );

      const reservedStock = Number(
        existingProduct.reserved_stock ?? 0,
      );

      if (
        !Number.isFinite(currentStock) ||
        !Number.isFinite(reservedStock)
      ) {
        return jsonError(
          'The existing stock record is invalid.',
          500,
        );
      }

      const newStock =
        action === 'receive_stock'
          ? currentStock + quantity
          : quantity;

      if (newStock < reservedStock) {
        return jsonError(
          `Stock cannot be set below ${reservedStock} reserved items.`,
          400,
        );
      }

      const { data: updatedProduct, error } =
        await supabaseAdmin
          .from('products')
          .update({
            current_stock: newStock,
          })
          .eq('id', productId)
          .eq('user_id', ownerId)
          .select('*')
          .single();

      if (error) {
        console.error(
          'Assistant stock update error:',
          error,
        );

        return jsonError(
          'Unable to update product stock.',
          500,
        );
      }

      const [enrichedProduct] = await attachCategoryNames(
        [updatedProduct as Record<string, unknown>],
        context.businessId,
      );

      return jsonSuccess({
        product: enrichedProduct,
      });
    }

    return jsonError('Unsupported inventory action.', 400);
  } catch (error) {
    console.error(
      'Unexpected assistant inventory POST error:',
      error,
    );

    return jsonError(
      error instanceof Error
        ? error.message
        : 'An unexpected error occurred while updating inventory.',
      500,
    );
  }
}
