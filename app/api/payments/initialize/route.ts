
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { hasPlanFeatureForUser } from '@/lib/plan-access';
import { flutterwaveRequest } from '@/lib/payments/flutterwave';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Currency = 'NGN' | 'XOF';
type BillingCycle = 'monthly' | 'yearly';
type PaymentMethodType = 'card' | 'bank_transfer';

type ProductType =
  | 'subscription'
  | 'cash_vault'
  | 'capacity_upgrade'
  | 'receipt_export';

type CustomerInput = {
  name: {
    first: string;
    middle?: string;
    last: string;
  };
  address: {
    line1: string;
    line2?: string;
    city: string;
    state: string;
    postal_code?: string;
    country: string;
  };
  phone: {
    country_code?: string;
    number: string;
  };
};

type InitializeInput = {
  productType: ProductType;
  productCode: string;
  currency: Currency;
  billingCycle?: BillingCycle;
  quantity?: number;
  cashVaultId?: string;
  receiptTransactionId?: string;
  customer: CustomerInput;
  paymentMethod: {
    type: PaymentMethodType;
    card?: {
      nonce: string;
      encrypted_card_number: string;
      encrypted_expiry_month: string;
      encrypted_expiry_year: string;
      encrypted_cvv: string;
    };
  };
};

type ProductPrice = {
  amount: number;
  currency: Currency;
  productType: ProductType;
  productCode: string;
  description: string;
  metadata: Record<string, unknown>;
};

type FlutterwaveCustomerResponse = {
  status?: string;
  message?: string;
  data?: {
    id?: string;
    email?: string;
  };
};

type FlutterwaveCustomerSearchResponse = {
  status?: string;
  message?: string;
  data?: Array<{
    id?: string;
    email?: string;
  }>;
};

type FlutterwaveVirtualAccount = {
  id?: string;
  amount?: number;
  account_number?: string;
  account_name?: string;
  reference?: string;
  account_bank_name?: string;
  account_type?: string;
  status?: string;
  account_expiration_datetime?: string;
  note?: string;
  customer_id?: string;
  customer_reference?: string;
  currency?: string;
  narration?: string;
};

type BankTransferDetails = {
  account_number: string;
  account_bank_name: string;
  account_name: string | null;
  account_expiration_datetime: string;
  note: string | null;
  customer_reference: string | null;
  reference: string;
  currency: 'NGN';
  amount: number;
};

const SUBSCRIPTION_PRICES = {
  growing_merchant: {
    monthly: { NGN: 3500, XOF: 2800 },
    yearly: { NGN: 35000, XOF: 28000 },
  },
  borderless_pro: {
    monthly: { NGN: 15000, XOF: 8500 },
    yearly: { NGN: 150000, XOF: 85000 },
  },
} as const;

const ADDITIONAL_VAULT_PRICE = 500;
const CAPACITY_INCREMENT = 10000;
const CAPACITY_INCREMENT_PRICE = 10;

const RECEIPT_WATERMARK_REMOVAL_PRICE = {
  NGN: 100,
  XOF: 100,
} as const;

const MAX_ADDITIONAL_VAULTS = 20;
const MAX_CAPACITY_INCREMENTS = 1000;

const VIRTUAL_ACCOUNT_EXPIRY_SECONDS = 1800;
const FLUTTERWAVE_NIGERIAN_BANK_CODE = '090567';

function jsonError(message: string, status = 400) {
  return NextResponse.json(
    { success: false, message },
    { status }
  );
}

function isObject(value: unknown): value is Record<string, any> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isNonEmptyString(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0
  );
}

function isValidUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value.trim()
    )
  );
}

function normalizeCountry(value: unknown): string {
  const country = String(value ?? '')
    .trim()
    .toUpperCase();

  const countryAliases: Record<string, string> = {
    NIGERIA: 'NG',
    GHANA: 'GH',
    SENEGAL: 'SN',
    'COTE D IVOIRE': 'CI',
    "CÔTE D'IVOIRE": 'CI',
    CAMEROON: 'CM',
    KENYA: 'KE',
    'SOUTH AFRICA': 'ZA',
  };

  return countryAliases[country] || country;
}

function normalizePhone(
  phone: unknown,
  country: string
): { country_code: string; number: string } {
  if (!isObject(phone)) {
    throw new Error('Enter a valid phone number.');
  }

  const rawCountryCode = String(
    phone.country_code ?? ''
  ).trim();

  const rawNumber = String(phone.number ?? '').trim();

  if (!rawNumber) {
    throw new Error('Enter your phone number.');
  }

  let countryCode = rawCountryCode.replace(/\D/g, '');

  if (!countryCode && country === 'NG') {
    countryCode = '234';
  }

  if (
    !countryCode ||
    countryCode.length < 1 ||
    countryCode.length > 3
  ) {
    throw new Error(
      'Enter a valid phone country code, e.g. +234.'
    );
  }

  let number = rawNumber.replace(/\D/g, '');

  if (!number) {
    throw new Error('Enter a valid phone number.');
  }

  if (number.startsWith('00')) {
    number = number.slice(2);
  }

  if (number.startsWith(countryCode)) {
    number = number.slice(countryCode.length);
  }

  if (countryCode === '234' && number.startsWith('0')) {
    number = number.slice(1);
  }

  if (!/^\d{7,10}$/.test(number)) {
    throw new Error(
      'Enter a valid phone number without the country code.'
    );
  }

  return {
    country_code: countryCode,
    number,
  };
}

function validateFlutterwaveName(
  value: unknown,
  field: string
): string {
  if (!isNonEmptyString(value)) {
    throw new Error(`Customer ${field} is required.`);
  }

  const name = value.trim();

  if (
    name.length < 2 ||
    name.length > 50 ||
    !/^(?![ ,.'-]*$)[A-Za-z ,.'-]{2,50}$/.test(name)
  ) {
    throw new Error(
      `Customer ${field} must contain 2–50 valid characters. Use English letters, spaces, hyphens or apostrophes.`
    );
  }

  return name;
}

function getProductPrice(input: InitializeInput): ProductPrice {
  const { productType, productCode, currency } = input;

  if (productType === 'subscription') {
    if (
      productCode !== 'growing_merchant' &&
      productCode !== 'borderless_pro'
    ) {
      throw new Error('Invalid subscription plan.');
    }

    if (
      input.billingCycle !== 'monthly' &&
      input.billingCycle !== 'yearly'
    ) {
      throw new Error('Select a valid billing cycle.');
    }

    const billingCycle = input.billingCycle;

    const amount =
      SUBSCRIPTION_PRICES[productCode][billingCycle][currency];

    return {
      amount,
      currency,
      productType: 'subscription',
      productCode,
      description:
        productCode === 'growing_merchant'
          ? 'Monietar Growing Merchant subscription'
          : 'Monietar Borderless Pro subscription',
      metadata: {
        plan: productCode,
        billing_cycle: billingCycle,
      },
    };
  }

  if (productType === 'cash_vault') {
    if (productCode !== 'additional_vault') {
      throw new Error('Invalid Cash Vault purchase.');
    }

    if (currency !== 'NGN') {
      throw new Error(
        'Additional Cash Vault purchases are currently charged in NGN.'
      );
    }

    const quantity = input.quantity ?? 1;

    if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > MAX_ADDITIONAL_VAULTS
    ) {
      throw new Error(
        `Choose between 1 and ${MAX_ADDITIONAL_VAULTS} additional vaults.`
      );
    }

    return {
      amount: ADDITIONAL_VAULT_PRICE * quantity,
      currency: 'NGN',
      productType: 'cash_vault',
      productCode,
      description: `Monietar additional Cash Vault purchase (${quantity})`,
      metadata: {
        quantity,
        unit_price: ADDITIONAL_VAULT_PRICE,
      },
    };
  }

  if (productType === 'capacity_upgrade') {
    if (productCode !== 'capacity_upgrade') {
      throw new Error('Invalid Cash Vault capacity upgrade.');
    }

    if (currency !== 'NGN') {
      throw new Error(
        'Cash Vault capacity upgrades are currently charged in NGN.'
      );
    }

    const quantity = input.quantity ?? 1;

    if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > MAX_CAPACITY_INCREMENTS
    ) {
      throw new Error(
        `Choose between 1 and ${MAX_CAPACITY_INCREMENTS} capacity increments.`
      );
    }

    return {
      amount: CAPACITY_INCREMENT_PRICE * quantity,
      currency: 'NGN',
      productType: 'capacity_upgrade',
      productCode,
      description: `Monietar Cash Vault capacity upgrade (${quantity} increments)`,
      metadata: {
        quantity,
        capacity_increment: CAPACITY_INCREMENT,
        total_capacity: quantity * CAPACITY_INCREMENT,
        unit_price: CAPACITY_INCREMENT_PRICE,
        cash_vault_id: input.cashVaultId ?? null,
      },
    };
  }

  if (productType === 'receipt_export') {
    if (productCode !== 'receipt_watermark_removal') {
      throw new Error('Invalid receipt export purchase.');
    }

    if (!isValidUuid(input.receiptTransactionId)) {
      throw new Error('A valid receipt transaction ID is required.');
    }

    return {
      amount: RECEIPT_WATERMARK_REMOVAL_PRICE[currency],
      currency,
      productType: 'receipt_export',
      productCode,
      description: 'Monietar receipt watermark removal',
      metadata: {
        receiptTransactionId: input.receiptTransactionId.trim(),
        quantity: 1,
        unit_price: RECEIPT_WATERMARK_REMOVAL_PRICE[currency],
      },
    };
  }

  throw new Error('Unsupported payment product.');
}

function validateCustomer(
  customer: unknown,
  authenticatedEmail: string
) {
  if (!isObject(customer)) {
    throw new Error('Customer billing information is required.');
  }

  const name = customer.name;
  const address = customer.address;
  const phone = customer.phone;

  if (!isObject(name) || !isObject(address) || !isObject(phone)) {
    throw new Error(
      'Complete your name, billing address and phone number.'
    );
  }

  const firstName = validateFlutterwaveName(
    name.first,
    'first name'
  );

  const lastName = validateFlutterwaveName(
    name.last,
    'last name'
  );

  let middleName: string | undefined;

  if (isNonEmptyString(name.middle)) {
    middleName = validateFlutterwaveName(
      name.middle,
      'middle name'
    );
  }

  const requiredAddressFields = [
    'line1',
    'city',
    'state',
    'country',
  ];

  for (const field of requiredAddressFields) {
    if (!isNonEmptyString(address[field])) {
      throw new Error(`Billing address ${field} is required.`);
    }
  }

  const country = normalizeCountry(address.country);

  if (!/^[A-Z]{2}$/.test(country)) {
    throw new Error(
      'Enter a valid two-letter country code, e.g. NG for Nigeria.'
    );
  }

  const normalizedPhone = normalizePhone(phone, country);

  const postalCode = isNonEmptyString(address.postal_code)
    ? address.postal_code.trim()
    : '';

  const email = authenticatedEmail.trim().toLowerCase();

  if (
    !/^[a-zA-Z0-9_+&*-]+(?:\.[a-zA-Z0-9_+&*-]+)*@(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$/.test(
      email
    )
  ) {
    throw new Error(
      'Your account email address is not valid for payment.'
    );
  }

  return {
    email,

    name: {
      first: firstName,
      ...(middleName ? { middle: middleName } : {}),
      last: lastName,
    },

    address: {
      line1: String(address.line1).trim(),
      ...(isNonEmptyString(address.line2)
        ? { line2: address.line2.trim() }
        : {}),
      city: String(address.city).trim(),
      state: String(address.state).trim(),
      postal_code: postalCode || '000000',
      country,
    },

    phone: normalizedPhone,
  };
}

function validatePaymentMethod(
  paymentMethod: unknown,
  currency: Currency
) {
  if (!isObject(paymentMethod)) {
    throw new Error('Select a payment method.');
  }

  if (
    paymentMethod.type !== 'card' &&
    paymentMethod.type !== 'bank_transfer'
  ) {
    throw new Error('Unsupported payment method.');
  }

  if (
    paymentMethod.type === 'bank_transfer' &&
    currency !== 'NGN'
  ) {
    throw new Error(
      'Bank transfer is currently available for NGN payments only.'
    );
  }

  if (paymentMethod.type === 'bank_transfer') {
    return { type: 'bank_transfer' as const };
  }

  const card = paymentMethod.card;

  if (!isObject(card)) {
    throw new Error('Card payment details are missing.');
  }

  const requiredCardFields = [
    'nonce',
    'encrypted_card_number',
    'encrypted_expiry_month',
    'encrypted_expiry_year',
    'encrypted_cvv',
  ];

  for (const field of requiredCardFields) {
    if (!isNonEmptyString(card[field])) {
      throw new Error(`Missing encrypted card field: ${field}.`);
    }
  }

  return {
    type: 'card' as const,
    card: {
      nonce: card.nonce,
      encrypted_card_number: card.encrypted_card_number,
      encrypted_expiry_month: card.encrypted_expiry_month,
      encrypted_expiry_year: card.encrypted_expiry_year,
      encrypted_cvv: card.encrypted_cvv,
    },
  };
}

/*
 * FLUTTERWAVE CUSTOMER MANAGEMENT
 */

async function findFlutterwaveCustomer(
  email: string,
  traceId: string
): Promise<string | null> {
  const response =
    await flutterwaveRequest<FlutterwaveCustomerSearchResponse>(
      '/customers/search?page=1&size=10',
      {
        method: 'POST',
        headers: {
          'X-Trace-Id': `${traceId}-customer-search`,
        },
        body: JSON.stringify({ email }),
      }
    );

  const matchingCustomer = response.data?.find(
    (item) =>
      item.id &&
      item.email?.trim().toLowerCase() === email.toLowerCase()
  );

  return matchingCustomer?.id || null;
}

async function getOrCreateFlutterwaveCustomer(args: {
  customer: ReturnType<typeof validateCustomer>;
  traceId: string;
}) {
  const { customer, traceId } = args;

  const existingCustomerId = await findFlutterwaveCustomer(
    customer.email,
    traceId
  );

  if (existingCustomerId) {
    console.log('FLUTTERWAVE CUSTOMER REUSED:', {
      customerId: existingCustomerId,
    });

    return existingCustomerId;
  }

  const customerPayload = {
    email: customer.email,
    name: customer.name,
    address: customer.address,
    phone: customer.phone,
  };

  console.log('FLUTTERWAVE CUSTOMER CREATE CHECK:', {
    emailPresent: Boolean(customerPayload.email),
    firstNamePresent: Boolean(customerPayload.name.first),
    lastNamePresent: Boolean(customerPayload.name.last),
    country: customerPayload.address.country,
  });

  try {
    const customerResponse =
      await flutterwaveRequest<FlutterwaveCustomerResponse>(
        '/customers',
        {
          method: 'POST',
          headers: {
            'X-Trace-Id': `${traceId}-customer-create`,
          },
          body: JSON.stringify(customerPayload),
        },
        crypto.randomUUID()
      );

    const customerId = customerResponse.data?.id;

    if (!customerId) {
      console.error(
        'Flutterwave customer response:',
        customerResponse
      );

      throw new Error(
        'Flutterwave did not return a customer ID.'
      );
    }

    console.log('FLUTTERWAVE CUSTOMER CREATED:', {
      customerId,
    });

    return customerId;
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : String(error);

    if (errorMessage.includes('Flutterwave API (409)')) {
      console.log(
        'Customer creation returned 409. Searching again.'
      );

      const customerId = await findFlutterwaveCustomer(
        customer.email,
        `${traceId}-customer-retry`
      );

      if (customerId) {
        console.log('FLUTTERWAVE CUSTOMER RECOVERED:', {
          customerId,
        });

        return customerId;
      }
    }

    throw error;
  }
}

/*
 * FLUTTERWAVE VIRTUAL ACCOUNT
 */

async function createFlutterwaveVirtualAccount(args: {
  customer: ReturnType<typeof validateCustomer>;
  reference: string;
  amount: number;
  narration: string;
  idempotencyKey: string;
  traceId: string;
}) {
  const {
    customer,
    reference,
    amount,
    narration,
    idempotencyKey,
    traceId,
  } = args;

  const flutterwaveCustomerId =
    await getOrCreateFlutterwaveCustomer({
      customer,
      traceId,
    });

  const virtualAccountPayload = {
    reference,
    customer_id: flutterwaveCustomerId,
    amount,
    expiry: VIRTUAL_ACCOUNT_EXPIRY_SECONDS,
    currency: 'NGN',
    account_type: 'dynamic',
    narration,
    bank_code: FLUTTERWAVE_NIGERIAN_BANK_CODE,
    meta: {
      monietar_reference: reference,
    },
  };

  const virtualAccountResponse =
    await flutterwaveRequest<{
      status?: string;
      message?: string;
      data?: FlutterwaveVirtualAccount;
    }>(
      '/virtual-accounts',
      {
        method: 'POST',
        headers: {
          'X-Trace-Id': `${traceId}-virtual-account`,
        },
        body: JSON.stringify(virtualAccountPayload),
      },
      idempotencyKey
    );

  const virtualAccount = virtualAccountResponse.data;

  if (
    !isNonEmptyString(virtualAccount?.account_number) ||
    !isNonEmptyString(virtualAccount?.account_bank_name)
  ) {
    console.error(
      'Flutterwave virtual account response:',
      virtualAccountResponse
    );

    throw new Error(
      'Flutterwave did not return complete bank account details.'
    );
  }

  return {
    customerId: flutterwaveCustomerId,
    response: virtualAccountResponse,
    account: virtualAccount,
  };
}

/*
 * MAIN PAYMENT INITIALIZATION
 */

export async function POST(request: NextRequest) {
  let paymentOrderId: string | null = null;
  let paymentReference: string | null = null;

  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonError('Please sign in to continue.', 401);
    }

    if (!user.email) {
      return jsonError(
        'Your account needs a verified email address before payment.',
        400
      );
    }

    const body = await request.json();

    if (!isObject(body)) {
      return jsonError('Invalid payment request.');
    }

    const input = body as unknown as InitializeInput;

    if (
      input.currency !== 'NGN' &&
      input.currency !== 'XOF'
    ) {
      return jsonError('Unsupported payment currency.');
    }

    const product = getProductPrice(input);

    if (
      !Number.isFinite(product.amount) ||
      product.amount <= 0
    ) {
      return jsonError('Invalid payment amount.');
    }

    if (
      product.productType === 'cash_vault' ||
      product.productType === 'capacity_upgrade'
    ) {
      const { data: planData, error: planError } =
        await supabaseAdmin.rpc('current_plan_for_user', {
          p_user_id: user.id,
        });

      if (planError || typeof planData !== 'string') {
        console.error('Cash Vault purchase plan lookup failed:', planError);
        return jsonError(
          'Unable to verify your Cash Vault plan. Please try again.',
          500,
        );
      }

      const requestedQuantity = input.quantity ?? 1;

      if (
        product.productType === 'cash_vault' &&
        planData === 'retail_starter'
      ) {
        const [
          vaultsResult,
          entitlementsResult,
          redemptionsResult,
          pendingOrdersResult,
        ] = await Promise.all([
          supabaseAdmin
            .from('cash_vaults')
            .select('id')
            .eq('user_id', user.id),
          supabaseAdmin
            .from('user_entitlements')
            .select('id, quantity, expires_at')
            .eq('user_id', user.id)
            .eq('entitlement_key', 'additional_cash_vaults'),
          supabaseAdmin
            .from('cash_vault_entitlement_redemptions')
            .select('entitlement_id, quantity')
            .eq('user_id', user.id)
            .eq('entitlement_key', 'additional_cash_vaults'),
          supabaseAdmin
            .from('payment_orders')
            .select('metadata, expires_at')
            .eq('user_id', user.id)
            .eq('product_type', 'cash_vault')
            .in('status', ['pending', 'succeeded'])
            .is('fulfilled_at', null),
        ]);

        const purchaseLookupError =
          vaultsResult.error ||
          entitlementsResult.error ||
          redemptionsResult.error ||
          pendingOrdersResult.error;

        if (purchaseLookupError) {
          console.error(
            'Cash Vault purchase limit lookup failed:',
            purchaseLookupError,
          );
          return jsonError(
            'Unable to verify your Cash Vault purchase limit. Please try again.',
            500,
          );
        }

        const redemptionsByEntitlement = new Map<string, number>();
        for (const redemption of redemptionsResult.data ?? []) {
          redemptionsByEntitlement.set(
            redemption.entitlement_id,
            (redemptionsByEntitlement.get(redemption.entitlement_id) ?? 0) +
              Number(redemption.quantity),
          );
        }

        const now = Date.now();
        const unusedVaultEntitlements = (
          entitlementsResult.data ?? []
        ).reduce((total, entitlement) => {
          if (
            entitlement.expires_at &&
            new Date(entitlement.expires_at).getTime() <= now
          ) {
            return total;
          }
          return (
            total +
            Math.max(
              Number(entitlement.quantity) -
                (redemptionsByEntitlement.get(entitlement.id) ?? 0),
              0,
            )
          );
        }, 0);

        const pendingVaultQuantity = (
          pendingOrdersResult.data ?? []
        ).reduce((total, order) => {
          if (order.expires_at && new Date(order.expires_at).getTime() <= now) {
            return total;
          }
          const metadata = isObject(order.metadata) ? order.metadata : {};
          const quantity = Number(metadata.quantity ?? 1);
          return total + (Number.isInteger(quantity) && quantity > 0 ? quantity : 1);
        }, 0);

        if (
          (vaultsResult.data?.length ?? 0) +
            unusedVaultEntitlements +
            pendingVaultQuantity +
            requestedQuantity >
          3
        ) {
          return jsonError(
            'Retail Starter supports up to three Cash Vaults. Upgrade your plan to purchase more.',
            409,
          );
        }
      }

      if (product.productType === 'capacity_upgrade') {
        if (planData === 'borderless_pro') {
          return jsonError(
            'Borderless Pro already includes unlimited Cash Vault capacity.',
            409,
          );
        }
        if (planData !== 'retail_starter') {
          return jsonError(
            'Growing Merchant includes 500,000 units per vault. New capacity add-ons are available on Retail Starter.',
            409,
          );
        }
        if (!input.cashVaultId || !isValidUuid(input.cashVaultId)) {
          return jsonError('Choose a Cash Vault for the capacity upgrade.');
        }

        const [
          vaultResult,
          entitlementsResult,
          redemptionsResult,
          pendingOrdersResult,
        ] = await Promise.all([
          supabaseAdmin
            .from('cash_vaults')
            .select('id')
            .eq('id', input.cashVaultId)
            .eq('user_id', user.id)
            .maybeSingle(),
          supabaseAdmin
            .from('user_entitlements')
            .select('id, quantity, expires_at, metadata')
            .eq('user_id', user.id)
            .eq('entitlement_key', 'cash_vault_capacity_units'),
          supabaseAdmin
            .from('cash_vault_entitlement_redemptions')
            .select('entitlement_id, quantity, cash_vault_id')
            .eq('user_id', user.id)
            .eq('entitlement_key', 'cash_vault_capacity_units'),
          supabaseAdmin
            .from('payment_orders')
            .select('metadata, expires_at')
            .eq('user_id', user.id)
            .eq('product_type', 'capacity_upgrade')
            .in('status', ['pending', 'succeeded'])
            .is('fulfilled_at', null),
        ]);

        const capacityLookupError =
          vaultResult.error ||
          entitlementsResult.error ||
          redemptionsResult.error ||
          pendingOrdersResult.error;

        if (capacityLookupError) {
          console.error(
            'Cash Vault capacity purchase lookup failed:',
            capacityLookupError,
          );
          return jsonError(
            'Unable to verify the available capacity for this vault.',
            500,
          );
        }

        if (!vaultResult.data) {
          return jsonError(
            'Cash Vault not found for this capacity upgrade.',
            404,
          );
        }

        const redemptionsByEntitlement = new Map<string, number>();
        let appliedCapacity = 0;
        for (const redemption of redemptionsResult.data ?? []) {
          const quantity = Number(redemption.quantity);
          redemptionsByEntitlement.set(
            redemption.entitlement_id,
            (redemptionsByEntitlement.get(redemption.entitlement_id) ?? 0) +
              quantity,
          );
          if (redemption.cash_vault_id === input.cashVaultId) {
            appliedCapacity += quantity;
          }
        }

        const now = Date.now();
        const unusedCapacity = (entitlementsResult.data ?? []).reduce(
          (total, entitlement) => {
            if (
              entitlement.expires_at &&
              new Date(entitlement.expires_at).getTime() <= now
            ) {
              return total;
            }
            const metadata = isObject(entitlement.metadata)
              ? entitlement.metadata
              : {};
            const targetVaultId = metadata.cash_vault_id;
            if (
              typeof targetVaultId === 'string' &&
              targetVaultId !== input.cashVaultId
            ) {
              return total;
            }
            return (
              total +
              Math.max(
                Number(entitlement.quantity) -
                  (redemptionsByEntitlement.get(entitlement.id) ?? 0),
                0,
              )
            );
          },
          0,
        );

        const pendingCapacity = (pendingOrdersResult.data ?? []).reduce(
          (total, order) => {
            if (
              order.expires_at &&
              new Date(order.expires_at).getTime() <= now
            ) {
              return total;
            }
            const metadata = isObject(order.metadata) ? order.metadata : {};
            const targetVaultId = metadata.cash_vault_id;
            if (
              typeof targetVaultId === 'string' &&
              targetVaultId !== input.cashVaultId
            ) {
              return total;
            }
            const quantity = Number(metadata.quantity ?? 1);
            return (
              total +
              (Number.isInteger(quantity) && quantity > 0 ? quantity : 1) *
                CAPACITY_INCREMENT
            );
          },
          0,
        );

        if (
          100_000 +
            appliedCapacity +
            unusedCapacity +
            pendingCapacity +
            requestedQuantity * CAPACITY_INCREMENT >
          300_000
        ) {
          return jsonError(
            'Retail Starter Cash Vaults can hold up to 300,000 units, including purchased capacity.',
            409,
          );
        }
      }
    }

    /*
     * RECEIPT OWNERSHIP VALIDATION
     *
     * A user can only purchase watermark removal
     * for their own completed sales transaction.
     */

    if (product.productType === 'receipt_export') {
      const receiptTransactionId =
        input.receiptTransactionId!.trim();

      const { data: receiptTransaction, error: receiptError } =
        await supabaseAdmin
          .from('transactions')
          .select('id')
          .eq('id', receiptTransactionId)
          .eq('user_id', user.id)
          .eq('type', 'income')
          .eq('category', 'Sales')
          .maybeSingle();

      if (receiptError) {
        console.error(
          'Receipt ownership validation failed:',
          receiptError
        );

        return jsonError(
          'Unable to validate this receipt. Please try again.',
          500
        );
      }

      if (!receiptTransaction) {
        return jsonError(
          'This receipt could not be found in your sales records.',
          404
        );
      }

      /*
       * Prevent a second purchase for a receipt
       * that already has watermark removal.
       */

      const { data: existingEntitlement, error: entitlementError } =
        await supabaseAdmin
          .from('user_entitlements')
          .select('id')
          .eq('user_id', user.id)
          .eq('entitlement_key', 'receipt_watermark_removal')
          .contains('metadata', {
            receiptTransactionId,
          })
          .limit(1)
          .maybeSingle();

      if (entitlementError) {
        console.error(
          'Receipt entitlement lookup failed:',
          entitlementError
        );

        return jsonError(
          'Unable to check this receipt. Please try again.',
          500
        );
      }

      if (existingEntitlement) {
        return jsonError(
          'Watermark removal has already been purchased for this receipt.',
          409
        );
      }

      /*
       * Check whether the user already has an active
       * paid subscription that includes watermark-free exports.
       */

      let hasWatermarkFreeReceipts: boolean;
      try {
        hasWatermarkFreeReceipts = await hasPlanFeatureForUser(
          user.id,
          'watermark_free_receipts',
        );
      } catch (subscriptionError) {
        console.error(
          'Receipt plan lookup failed:',
          subscriptionError
        );

        return jsonError(
          'Unable to check your subscription. Please try again.',
          500
        );
      }

      if (hasWatermarkFreeReceipts) {
        return jsonError(
          'Your current subscription already includes watermark-free receipt exports.',
          409
        );
      }
    }

    const customer = validateCustomer(
      input.customer,
      user.email
    );

    const paymentMethod = validatePaymentMethod(
      input.paymentMethod,
      product.currency
    );

    const datePart = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Lagos',
      year: '2-digit',
      month: '2-digit',
      day: '2-digit',
    })
      .format(new Date())
      .split('/')
      .reverse()
      .join('');

    const randomPart = crypto.randomUUID()
      .replace(/-/g, '')
      .slice(-5)
      .toUpperCase();

    const reference = `MTR-${datePart}-${randomPart}`;

    paymentReference = reference;

    const idempotencyKey = crypto.randomUUID();
    const traceId = crypto.randomUUID();

    const expiresAt = new Date(
      Date.now() + VIRTUAL_ACCOUNT_EXPIRY_SECONDS * 1000
    ).toISOString();

    const appUrl = process.env.NEXT_PUBLIC_APP_URL;

    if (!appUrl) {
      throw new Error(
        'NEXT_PUBLIC_APP_URL is not configured.'
      );
    }

    const redirectUrl = new URL(
      '/dashboard/billing/payment-result',
      appUrl
    );

    redirectUrl.searchParams.set('reference', reference);

    /*
     * CREATE MONIETAR PAYMENT ORDER
     *
     * The order remains pending until payment is verified.
     */

    const { data: paymentOrder, error: insertError } =
      await supabaseAdmin
        .from('payment_orders')
        .insert({
          user_id: user.id,
          reference,
          provider: 'flutterwave',
          product_type: product.productType,
          product_code: product.productCode,
          amount: product.amount,
          currency: product.currency,
          status: 'pending',
          metadata: {
            ...product.metadata,
            description: product.description,
            payment_method: paymentMethod.type,
            initiated_at: new Date().toISOString(),
          },
          expires_at: expiresAt,
        })
        .select('id, reference, amount, currency')
        .single();

    if (insertError || !paymentOrder) {
      console.error(
        'Payment order creation failed:',
        insertError
      );

      return jsonError(
        'Unable to create your payment order. Please try again.',
        500
      );
    }

    paymentOrderId = paymentOrder.id;

    /*
     * BANK TRANSFER FLOW
     */

    if (paymentMethod.type === 'bank_transfer') {
      const accountName = 'Monietar';

      const {
        customerId,
        response: virtualAccountResponse,
        account: virtualAccount,
      } = await createFlutterwaveVirtualAccount({
        customer,
        reference,
        amount: product.amount,
        narration: accountName,
        idempotencyKey,
        traceId,
      });

      const accountExpiry =
        virtualAccount.account_expiration_datetime ||
        expiresAt;

      const paymentInstruction =
        virtualAccount.note ||
        'Transfer the exact amount to the bank account below before the account expires.';

      const resolvedAccountName =
        (isNonEmptyString(virtualAccount.account_name)
          ? virtualAccount.account_name.trim()
          : null) ||
        (isNonEmptyString(virtualAccount.narration)
          ? virtualAccount.narration.trim()
          : null) ||
        accountName;

      const bankTransfer: BankTransferDetails = {
        account_number: virtualAccount.account_number!,
        account_bank_name: virtualAccount.account_bank_name!,
        account_name: resolvedAccountName,
        account_expiration_datetime: accountExpiry,
        note: virtualAccount.note || null,
        customer_reference:
          virtualAccount.customer_reference || null,
        reference,
        currency: 'NGN',
        amount: product.amount,
      };

      const { error: updateError } = await supabaseAdmin
        .from('payment_orders')
        .update({
          provider_response: {
            customer_id: customerId,
            virtual_account: virtualAccountResponse,
            payment_flow: 'virtual_account',
            bank_transfer: bankTransfer,
          },
          expires_at: accountExpiry,
        })
        .eq('id', paymentOrder.id)
        .eq('user_id', user.id);

      if (updateError) {
        console.error(
          'Unable to save Flutterwave virtual account:',
          updateError
        );

        return NextResponse.json(
          {
            success: false,
            message:
              'Your transfer account was generated, but we could not save its details. Contact support with your payment reference.',
            reference,
            paymentOrderId: paymentOrder.id,
          },
          { status: 502 }
        );
      }

      console.log('BANK TRANSFER ACCOUNT GENERATED:', {
        reference,
        bankName: bankTransfer.account_bank_name,
        accountNumberPresent: Boolean(
          bankTransfer.account_number
        ),
        accountNamePresent: Boolean(
          bankTransfer.account_name
        ),
        accountName: bankTransfer.account_name,
        amount: product.amount,
      });

      return NextResponse.json({
        success: true,
        message: 'Bank transfer account generated.',
        nextStep: 'bank_transfer',

        payment: {
          id: paymentOrder.id,
          reference,
          amount: product.amount,
          currency: 'NGN',
          productType: product.productType,
          productCode: product.productCode,
          status: 'pending',

          nextStep: 'bank_transfer',

          nextAction: {
            type: 'bank_transfer',
            paymentInstruction,
            bankTransfer,
            expiresAt: accountExpiry,
          },

          providerChargeId: null,
          redirectUrl: null,

          paymentInstruction,
          bankTransfer,

          additionalFields: [],
          expiresAt: accountExpiry,
        },
      });
    }

    /*
     * CARD PAYMENT FLOW
     *
     * Card payments continue through V4 direct-charges.
     */

    const flutterwaveResponse = await flutterwaveRequest<{
      status?: string;
      message?: string;
      data?: {
        id?: string;
        status?: string;
        reference?: string;
        amount?: number;
        currency?: string;
        next_action?: {
          type?: string;
          redirect_url?: {
            url?: string;
          };
          payment_instruction?: {
            note?: string;
          };
          requires_bank_transfer?: {
            account_number?: string;
            account_bank_name?: string;
            account_expiration_datetime?: string;
            note?: string;
          };
          requires_additional_fields?: {
            fields?: string[];
          };
        };
      };
    }>(
      '/orchestration/direct-charges',
      {
        method: 'POST',
        headers: {
          'X-Trace-Id': `${traceId}-card`,
        },
        body: JSON.stringify({
          amount: product.amount,
          currency: product.currency,
          reference,
          customer,
          payment_method: paymentMethod,
          redirect_url: redirectUrl.toString(),
          meta: {
            monietar_user_id: user.id,
            monietar_payment_order_id: paymentOrder.id,
            product_type: product.productType,
            product_code: product.productCode,
          },
        }),
      },
      idempotencyKey
    );

    const charge = flutterwaveResponse.data;

    if (!charge?.id) {
      console.error(
        'Flutterwave card charge response:',
        flutterwaveResponse
      );

      throw new Error(
        'Flutterwave did not return a valid charge identifier.'
      );
    }

    const { error: updateError } = await supabaseAdmin
      .from('payment_orders')
      .update({
        provider_charge_id: charge.id,
        provider_response: flutterwaveResponse,
      })
      .eq('id', paymentOrder.id)
      .eq('user_id', user.id);

    if (updateError) {
      console.error(
        'Unable to save Flutterwave charge:',
        updateError
      );

      return NextResponse.json(
        {
          success: false,
          message:
            'Your payment was initiated, but we could not finish preparing the payment screen. Please contact support with your payment reference.',
          reference,
          paymentOrderId: paymentOrder.id,
        },
        { status: 502 }
      );
    }

    const cardNextAction = charge.next_action || null;

    return NextResponse.json({
      success: true,
      message: 'Card payment initiated.',
      nextStep: 'card_payment',

      payment: {
        id: paymentOrder.id,
        reference,
        amount: product.amount,
        currency: product.currency,
        productType: product.productType,
        productCode: product.productCode,
        status: charge.status || 'pending',

        nextStep: 'card_payment',
        nextAction: cardNextAction,

        providerChargeId: charge.id,

        redirectUrl:
          cardNextAction?.redirect_url?.url || null,

        paymentInstruction:
          cardNextAction?.payment_instruction?.note || null,

        bankTransfer:
          cardNextAction?.requires_bank_transfer || null,

        additionalFields:
          cardNextAction?.requires_additional_fields?.fields || [],

        expiresAt,
      },
    });
  } catch (error) {
    console.error('Payment initialization error:', error);

    /*
     * Do not automatically mark the order failed.
     * Flutterwave may have accepted a request before a timeout.
     */

    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : 'Unable to initialize payment.',
        ...(paymentOrderId ? { paymentOrderId } : {}),
        ...(paymentReference ? { reference: paymentReference } : {}),
      },
      { status: 500 }
    );
  }
}
