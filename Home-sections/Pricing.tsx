
'use client';

import { motion } from 'framer-motion';
import PlanVisual from './PlanVisual';
import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  Check,
  ArrowUpRight,
  Wallet,
  Layers3,
  X,
  Loader2,
  Copy,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  ShieldCheck,
  CreditCard,
  LockKeyhole,
  ArrowLeft,
  Clock3,
  Building2,
} from 'lucide-react';

type Currency = 'NGN' | 'XOF';
type BillingPeriod = 'monthly' | 'yearly';
type PlanKey = 'free' | 'pro' | 'premium';
type PaymentMethod = 'bank_transfer' | 'card';
type AuthorizationType = 'pin' | 'otp' | null;

type Plan = {
  name: string;
  description: string;
  price: Record<Currency, number>;
  yearlyPrice: Record<Currency, number>;
  originalPrice: Record<Currency, number> | null;
  features: string[];
  cta: string;
  popular: boolean;
  discounted: boolean;
  url: string;
  comingSoon?: boolean;
};

type CustomerDetails = {
  firstName: string;
  lastName: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  countryCode: string;
  phone: string;
};

type CardDetails = {
  number: string;
  expiryMonth: string;
  expiryYear: string;
  cvv: string;
};

type EncryptedCardDetails = {
  nonce: string;
  encrypted_card_number: string;
  encrypted_expiry_month: string;
  encrypted_expiry_year: string;
  encrypted_cvv: string;
};

type EncryptedPin = {
  nonce: string;
  encrypted_pin: string;
};

type CheckoutResult = {
  reference: string;
  amount: number;
  currency: Currency;
  status: string;
  redirectUrl?: string | null;
  paymentInstruction?: unknown;
  bankTransfer?: unknown;
  additionalFields?: unknown;
  nextAction?: unknown;
  expiresAt?: string | null;
  message?: string;
  failureReason?: string;
  processorResponse?: string;
};

type PaymentApiResponse = {
  success?: boolean;
  message?: string;
  error?: string;
  payment?: Record<string, unknown>;
  reference?: string;
  paymentReference?: string;
  amount?: number;
  currency?: string;
  status?: string;
  redirectUrl?: string | null;
  paymentInstruction?: unknown;
  bankTransfer?: unknown;
  additionalFields?: unknown;
  nextAction?: unknown;
  expiresAt?: string | null;
  processorResponse?: unknown;
  processor_response?: unknown;
  gatewayResponse?: unknown;
  gateway_response?: unknown;
  providerMessage?: unknown;
  provider_message?: unknown;
};

const plans: Record<PlanKey, Plan> = {
  free: {
    name: 'Retail Starter',
    description:
      'The essential Monietar experience for everyday merchants who want to move beyond notebooks and start understanding their money.',
    price: { NGN: 0, XOF: 0 },
    yearlyPrice: { NGN: 0, XOF: 0 },
    originalPrice: null,
    features: [
      'Unlimited bank statement imports (PDF/CSV)',
      'Unlimited manual bookkeeping entries',
      'Basic Profit & Loss (P&L) dashboard views',
      '1 included Cash Vault with 100,000 units of capacity',
      'Up to 3 Cash Vaults total with paid add-ons',
      'Increase a vault up to 300,000 units through PAYG',
      'Basic local product catalog & sales summaries',
      'Stock tracking, automatic stock reduction, and in-app low-stock warnings',
      'Standard customer care email support',
    ],
    cta: 'Join Waitlist',
    popular: false,
    discounted: false,
    url: '#waitlist-section',
  },

  pro: {
    name: 'Growing Merchant',
    description:
      'For established merchants who need greater operating capacity, team support, and a clearer view of a growing business.',
    price: { NGN: 3500, XOF: 2800 },
    yearlyPrice: { NGN: 35000, XOF: 28000 },
    originalPrice: { NGN: 7000, XOF: 5600 },
    features: [
      'Everything in Retail Starter, plus:',
      '2 included Cash Vaults with 500,000 units of capacity each',
      'Additional Cash Vaults available through PAYG',
      'Team access for shop assistants to help manage daily business activity, even when you are away',
      'Owner end-of-day business summary delivered in-app at a time you choose',
      'Live, instant Profit & Loss (P&L) dashboard views',
      'Low-stock alerts by email',
      'Restock suggestions using recent sales and available stock',
      'Fast- and slow-moving stock rankings for rolling 7- or 30-day periods',
      'Deeper cash-flow visibility for daily operations',
      '5 CSV transaction exports per Monday–Sunday week',
      'Priority email & developer team chat support',
    ],
    cta: 'Lock In 50% Discount',
    popular: true,
    discounted: true,
    url: '#waitlist-section',
  },

  premium: {
    name: 'Borderless Pro',
    description:
      'For merchants operating across regions who need deeper financial visibility, multi-currency tracking, and intelligent reporting.',
    price: { NGN: 15000, XOF: 8500 },
    yearlyPrice: { NGN: 150000, XOF: 85000 },
    originalPrice: { NGN: 30000, XOF: 17000 },
    features: [
      'Everything in Growing Merchant, plus:',
      '3 included Cash Vaults with unlimited capacity each',
      'Additional Cash Vaults available through PAYG',
      'Unlimited monthly transactions across all channels',
      'Dual-Currency Ledger Engine (Naira ⇄ CFA Franc)',
      'NGN ⇄ CFA currency tracking with parallel-market reference rates',
      'Unlimited CSV transaction exports',
      'Custom AI Accounting Chatbot assistance',
      'Weekly AI Voice Report Card summaries (Pidgin or English)',
      'Dedicated account priority channels',
    ],
    cta: 'Coming Soon',
    popular: false,
    discounted: true,
    url: '#waitlist-section',
    comingSoon: true,
  },
};

const initialCustomer: CustomerDetails = {
  firstName: '',
  lastName: '',
  address: '',
  city: '',
  state: '',
  postalCode: '',
  country: 'NG',
  countryCode: '234',
  phone: '',
};

const initialCard: CardDetails = {
  number: '',
  expiryMonth: '',
  expiryYear: '',
  cvv: '',
};

function formatMoney(amount: number, currency: Currency) {
  if (currency === 'NGN') {
    return `₦${amount.toLocaleString('en-NG')}`;
  }

  return `${amount.toLocaleString('en-US')} CFA`;
}

function getPrice(
  plan: Plan,
  currency: Currency,
  billingPeriod: BillingPeriod
) {
  const amount =
    billingPeriod === 'yearly'
      ? plan.yearlyPrice[currency]
      : plan.price[currency];

  const originalAmount = plan.originalPrice
    ? billingPeriod === 'yearly'
      ? plan.originalPrice[currency] * 10
      : plan.originalPrice[currency]
    : null;

  return {
    amount,
    originalAmount,
    symbol: currency === 'NGN' ? '₦' : '',
    suffix: currency === 'XOF' ? ' CFA' : '',
    period: billingPeriod === 'yearly' ? '/year' : '/month',
  };
}

function getValue(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value);
  }

  return '';
}

function getObjectValue(value: unknown, key: string): unknown {
  if (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value)
  ) {
    return (value as Record<string, unknown>)[key];
  }

  return undefined;
}

function getFirstValue(...values: unknown[]): unknown {
  return values.find(
    (value) => value !== undefined && value !== null
  );
}

function isCurrency(value: unknown): value is Currency {
  return value === 'NGN' || value === 'XOF';
}

function getPaymentObject(
  result: PaymentApiResponse
): Record<string, unknown> {
  return result.payment &&
    typeof result.payment === 'object'
    ? result.payment
    : (result as unknown as Record<string, unknown>);
}

/**
 * Converts provider error objects into readable text without
 * discarding the original processor response.
 */
function getProviderResponseText(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value).trim();
  }

  if (Array.isArray(value)) {
    return value
      .map((item) => getProviderResponseText(item))
      .filter(Boolean)
      .join('; ');
  }

  if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>;

    const preferred = getFirstValue(
      object.processor_response,
      object.processorResponse,
      object.gateway_response,
      object.gatewayResponse,
      object.message,
      object.description,
      object.response_message,
      object.responseMessage,
      object.reason,
      object.error
    );

    if (preferred !== undefined) {
      return getProviderResponseText(preferred);
    }

    return Object.entries(object)
      .map(([key, entry]) => {
        const text = getProviderResponseText(entry);
        return text ? `${key}: ${text}` : '';
      })
      .filter(Boolean)
      .join('; ');
  }

  return '';
}

/**
 * Extracts the most specific processor response available.
 * This is kept separate from the friendly UI explanation.
 */
function getProcessorResponse(
  result: PaymentApiResponse
): string | undefined {
  const payment = getPaymentObject(result);

  const rawResponse = getFirstValue(
    getObjectValue(payment, 'processorResponse'),
    getObjectValue(payment, 'processor_response'),
    getObjectValue(payment, 'gatewayResponse'),
    getObjectValue(payment, 'gateway_response'),
    getObjectValue(payment, 'providerMessage'),
    getObjectValue(payment, 'provider_message'),
    result.processorResponse,
    result.processor_response,
    result.gatewayResponse,
    result.gateway_response,
    result.providerMessage,
    result.provider_message
  );

  const responseText = getProviderResponseText(rawResponse);

  return responseText || undefined;
}

function normalizeCheckoutResponse(
  result: PaymentApiResponse,
  fallbackAmount: number,
  fallbackCurrency: Currency
): CheckoutResult {
  const payment = getPaymentObject(result);

  const nextAction = getFirstValue(
    getObjectValue(payment, 'nextAction'),
    getObjectValue(payment, 'next_action')
  );

  const reference = getValue(
    getFirstValue(
      getObjectValue(payment, 'reference'),
      getObjectValue(payment, 'paymentReference'),
      getObjectValue(payment, 'payment_reference'),
      result.reference,
      result.paymentReference
    )
  );

  if (!reference) {
    throw new Error(
      'Payment was initialized, but no payment reference was returned. Please contact support before attempting another payment.'
    );
  }

  const rawAmount = getFirstValue(
    getObjectValue(payment, 'amount'),
    result.amount,
    fallbackAmount
  );

  const amount = Number(rawAmount);

  const rawCurrency = getFirstValue(
    getObjectValue(payment, 'currency'),
    result.currency,
    fallbackCurrency
  );

  const currency = isCurrency(rawCurrency)
    ? rawCurrency
    : fallbackCurrency;

  const redirectUrl = getValue(
    getFirstValue(
      getObjectValue(payment, 'redirectUrl'),
      getObjectValue(payment, 'redirect_url'),
      getObjectValue(nextAction, 'redirect_url'),
      getObjectValue(nextAction, 'redirectUrl')
    )
  );

  const processorResponse = getProcessorResponse(result);

  return {
    reference,
    amount: Number.isFinite(amount) ? amount : fallbackAmount,
    currency,
    status:
      getValue(getObjectValue(payment, 'status')) ||
      result.status ||
      'pending',
    redirectUrl: redirectUrl || null,

    paymentInstruction: getFirstValue(
      getObjectValue(payment, 'paymentInstruction'),
      getObjectValue(payment, 'payment_instruction'),
      getObjectValue(nextAction, 'payment_instruction'),
      getObjectValue(nextAction, 'paymentInstruction')
    ),

    bankTransfer: getFirstValue(
      getObjectValue(payment, 'bankTransfer'),
      getObjectValue(payment, 'bank_transfer'),
      getObjectValue(nextAction, 'bank_transfer'),
      getObjectValue(nextAction, 'bankTransfer')
    ),

    additionalFields: getFirstValue(
      getObjectValue(payment, 'additionalFields'),
      getObjectValue(payment, 'additional_fields'),
      getObjectValue(nextAction, 'additional_fields'),
      getObjectValue(nextAction, 'additionalFields')
    ),

    nextAction,

    expiresAt:
      getValue(
        getFirstValue(
          getObjectValue(payment, 'expiresAt'),
          getObjectValue(payment, 'expires_at'),
          result.expiresAt
        )
      ) || null,

    message:
      getValue(
        getFirstValue(
          getObjectValue(payment, 'message'),
          result.message
        )
      ) || undefined,

    processorResponse,

    failureReason:
      processorResponse ||
      getValue(
        getFirstValue(
          getObjectValue(payment, 'failureReason'),
          getObjectValue(payment, 'failure_reason')
        )
      ) ||
      undefined,
  };
}

function getAuthorizationType(
  payment: CheckoutResult | null
): AuthorizationType {
  if (!payment?.nextAction) return null;

  const type = getValue(
    getFirstValue(
      getObjectValue(payment.nextAction, 'type'),
      getObjectValue(payment.nextAction, 'action')
    )
  ).toLowerCase();

  if (type.includes('pin')) return 'pin';
  if (type.includes('otp')) return 'otp';

  return null;
}

function getBankTransferDetails(
  payment: CheckoutResult | null
): unknown {
  if (!payment) return null;

  const direct = payment.bankTransfer;

  if (direct) {
    const nestedData = getObjectValue(direct, 'data');

    if (
      getObjectValue(direct, 'account_number') ||
      getObjectValue(direct, 'accountNumber')
    ) {
      return direct;
    }

    if (nestedData) return nestedData;

    return direct;
  }

  const nextAction = payment.nextAction;

  const nested = getFirstValue(
    getObjectValue(nextAction, 'bank_transfer'),
    getObjectValue(nextAction, 'bankTransfer')
  );

  if (!nested) return null;

  return getObjectValue(nested, 'data') || nested;
}

function getPaymentInstruction(
  payment: CheckoutResult | null
): unknown {
  if (!payment) return null;

  return payment.paymentInstruction;
}

function getPaymentExpiry(
  payment: CheckoutResult | null
): string | null {
  if (!payment) return null;

  const expiry = getFirstValue(
    payment.expiresAt,
    getObjectValue(payment.nextAction, 'expires_at'),
    getObjectValue(payment.nextAction, 'expiresAt')
  );

  return getValue(expiry) || null;
}

function getRedirectUrl(
  payment: CheckoutResult | null
): string | null {
  if (!payment) return null;

  const redirect = getFirstValue(
    payment.redirectUrl,
    getObjectValue(payment.nextAction, 'redirect_url'),
    getObjectValue(payment.nextAction, 'redirectUrl')
  );

  if (typeof redirect === 'string') return redirect;

  return getValue(getObjectValue(redirect, 'url')) || null;
}

function isFailedPayment(status: string): boolean {
  return [
    'failed',
    'declined',
    'cancelled',
    'canceled',
    'voided',
    'expired',
    'reversed',
  ].includes(status.toLowerCase());
}

function isSuccessfulPayment(status: string): boolean {
  return [
    'successful',
    'succeeded',
    'success',
    'completed',
  ].includes(status.toLowerCase());
}

function getFriendlyPaymentError(message: string): string {
  const normalized = message.toLowerCase();

  if (normalized.includes('insufficient')) {
    return 'Your card has insufficient funds. Please use another card or payment method.';
  }

  if (
    normalized.includes('incorrect pin') ||
    normalized.includes('invalid pin')
  ) {
    return 'The PIN you entered is incorrect. Please check it and try again.';
  }

  if (
    normalized.includes('incorrect otp') ||
    normalized.includes('invalid otp')
  ) {
    return 'The verification code is incorrect or has expired. Please try again.';
  }

  if (
    normalized.includes('expired card') ||
    normalized.includes('card expired')
  ) {
    return 'This card has expired. Please use a valid card.';
  }

  if (normalized.includes('invalid card')) {
    return 'The card details could not be validated. Please check them and try again.';
  }

  if (
    normalized.includes('issuer') ||
    normalized.includes('declined')
  ) {
    return 'Your card issuer declined this payment. Try another card or contact your bank.';
  }

  if (normalized.includes('restricted')) {
    return 'This card is restricted from making this transaction. Please contact your bank or use another card.';
  }

  if (normalized.includes('fraud')) {
    return 'The payment provider could not approve this transaction. Please contact your bank or try another payment method.';
  }

  return message;
}

/**
 * Keeps the processor's exact response visible while also
 * providing a user-friendly explanation.
 */
function buildAuthorizationError(
  result: PaymentApiResponse
): string {
  const processorResponse = getProcessorResponse(result);

  const generalMessage =
    getValue(
      getFirstValue(
        result.message,
        result.error,
        getObjectValue(result.payment, 'message'),
        getObjectValue(result.payment, 'error')
      )
    ) || 'Unable to authorize this payment. Please try again.';

  const exactMessage = processorResponse || generalMessage;
  const friendlyMessage = getFriendlyPaymentError(exactMessage);

  if (
    friendlyMessage.toLowerCase() ===
    exactMessage.toLowerCase()
  ) {
    return exactMessage;
  }

  return `${exactMessage} ${friendlyMessage}`;
}

function generateNonce(): string {
  const chars =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

  const random = new Uint8Array(12);
  crypto.getRandomValues(random);

  return Array.from(random)
    .map((value) => chars[value % chars.length])
    .join('');
}

/**
 * Produces a definite ArrayBuffer rather than an
 * ArrayBufferLike-backed Uint8Array.
 *
 * This avoids TypeScript BufferSource incompatibilities
 * with newer TypeScript typed-array definitions.
 */
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

async function getFlutterwaveEncryptionKey(): Promise<CryptoKey> {
  const encodedKey =
    process.env.NEXT_PUBLIC_FLUTTERWAVE_ENCRYPTION_KEY;

  if (!encodedKey) {
    throw new Error(
      'Card payments are not configured. Please use bank transfer or contact support.'
    );
  }

  if (!crypto?.subtle) {
    throw new Error(
      'Your browser does not support secure card encryption. Please use a supported browser.'
    );
  }

  let rawKey: Uint8Array;

  try {
    const binary = atob(encodedKey);
    rawKey = Uint8Array.from(binary, (char) =>
      char.charCodeAt(0)
    );
  } catch {
    throw new Error(
      'The card encryption configuration is invalid.'
    );
  }

  if (rawKey.length !== 32) {
    throw new Error(
      'The card encryption key must decode to exactly 32 bytes.'
    );
  }

  return crypto.subtle.importKey(
    'raw',
    toArrayBuffer(rawKey),
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );
}

async function encryptField(
  value: string,
  key: CryptoKey,
  nonce: string
): Promise<string> {
  const encoder = new TextEncoder();

  const iv = toArrayBuffer(encoder.encode(nonce));
  const data = toArrayBuffer(encoder.encode(value));

  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
    },
    key,
    data
  );

  const bytes = new Uint8Array(encrypted);

  let binary = '';

  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });

  return btoa(binary);
}

async function encryptCardDetails(
  card: CardDetails
): Promise<EncryptedCardDetails> {
  const nonce = generateNonce();
  const key = await getFlutterwaveEncryptionKey();

  const cardNumber = card.number.replace(/\D/g, '');
  const expiryMonth = card.expiryMonth.padStart(2, '0');
  const expiryYear = card.expiryYear.slice(-2);

  const [
    encryptedCardNumber,
    encryptedExpiryMonth,
    encryptedExpiryYear,
    encryptedCvv,
  ] = await Promise.all([
    encryptField(cardNumber, key, nonce),
    encryptField(expiryMonth, key, nonce),
    encryptField(expiryYear, key, nonce),
    encryptField(card.cvv, key, nonce),
  ]);

  return {
    nonce,
    encrypted_card_number: encryptedCardNumber,
    encrypted_expiry_month: encryptedExpiryMonth,
    encrypted_expiry_year: encryptedExpiryYear,
    encrypted_cvv: encryptedCvv,
  };
}

async function encryptPin(pin: string): Promise<EncryptedPin> {
  const nonce = generateNonce();
  const key = await getFlutterwaveEncryptionKey();

  return {
    nonce,
    encrypted_pin: await encryptField(pin, key, nonce),
  };
}

function renderTransferDetails(value: unknown): ReactNode {
  if (value === null || value === undefined) {
    return null;
  }

  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return (
      <p className="whitespace-pre-wrap break-words text-sm leading-6 text-gray-600">
        {String(value)}
      </p>
    );
  }

  if (Array.isArray(value)) {
    return (
      <div className="space-y-3">
        {value.map((item, index) => (
          <div
            key={index}
            className="border border-gray-200 p-3"
          >
            {renderTransferDetails(item)}
          </div>
        ))}
      </div>
    );
  }

  if (typeof value === 'object') {
    const entries = Object.entries(
      value as Record<string, unknown>
    ).filter(
      ([, entry]) =>
        entry !== null && entry !== undefined
    );

    return (
      <div className="space-y-3">
        {entries.map(([key, entry]) => (
          <div key={key}>
            {typeof entry === 'object' ? (
              <>
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                  {key.replace(/_/g, ' ')}
                </p>

                {renderTransferDetails(entry)}
              </>
            ) : (
              <div className="flex items-start justify-between gap-4 border-b border-gray-100 pb-2 last:border-0">
                <span className="text-xs capitalize text-gray-500">
                  {key.replace(/_/g, ' ')}
                </span>

                <span className="break-all text-right text-sm font-medium text-gray-900">
                  {String(entry)}
                </span>
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  return null;
}

export default function Pricing() {
  const [currency, setCurrency] = useState<Currency>('NGN');

  const [billingPeriod, setBillingPeriod] =
    useState<BillingPeriod>('monthly');

  const [selectedPlan, setSelectedPlan] =
    useState<PlanKey | null>(null);

  const [customer, setCustomer] =
    useState<CustomerDetails>(initialCustomer);

  const [card, setCard] = useState<CardDetails>(initialCard);

  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>('bank_transfer');

  const [pin, setPin] = useState('');
  const [otp, setOtp] = useState('');

  const [submitting, setSubmitting] = useState(false);

  const [checkoutError, setCheckoutError] = useState('');

  const [checkoutResult, setCheckoutResult] =
    useState<CheckoutResult | null>(null);

  const [copied, setCopied] = useState(false);

  const [authorizationLoading, setAuthorizationLoading] =
    useState(false);

  const [authorizationError, setAuthorizationError] =
    useState('');

  const selectedPlanDetails = selectedPlan
    ? plans[selectedPlan]
    : null;

  const selectedPrice = selectedPlanDetails
    ? getPrice(
        selectedPlanDetails,
        currency,
        billingPeriod
      )
    : null;

  const authorizationType =
    getAuthorizationType(checkoutResult);

  const updateCustomer = (
    field: keyof CustomerDetails,
    value: string
  ) => {
    setCustomer((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const updateCard = (
    field: keyof CardDetails,
    value: string
  ) => {
    setCard((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const openCheckout = (planKey: PlanKey) => {
    if (planKey === 'free') {
      window.location.href = '#waitlist-section';
      return;
    }

    if (plans[planKey].comingSoon) return;

    setSelectedPlan(planKey);
    setCustomer(initialCustomer);
    setCard(initialCard);
    setPaymentMethod(currency === 'NGN' ? 'bank_transfer' : 'card');
    setPin('');
    setOtp('');
    setCheckoutError('');
    setAuthorizationError('');
    setCheckoutResult(null);
    setCopied(false);
  };

  const closeCheckout = () => {
    if (submitting || authorizationLoading) return;

    setSelectedPlan(null);
    setCheckoutError('');
    setAuthorizationError('');
    setCheckoutResult(null);
    setCard(initialCard);
    setPin('');
    setOtp('');
    setCopied(false);
  };

  const validateCustomer = (): string | null => {
    const requiredFields: Array<keyof CustomerDetails> = [
      'firstName',
      'lastName',
      'address',
      'city',
      'state',
      'country',
      'countryCode',
      'phone',
    ];

    const missingField = requiredFields.some(
      (field) => !customer[field].trim()
    );

    if (missingField) {
      return 'Please complete all required billing details before continuing.';
    }

    if (!/^[A-Za-z]{2}$/.test(customer.country.trim())) {
      return 'Enter a valid two-letter country code, such as NG.';
    }

    if (!/^\d{1,3}$/.test(customer.countryCode.trim())) {
      return 'Enter a valid phone country code, without the plus sign.';
    }

    if (!/^\d{7,10}$/.test(customer.phone.trim())) {
      return 'Enter a valid phone number using 7–10 digits, without the country code.';
    }

    return null;
  };

  const validateCard = (): string | null => {
    const number = card.number.replace(/\D/g, '');
    const month = Number(card.expiryMonth);
    const year = Number(
      card.expiryYear.length === 2
        ? `20${card.expiryYear}`
        : card.expiryYear
    );

    if (!/^\d{13,19}$/.test(number)) {
      return 'Enter a valid card number.';
    }

    if (
      !/^\d{1,2}$/.test(card.expiryMonth) ||
      month < 1 ||
      month > 12
    ) {
      return 'Enter a valid card expiry month.';
    }

    if (!/^\d{2,4}$/.test(card.expiryYear)) {
      return 'Enter a valid card expiry year.';
    }

    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;

    if (
      year < currentYear ||
      (year === currentYear && month < currentMonth)
    ) {
      return 'This card has expired. Please use a valid card.';
    }

    if (year > currentYear + 20) {
      return 'Enter a valid card expiry year.';
    }

    if (!/^\d{3,4}$/.test(card.cvv)) {
      return 'Enter a valid CVV.';
    }

    return null;
  };

  const initializeCheckout = async () => {
    if (
      !selectedPlan ||
      selectedPlan === 'free' ||
      !selectedPrice
    ) {
      return;
    }

    if (submitting) return;

    setCheckoutError('');
    setAuthorizationError('');
    setCheckoutResult(null);

    if (paymentMethod === 'bank_transfer' && currency !== 'NGN') {
      setCheckoutError(
        'XOF bank transfer is not available through the current integration. Please select card payment or switch to NGN.'
      );
      return;
    }

    const customerError = validateCustomer();

    if (customerError) {
      setCheckoutError(customerError);
      return;
    }

    if (paymentMethod === 'card') {
      const cardError = validateCard();

      if (cardError) {
        setCheckoutError(cardError);
        return;
      }
    }

    setSubmitting(true);

    try {
      const productCode =
        selectedPlan === 'pro'
          ? 'growing_merchant'
          : 'borderless_pro';

      let paymentMethodPayload:
        | { type: 'bank_transfer' }
        | {
            type: 'card';
            card: EncryptedCardDetails;
          };

      if (paymentMethod === 'card') {
        const encryptedCard =
          await encryptCardDetails(card);

        paymentMethodPayload = {
          type: 'card',
          card: encryptedCard,
        };
      } else {
        paymentMethodPayload = {
          type: 'bank_transfer',
        };
      }

      const response = await fetch(
        '/api/payments/initialize',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            productType: 'subscription',
            productCode,
            currency,
            billingCycle: billingPeriod,

            customer: {
              name: {
                first: customer.firstName.trim(),
                last: customer.lastName.trim(),
              },

              address: {
                line1: customer.address.trim(),
                city: customer.city.trim(),
                state: customer.state.trim(),
                postal_code: customer.postalCode.trim() || '',
                country: customer.country.trim().toUpperCase(),
              },

              phone: {
                country_code: customer.countryCode.trim(),
                number: customer.phone.trim(),
              },
            },

            paymentMethod: paymentMethodPayload,
          }),
          cache: 'no-store',
        }
      );

      const result =
        (await response.json()) as PaymentApiResponse;

      if (!response.ok || !result.success) {
        if (result.payment) {
          try {
            const partialPayment = normalizeCheckoutResponse(
              result,
              selectedPrice.amount,
              currency
            );

            setCheckoutResult(partialPayment);
          } catch {
            // A response without a usable reference cannot be
            // used as a payment result.
          }
        }

        throw new Error(
          getProcessorResponse(result) ||
            result.message ||
            result.error ||
            'Unable to initialize your payment.'
        );
      }

      const checkout = normalizeCheckoutResponse(
        result,
        selectedPrice.amount,
        currency
      );

      setCheckoutResult(checkout);

      const redirectUrl = getRedirectUrl(checkout);
      const requiresAuthorization =
        getAuthorizationType(checkout);

      if (redirectUrl && !requiresAuthorization) {
        window.location.assign(redirectUrl);
      }
    } catch (error) {
      console.error(
        'Monietar checkout initialization failed:',
        error
      );

      setCheckoutError(
        error instanceof Error
          ? getFriendlyPaymentError(error.message)
          : 'Unable to start checkout. Please try again.'
      );
    } finally {
      setSubmitting(false);

      // Clear card fields after submission. Never retain sensitive
      // card data in component state after the request.
      setCard(initialCard);
    }
  };

  const handleAuthorization = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!checkoutResult?.reference || !authorizationType) {
      return;
    }

    if (authorizationLoading) return;

    setAuthorizationError('');

    let authorization:
      | {
          type: 'pin';
          pin: EncryptedPin;
        }
      | {
          type: 'otp';
          otp: { code: string };
        };

    try {
      if (authorizationType === 'pin') {
        if (!/^\d{4,6}$/.test(pin)) {
          setAuthorizationError(
            'Enter a valid 4–6 digit card PIN.'
          );
          return;
        }

        const encryptedPin = await encryptPin(pin);

        authorization = {
          type: 'pin',
          pin: encryptedPin,
        };
      } else {
        if (!/^\d{4,8}$/.test(otp)) {
          setAuthorizationError(
            'Enter the verification code sent by your bank.'
          );
          return;
        }

        authorization = {
          type: 'otp',
          otp: { code: otp },
        };
      }

      setAuthorizationLoading(true);

      const response = await fetch(
        '/api/payments/authorize',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            reference: checkoutResult.reference,
            authorization,
          }),
          cache: 'no-store',
        }
      );

      const result =
        (await response.json()) as PaymentApiResponse;

      if (!response.ok || !result.success) {
        /*
         * Do not overwrite checkoutResult.status here.
         *
         * A rejected PIN/OTP is an authorization-attempt failure.
         * It does not necessarily mean the underlying payment has
         * reached a terminal failed state.
         */
        setAuthorizationError(
          buildAuthorizationError(result)
        );

        return;
      }

      if (result.payment) {
        const updatedPayment = normalizeCheckoutResponse(
          result,
          checkoutResult.amount,
          checkoutResult.currency
        );

        setCheckoutResult({
          ...checkoutResult,
          ...updatedPayment,
        });

        const redirectUrl = getRedirectUrl(updatedPayment);

        if (
          redirectUrl &&
          !getAuthorizationType(updatedPayment)
        ) {
          window.location.assign(redirectUrl);
        }
      }

      setPin('');
      setOtp('');
    } catch (error) {
      setAuthorizationError(
        error instanceof Error
          ? getFriendlyPaymentError(error.message)
          : 'Unable to authorize this payment. Please try again.'
      );
    } finally {
      setAuthorizationLoading(false);
    }
  };

  const copyValue = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);

      window.setTimeout(() => {
        setCopied(false);
      }, 2500);
    } catch {
      setCheckoutError(
        'Unable to copy this value. Please copy it manually.'
      );
    }
  };

  const copyReference = async () => {
    if (!checkoutResult?.reference) return;
    await copyValue(checkoutResult.reference);
  };

  const bankTransferDetails =
    getBankTransferDetails(checkoutResult);

  const paymentInstruction =
    getPaymentInstruction(checkoutResult);

  // The provider instruction is intentionally unknown; expose a boolean
  // guard so JSX never evaluates an unknown value as a ReactNode.
  const hasPaymentInstruction =
    paymentInstruction !== null &&
    paymentInstruction !== undefined &&
    paymentInstruction !== '';

  const paymentExpiry =
    getPaymentExpiry(checkoutResult);

  const paymentFailed =
    checkoutResult
      ? isFailedPayment(checkoutResult.status)
      : false;

  const paymentSuccessful =
    checkoutResult
      ? isSuccessfulPayment(checkoutResult.status)
      : false;

  const paymentStatusLabel = checkoutResult
    ? checkoutResult.status
        .replace(/[_-]/g, ' ')
        .replace(/\b\w/g, (character) => character.toUpperCase())
    : 'Awaiting payment';

  const customerStatusMessage = paymentFailed
    ? checkoutResult?.failureReason ||
      checkoutResult?.processorResponse ||
      checkoutResult?.message ||
      'This payment could not be completed. Please try another payment method.'
    : paymentSuccessful
      ? 'Your payment has been received. Subscription activation will be completed after successful server-side verification and fulfilment.'
      : authorizationType
        ? 'Your bank requires additional verification before this payment can be completed.'
        : 'Your payment request has been created. Follow the instructions below to complete your payment.';

  const transferAccountNumber = getValue(
    getFirstValue(
      getObjectValue(bankTransferDetails, 'account_number'),
      getObjectValue(bankTransferDetails, 'accountNumber')
    )
  );

  const transferBankName = getValue(
    getFirstValue(
      getObjectValue(bankTransferDetails, 'bank_name'),
      getObjectValue(bankTransferDetails, 'bankName'),
      getObjectValue(bankTransferDetails, 'bank')
    )
  );

  const transferAccountName = getValue(
    getFirstValue(
      getObjectValue(bankTransferDetails, 'account_name'),
      getObjectValue(bankTransferDetails, 'accountName')
    )
  );

  const hasTransferAccount =
    Boolean(transferAccountNumber && transferBankName);

  const transferAccountBankName = getValue(
    getFirstValue(
      getObjectValue(bankTransferDetails, 'account_bank_name'),
      transferBankName
    )
  );

  const transferCustomerReference = getValue(
    getFirstValue(
      getObjectValue(bankTransferDetails, 'customer_reference'),
      getObjectValue(bankTransferDetails, 'customerReference')
    )
  );

  const transferReference = getValue(
    getFirstValue(
      getObjectValue(bankTransferDetails, 'reference'),
      getObjectValue(bankTransferDetails, 'transfer_reference'),
      getObjectValue(bankTransferDetails, 'transferReference')
    )
  );

  return (
    <>
      <section
        id="pricing"
        className="bg-[#f1f1f1] px-4 py-16 sm:px-6 md:py-20 lg:px-8"
      >
        <div className="mx-auto max-w-7xl">
          {/* Header */}
          <motion.div
            className="pt-6"
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
          >
            <div className="mb-3 flex items-center gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-gray-500">
                Pricing
              </span>
            </div>

            <div className="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
              <h2 className="max-w-3xl text-3xl font-semibold tracking-[-0.04em] text-gray-950 sm:text-4xl md:text-5xl lg:text-6xl">
                Financial intelligence that
                <span className="text-emerald-900">
                  {' '}grows with you.
                </span>
              </h2>

              <p className="max-w-sm text-sm leading-6 text-gray-500 md:text-right">
                Start with the core Monietar experience and expand your
                capacity, team support, and financial intelligence as your
                business grows.
              </p>
            </div>
          </motion.div>

          {/* Controls */}
          <motion.div
            className="mt-10 flex flex-wrap items-center justify-between gap-4 border-y border-gray-300 py-4"
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.15 }}
          >
            <div className="flex items-center gap-1">
              <span className="mr-3 text-[10px] font-semibold uppercase tracking-[0.15em] text-gray-400">
                Billing
              </span>

              <button
                type="button"
                onClick={() => setBillingPeriod('monthly')}
                className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                  billingPeriod === 'monthly'
                    ? 'bg-emerald-900 text-white'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                Monthly
              </button>

              <button
                type="button"
                onClick={() => setBillingPeriod('yearly')}
                className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                  billingPeriod === 'yearly'
                    ? 'bg-emerald-900 text-white'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                Yearly
              </button>

              <span className="ml-2 text-[10px] font-medium text-emerald-900">
                Save 17%
              </span>
            </div>

            <div className="flex items-center gap-1">
              <span className="mr-3 text-[10px] font-semibold uppercase tracking-[0.15em] text-gray-400">
                Currency
              </span>

              <button
                type="button"
                onClick={() => setCurrency('NGN')}
                className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                  currency === 'NGN'
                    ? 'bg-emerald-900 text-white'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                ₦ NGN
              </button>

              <button
                type="button"
                onClick={() => setCurrency('XOF')}
                className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                  currency === 'XOF'
                    ? 'bg-emerald-900 text-white'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                CFA XOF
              </button>
            </div>
          </motion.div>

          {/* Pricing Grid */}
          <div className="mt-10 grid grid-cols-1 border-t border-gray-300 lg:grid-cols-3">
            {(Object.entries(plans) as [PlanKey, Plan][]).map(
              ([key, plan], index) => {
                const price = getPrice(
                  plan,
                  currency,
                  billingPeriod
                );

                return (
                  <motion.div
                    key={key}
                    className={`flex h-full flex-col border-b border-gray-300 py-8 lg:min-h-[650px] lg:border-r lg:px-7 lg:py-9 ${
                      index === 2 ? 'lg:border-r-0' : ''
                    } ${plan.popular ? 'bg-white/40' : ''}`}
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{
                      duration: 0.55,
                      delay: index * 0.08,
                    }}
                  >
                    <div className="flex items-start justify-between">
                      <span className="font-mono text-[10px] tracking-widest text-gray-400">
                        0{index + 1}
                      </span>

                      {plan.comingSoon ? (
                        <span className="bg-gray-100 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.15em] text-gray-600">
                          Coming Soon
                        </span>
                      ) : plan.popular ? (
                        <span className="text-[9px] font-semibold uppercase tracking-[0.15em] text-emerald-900">
                          Most Popular
                        </span>
                      ) : null}

                      {!plan.comingSoon && plan.discounted && !plan.popular && (
                        <span className="text-[9px] font-semibold uppercase tracking-[0.15em] text-emerald-900">
                          50% Waitlist
                        </span>
                      )}
                    </div>

                    <div className="mt-8">
                      <h3 className="text-2xl font-semibold tracking-[-0.025em] text-gray-950">
                        {plan.name}
                      </h3>

                      <p className="mt-3 max-w-sm text-sm leading-6 text-gray-500">
                        {plan.description}
                      </p>
                    </div>

                    <div className="mt-8 border-y border-gray-200 py-6">
                      {!plan.comingSoon &&
                        price.originalAmount !== null &&
                        price.originalAmount > 0 && (
                          <span className="block text-sm text-gray-400 line-through">
                            {price.symbol}
                            {price.originalAmount.toLocaleString()}
                            {price.suffix}
                          </span>
                        )}

                      <div className="mt-1 flex items-baseline">
                        <span className="text-4xl font-semibold tracking-[-0.04em] text-gray-950">
                          {price.symbol}
                          {price.amount.toLocaleString()}
                          {price.suffix}
                        </span>

                        <span className="ml-2 text-xs text-gray-400">
                          {price.period}
                        </span>
                      </div>

                      {!plan.comingSoon &&
                        billingPeriod === 'yearly' &&
                        price.amount > 0 && (
                          <p className="mt-2 text-[10px] uppercase tracking-[0.12em] text-emerald-900">
                            Includes 2 months free
                          </p>
                        )}

                      {key === 'free' && (
                        <p className="mt-2 text-[10px] uppercase tracking-[0.12em] text-gray-400">
                          No credit card required
                        </p>
                      )}
                    </div>

                    <PlanVisual plan={key} />

                    <ul className="mt-7 flex-1 space-y-3">
                      {plan.features.map((feature, featureIndex) => (
                        <motion.li
                          key={featureIndex}
                          className="flex items-start gap-3"
                          initial={{ opacity: 0, x: -8 }}
                          whileInView={{ opacity: 1, x: 0 }}
                          viewport={{ once: true }}
                          transition={{
                            duration: 0.35,
                            delay: featureIndex * 0.03,
                          }}
                        >
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-900" />

                          <span className="text-xs leading-5 text-gray-600">
                            {feature}
                          </span>
                        </motion.li>
                      ))}
                    </ul>

                    <motion.button
                      type="button"
                      disabled={plan.comingSoon}
                      onClick={() => openCheckout(key)}
                      whileHover={plan.comingSoon ? undefined : { x: 3 }}
                      className={`mt-8 flex w-full items-center justify-between border-t pt-4 text-left text-xs font-semibold uppercase tracking-[0.12em] transition-colors ${
                        plan.comingSoon
                          ? 'cursor-not-allowed border-gray-200 text-gray-400'
                          : plan.popular
                            ? 'cursor-pointer border-emerald-900 text-emerald-900'
                            : 'cursor-pointer border-gray-300 text-gray-600 hover:border-emerald-900 hover:text-emerald-900'
                      }`}
                    >
                      <span>{plan.cta}</span>
                      {plan.comingSoon ? (
                        <Clock3 className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      )}
                    </motion.button>
                  </motion.div>
                );
              }
            )}
          </div>

          {/* Cash Vault PAYG */}
          <motion.div
            className="mt-16 border-y border-gray-300 py-10"
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.55 }}
          >
            <div className="mb-8 max-w-2xl">
              <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-900">
                Flexible Cash Vaults
              </span>

              <h3 className="mt-3 text-2xl font-semibold tracking-[-0.035em] text-gray-950 sm:text-3xl">
                More room for your money.{' '}
                <span className="text-emerald-900">
                  Only pay for what you need.
                </span>
              </h3>

              <p className="mt-3 text-sm leading-6 text-gray-500">
                Retail Starter includes one Cash Vault and allows up to three
                total with paid add-ons. Growing Merchant includes two
                500,000-unit vaults, and Borderless Pro includes three
                unlimited-capacity vaults. Additional vaults are available
                separately.
              </p>
            </div>

            <div className="grid gap-0 border-y border-gray-200 md:grid-cols-2">
              <div className="flex gap-5 border-b border-gray-200 py-7 md:border-b-0 md:border-r md:pr-8">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center bg-white">
                  <Wallet className="h-5 w-5 text-emerald-900" />
                </div>

                <div>
                  <p className="text-sm font-semibold text-gray-950">
                    Additional Cash Vault
                  </p>

                  <p className="mt-1 text-xs leading-5 text-gray-500">
                    Create another independent physical cash location to
                    organise your business funds.
                  </p>

                  <div className="mt-4 flex items-baseline gap-2">
                    <span className="text-2xl font-semibold tracking-tight text-gray-950">
                      ₦500
                    </span>
                    <span className="text-xs text-gray-400">
                      per additional vault
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex gap-5 py-7 md:pl-8">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center bg-white">
                  <Layers3 className="h-5 w-5 text-emerald-900" />
                </div>

                <div>
                  <p className="text-sm font-semibold text-gray-950">
                    Cash Vault Capacity Upgrade
                  </p>

                  <p className="mt-1 text-xs leading-5 text-gray-500">
                    Retail Starter users can increase a vault from 100,000 up to
                    300,000 units in additional blocks of 10,000 units.
                  </p>

                  <div className="mt-4 flex items-baseline gap-2">
                    <span className="text-2xl font-semibold tracking-tight text-gray-950">
                      ₦10
                    </span>
                    <span className="text-xs text-gray-400">
                      per additional 10,000 units
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-7 grid gap-px bg-gray-200 sm:grid-cols-3">
              <div className="bg-white/70 p-5">
                <p className="text-[9px] font-semibold uppercase tracking-[0.15em] text-gray-400">
                  Retail Starter
                </p>

                <p className="mt-3 text-2xl font-semibold tracking-tight text-gray-950">
                  100,000
                </p>

                <p className="mt-1 text-xs text-gray-500">
                  Units per vault · up to 3 total
                </p>
              </div>

              <div className="bg-white/70 p-5">
                <p className="text-[9px] font-semibold uppercase tracking-[0.15em] text-emerald-900">
                  Growing Merchant
                </p>

                <p className="mt-3 text-2xl font-semibold tracking-tight text-gray-950">
                  500,000
                </p>

                <p className="mt-1 text-xs text-gray-500">
                  Units per vault · 2 included
                </p>
              </div>

              <div className="bg-white/70 p-5">
                <p className="text-[9px] font-semibold uppercase tracking-[0.15em] text-gray-400">
                  Borderless Pro
                </p>

                <p className="mt-3 text-2xl font-semibold tracking-tight text-emerald-900">
                  Unlimited
                </p>

                <p className="mt-1 text-xs text-gray-500">
                  Capacity per vault · 3 included
                </p>
              </div>
            </div>

            <div className="mt-7 flex flex-col gap-5 bg-white/60 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-400">
                  Starter capacity upgrade examples
                </p>

                <p className="mt-2 text-sm text-gray-700">
                  Add capacity in flexible increments whenever your business
                  needs more room.
                </p>
              </div>

              <div className="flex flex-wrap gap-x-6 gap-y-3">
                <div>
                  <p className="text-xs text-gray-400">+10,000 capacity</p>
                  <p className="mt-1 text-sm font-semibold text-gray-950">
                    ₦10
                  </p>
                </div>

                <div>
                  <p className="text-xs text-gray-400">+50,000 capacity</p>
                  <p className="mt-1 text-sm font-semibold text-gray-950">
                    ₦50
                  </p>
                </div>

                <div>
                  <p className="text-xs text-gray-400">+100,000 capacity</p>
                  <p className="mt-1 text-sm font-semibold text-gray-950">
                    ₦100
                  </p>
                </div>
              </div>
            </div>

            <p className="mt-5 text-[10px] leading-5 text-gray-400">
              PAYG charges are separate from subscription fees and are
              denominated in Nigerian Naira. Capacity is measured in each
              vault's selected currency. Retail Starter capacity upgrades stop
              at 300,000 units per vault; Growing Merchant and Borderless Pro
              receive their listed capacity with the subscription.
            </p>
          </motion.div>

          {/* Plan Progression */}
          <motion.div
            className="mt-10 grid border-y border-gray-300 md:grid-cols-3"
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
          >
            <div className="border-b border-gray-300 px-5 py-5 md:border-b-0 md:border-r md:px-6">
              <span className="text-[9px] font-semibold uppercase tracking-[0.15em] text-gray-400">
                Start
              </span>

              <p className="mt-2 text-sm font-medium text-gray-900">
                Experience Monietar
              </p>

              <p className="mt-1 text-xs leading-5 text-gray-500">
                Record your income and expenses, import bank statements, and get
                a clearer picture of where your business money goes.
              </p>
            </div>

            <div className="border-b border-gray-300 px-5 py-5 md:border-b-0 md:border-r md:px-6">
              <span className="text-[9px] font-semibold uppercase tracking-[0.15em] text-emerald-900">
                Grow
              </span>

              <p className="mt-2 text-sm font-medium text-gray-900">
                Take better control of your business
              </p>

              <p className="mt-1 text-xs leading-5 text-gray-500">
                Bring your team into daily operations, keep track of stock, and
                get a clearer view of your profits and cash flow as your business
                grows.
              </p>
            </div>

            <div className="px-5 py-5 md:px-6">
              <span className="text-[9px] font-semibold uppercase tracking-[0.15em] text-gray-400">
                Expand
              </span>

              <p className="mt-2 text-sm font-medium text-gray-900">
                Go borderless
              </p>

              <p className="mt-1 text-xs leading-5 text-gray-500">
                Manage multi-currency activity, financial reporting, and
                cross-region business intelligence.
              </p>
            </div>
          </motion.div>

          {/* Infrastructure Note */}
          <motion.div
            className="mt-8 flex flex-col gap-4 border-t border-gray-300 pt-6 md:flex-row md:items-center md:justify-between"
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
          >
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <span className="text-[10px] uppercase tracking-[0.12em] text-gray-400">
                Read-only security
              </span>

              <span className="text-[10px] uppercase tracking-[0.12em] text-gray-400">
                No transaction manipulation
              </span>

              <span className="text-[10px] uppercase tracking-[0.12em] text-gray-400">
                Offline transaction syncing
              </span>
            </div>

            <p className="text-[10px] leading-5 text-gray-400 md:text-right">
              * Subscriptions are processed in local currency.
              {currency === 'XOF' &&
                ' Current corridor reference rate: 1 XOF ≈ 2.61 NGN.'}
            </p>
          </motion.div>
        </div>
      </section>

      {selectedPlan !== null && (
         <div
           className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-gray-950/60 px-4 py-6 backdrop-blur-sm"
           role="dialog"
           aria-modal="true"
           aria-labelledby="checkout-title"
         >
           <div className="relative my-auto w-full max-w-2xl bg-white">
             <div className="flex items-start justify-between border-b border-gray-200 px-6 py-5 sm:px-8">
               <div>
                 <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-900">
                   Monietar checkout
                 </span>
 
                 <h2
                   id="checkout-title"
                   className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-gray-950"
                 >
                   {checkoutResult
                     ? authorizationType
                       ? 'Verify your card'
                       : paymentFailed
                         ? 'Payment status'
                         : 'Payment instructions'
                     : 'Complete your details'}
                 </h2>
 
                 <p className="mt-1 text-xs leading-5 text-gray-500">
                   {plans[selectedPlan].name} ·{' '}
                   {billingPeriod === 'monthly'
                     ? 'Monthly billing'
                     : 'Yearly billing'}
                 </p>
               </div>
 
               <button
                 type="button"
                 onClick={closeCheckout}
                 disabled={submitting || authorizationLoading}
                 aria-label="Close checkout"
                 className="flex h-9 w-9 items-center justify-center text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 disabled:opacity-40"
               >
                 <X className="h-5 w-5" />
               </button>
             </div>
 
             <div className="max-h-[75vh] overflow-y-auto px-6 py-6 sm:px-8">
               {checkoutResult ? (
                 <div>
                   {/* Customer-facing payment status */}
                   <div
                     className={`flex items-start gap-3 border p-4 ${
                       paymentFailed
                         ? 'border-red-200 bg-red-50'
                         : paymentSuccessful
                           ? 'border-emerald-900/15 bg-emerald-900/[0.035]'
                           : 'border-amber-200 bg-amber-50'
                     }`}
                   >
                     {paymentFailed ? (
                       <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
                     ) : paymentSuccessful ? (
                       <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-900" />
                     ) : (
                       <Clock3 className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                     )}
 
                     <div>
                       <p
                         className={`text-sm font-semibold ${
                           paymentFailed
                             ? 'text-red-900'
                             : paymentSuccessful
                               ? 'text-emerald-900'
                               : 'text-amber-900'
                         }`}
                       >
                         {paymentStatusLabel}
                       </p>
 
                       <p className="mt-1 text-xs leading-5 text-gray-700">
                         {paymentFailed
                           ? customerStatusMessage
                           : paymentSuccessful
                             ? customerStatusMessage
                             : authorizationType
                               ? customerStatusMessage
                               : customerStatusMessage}
                       </p>
                     </div>
                   </div>
 
                   {checkoutResult.reference && (
                     <div className="mt-6 border border-gray-200 p-4">
                       <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-gray-400">
                         Payment reference
                       </p>
 
                       <div className="mt-2 flex items-center justify-between gap-3">
                         <code className="break-all text-sm font-semibold text-gray-950">
                           {checkoutResult.reference}
                         </code>
 
                         <button
                           type="button"
                           onClick={copyReference}
                           className="flex shrink-0 items-center gap-2 text-xs font-medium text-emerald-900 hover:text-emerald-700"
                         >
                           <Copy className="h-3.5 w-3.5" />
                           {copied
                             ? 'Copied'
                             : 'Copy'}
                         </button>
                       </div>
                     </div>
                   )}
 
                   {checkoutResult.amount !== undefined && (
                     <div className="mt-4 flex items-center justify-between border-b border-gray-200 py-4">
                       <span className="text-xs text-gray-500">
                         Payment amount
                       </span>
 
                       <span className="text-lg font-semibold text-gray-950">
                         {checkoutResult.currency === 'NGN' ? '₦' : ''}
                         {Number(checkoutResult.amount).toLocaleString()}
                         {checkoutResult.currency === 'XOF' ? ' XOF' : ''}
                       </span>
                     </div>
                   )}
 
                   {/* Card PIN / OTP authorization */}
                   {paymentMethod === 'card' &&
                     authorizationType &&
                     !paymentFailed && (
                       <div className="mt-6 border border-emerald-900/20 p-5">
                         <div className="flex items-center gap-3">
                           <LockKeyhole className="h-5 w-5 text-emerald-900" />
 
                           <div>
                             <h3 className="text-sm font-semibold text-gray-950">
                               {authorizationType === 'pin'
                                 ? 'Enter your card PIN'
                                 : 'Enter your bank verification code'}
                             </h3>
 
                             <p className="mt-1 text-xs leading-5 text-gray-500">
                               {authorizationType === 'pin'
                                 ? 'Your bank requires your card PIN to approve this payment. Enter the PIN associated with the card you are using.'
                                 : 'Your bank has sent a one-time password (OTP) to the mobile number registered with your bank card. Enter that code below to approve this payment.'}
                             </p>
                           </div>
                         </div>
 
                         <form
                           onSubmit={handleAuthorization}
                           className="mt-5 space-y-4"
                         >
                           {authorizationType === 'pin' ? (
                             <label className="block">
                               <span className="mb-1.5 block text-xs font-medium text-gray-700">
                                 Card PIN
                               </span>
 
                               <input
                                 type="password"
                                 inputMode="numeric"
                                 autoComplete="off"
                                 maxLength={6}
                                 required
                                 value={pin}
                                 onChange={(event) =>
                                   setPin(
                                     event.target.value.replace(/\D/g, '')
                                   )
                                 }
                                 placeholder="Enter your 4–6 digit card PIN"
                                 className="w-full border border-gray-300 px-4 py-3 text-sm tracking-[0.2em] outline-none transition focus:border-emerald-900"
                               />
 
                               <span className="mt-2 block text-[10px] leading-5 text-gray-400">
                                 Enter your card PIN, not your Monietar
                                 password or mobile banking app password.
                               </span>
                             </label>
                           ) : (
                             <label className="block">
                               <span className="mb-1.5 block text-xs font-medium text-gray-700">
                                 One-time password (OTP)
                               </span>
 
                               <input
                                 type="text"
                                 inputMode="numeric"
                                 autoComplete="one-time-code"
                                 maxLength={8}
                                 required
                                 value={otp}
                                 onChange={(event) =>
                                   setOtp(
                                     event.target.value.replace(/\D/g, '')
                                   )
                                 }
                                 placeholder="Enter the OTP sent by your bank"
                                 className="w-full border border-gray-300 px-4 py-3 text-sm tracking-[0.2em] outline-none transition focus:border-emerald-900"
                               />
 
                               <span className="mt-2 block text-[10px] leading-5 text-gray-400">
                                 Check SMS messages on the phone number
                                 registered with your bank card. The code
                                 may expire, so use the latest OTP received.
                               </span>
                             </label>
                           )}
 
                           {authorizationError && (
                             <div
                               role="alert"
                               className="border border-red-200 bg-red-50 px-4 py-3 text-xs leading-5 text-red-700"
                             >
                               {authorizationError}
                             </div>
                           )}
 
                           <button
                             type="submit"
                             disabled={
                               authorizationLoading ||
                               (authorizationType === 'pin' &&
                                 !/^\d{4,6}$/.test(pin)) ||
                               (authorizationType === 'otp' &&
                                 !/^\d{4,8}$/.test(otp))
                             }
                             className="flex w-full items-center justify-center gap-2 bg-emerald-900 px-5 py-4 text-xs font-semibold uppercase tracking-[0.14em] text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                           >
                             {authorizationLoading ? (
                               <>
                                 <Loader2 className="h-4 w-4 animate-spin" />
                                 Verifying your payment...
                               </>
                             ) : (
                               <>
                                 Confirm and continue
                                 <ArrowUpRight className="h-4 w-4" />
                               </>
                             )}
                           </button>
 
                           <p className="text-[10px] leading-5 text-gray-400">
                             Your authorization details are encrypted and
                             submitted securely for payment processing.
                             Monietar does not save your card PIN or OTP.
                           </p>
                         </form>
                       </div>
                     )}
 
                   {/* Failed card payment guidance */}
                   {paymentMethod === 'card' && paymentFailed && (
                     <div className="mt-6 border border-red-200 bg-red-50 p-5">
                       <h3 className="text-sm font-semibold text-red-900">
                         What can you do next?
                       </h3>
 
                       <ul className="mt-3 space-y-2 text-xs leading-5 text-red-800">
                         <li>
                           • Check that your card details are correct.
                         </li>
                         <li>
                           • Make sure your account has enough funds.
                         </li>
                         <li>
                           • Contact your bank if your card was declined.
                         </li>
                         <li>
                           • You can restart checkout using another card or
                           an available payment method.
                         </li>
                       </ul>
 
                       <p className="mt-4 text-[10px] leading-5 text-red-700">
                         Your subscription has not been activated because this
                         payment was unsuccessful. If your account was debited,
                         contact your bank and share the payment reference
                         above with Monietar support.
                       </p>
                     </div>
                   )}
 
                   {/* Bank transfer instructions */}
                   {paymentMethod === 'bank_transfer' &&
                     hasTransferAccount &&
                     !paymentFailed && (
                       <div className="mt-6 border border-emerald-900/20">
                         <div className="border-b border-emerald-900/15 bg-emerald-900/[0.035] px-4 py-4">
                           <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-emerald-900">
                             Bank transfer
                           </p>
 
                           <h3 className="mt-1 text-base font-semibold text-gray-950">
                             Transfer to this account
                           </h3>
 
                           <p className="mt-1 text-xs leading-5 text-gray-500">
                             Use the account details below to complete your
                             payment.
                           </p>
                         </div>
 
                         <div className="space-y-5 p-4">
                           <div>
                             <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-gray-400">
                               Bank name
                             </p>
 
                             <p className="mt-1 text-sm font-semibold text-gray-950">
                               {transferAccountBankName}
                             </p>
                           </div>
 
                           <div className="border-y border-gray-200 py-4">
                             <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-gray-400">
                               Account number
                             </p>
 
                             <div className="mt-2 flex items-center justify-between gap-3">
                               <p className="break-all font-mono text-2xl font-bold tracking-[0.06em] text-gray-950">
                                 {transferAccountNumber}
                               </p>
 
                               <button
                                 type="button"
                                 onClick={() =>
                                   copyValue(transferAccountNumber)
                                 }
                                 className="flex shrink-0 items-center gap-2 text-xs font-semibold text-emerald-900 hover:text-emerald-700"
                               >
                                 <Copy className="h-4 w-4" />
                                 {copied
                                   ? 'Copied'
                                   : 'Copy'}
                               </button>
                             </div>
                           </div>
 
                           {transferAccountName && (
                             <div>
                               <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-gray-400">
                                 Account name
                               </p>
 
                               <p className="mt-1 text-sm font-semibold text-gray-950">
                                 {transferAccountName}
                               </p>
                             </div>
                           )}
 
                           {transferCustomerReference && (
                             <div>
                               <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-gray-400">
                                 Customer reference
                               </p>
 
                               <p className="mt-1 break-all font-mono text-sm font-semibold text-gray-950">
                                 {transferCustomerReference}
                               </p>
                             </div>
                           )}
 
                           {transferReference && (
                             <div>
                               <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-gray-400">
                                 Transfer reference
                               </p>
 
                               <p className="mt-1 break-all font-mono text-sm font-semibold text-gray-950">
                                 {transferReference}
                               </p>
                             </div>
                           )}
                         </div>
                       </div>
                     )}
 
                   {paymentMethod === 'bank_transfer' &&
                     !hasTransferAccount &&
                     !paymentFailed &&
                     !paymentSuccessful && (
                       <div className="mt-6 border border-amber-200 bg-amber-50 p-4">
                         <p className="text-xs font-semibold text-amber-900">
                           Bank account details are not available yet
                         </p>
 
                         <p className="mt-2 text-xs leading-5 text-amber-800">
                           We have received your payment request, but the
                           account number and bank name were not returned.
                           Do not make a transfer until the actual account
                           details are available. Keep your payment reference
                           for support.
                         </p>
                       </div>
                     )}
 
                   {/* Card status when no additional authorization is required */}
                   {paymentMethod === 'card' &&
                     !authorizationType &&
                     !paymentFailed && (
                       <div
                         className={`mt-6 border p-4 ${
                           paymentSuccessful
                             ? 'border-emerald-900/15 bg-emerald-900/[0.035]'
                             : 'border-gray-200 bg-gray-50'
                         }`}
                       >
                         <div className="flex items-start gap-3">
                           {paymentSuccessful ? (
                             <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-900" />
                           ) : (
                             <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-emerald-900" />
                           )}
 
                           <div>
                             <p className="text-xs font-semibold text-gray-900">
                               {paymentSuccessful
                                 ? 'Payment verified'
                                 : 'Awaiting payment confirmation'}
                             </p>
 
                             <p className="mt-2 text-xs leading-5 text-gray-600">
                               {customerStatusMessage}
                             </p>
                           </div>
                         </div>
                       </div>
                     )}
 
                   {hasPaymentInstruction && !paymentFailed && (
                     <div className="mt-5 border border-gray-200 bg-gray-50 p-4">
                       <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-gray-500">
                         {paymentMethod === 'card'
                           ? 'Payment instructions'
                           : 'Transfer instructions'}
                       </p>
 
                       <div className="mt-2 text-xs leading-6 text-gray-700">
                         {renderTransferDetails(paymentInstruction)}
                       </div>
                     </div>
                   )}
 
                   {paymentMethod === 'card' && (
                     <div className="mt-4 text-[10px] leading-5 text-gray-400">
                       Payment status: {paymentStatusLabel}
                     </div>
                   )}
 
                   <p className="mt-6 text-xs leading-6 text-gray-500">
                     {paymentSuccessful
                       ? 'Your payment has been verified. Subscription activation will be completed after fulfilment.'
                       : paymentFailed
                         ? 'This payment was unsuccessful. Your subscription has not been activated.'
                         : 'Your subscription is not active until your payment has been verified and fulfilment has completed successfully.'}
                   </p>
 
                   {paymentExpiry && (
                     <p className="mt-3 text-[10px] text-gray-400">
                       Payment request expiry:{' '}
                       {new Date(paymentExpiry).toLocaleString()}
                     </p>
                   )}
                 </div>
               ) : (
                 <>
                   <div className="mb-6 flex items-center justify-between border-b border-gray-200 pb-5">
                     <div>
                       <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-gray-400">
                         Selected plan
                       </p>
 
                       <p className="mt-1 text-sm font-semibold text-gray-950">
                         {plans[selectedPlan].name}
                       </p>
                     </div>
 
                     <div className="text-right">
                       <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-gray-400">
                         Amount due
                       </p>
 
                       <p className="mt-1 text-lg font-semibold text-gray-950">
                         {currency === 'NGN' ? '₦' : ''}
                         {selectedPrice?.amount.toLocaleString()}
                         {currency === 'XOF' ? ' CFA' : ''}
                         <span className="ml-1 text-xs font-normal text-gray-400">
                           {selectedPrice?.period}
                         </span>
                       </p>
                     </div>
                   </div>
 
                   <form
                     onSubmit={(event) => {
                       event.preventDefault();
                       void initializeCheckout();
                     }}
                     className="space-y-5"
                   >
                     <div>
                       <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-gray-500">
                         Personal details
                       </p>
 
                       <div className="grid gap-4 sm:grid-cols-2">
                         <label className="block">
                           <span className="mb-1.5 block text-xs font-medium text-gray-700">
                             First name
                           </span>
 
                           <input
                             required
                             autoComplete="given-name"
                             value={customer.firstName}
                             onChange={(event) =>
                               updateCustomer(
                                 'firstName',
                                 event.target.value
                               )
                             }
                             className="w-full border border-gray-300 px-3 py-3 text-sm outline-none transition focus:border-emerald-900"
                             placeholder="First name"
                           />
                         </label>
 
                         <label className="block">
                           <span className="mb-1.5 block text-xs font-medium text-gray-700">
                             Last name
                           </span>
 
                           <input
                             required
                             autoComplete="family-name"
                             value={customer.lastName}
                             onChange={(event) =>
                               updateCustomer(
                                 'lastName',
                                 event.target.value
                               )
                             }
                             className="w-full border border-gray-300 px-3 py-3 text-sm outline-none transition focus:border-emerald-900"
                             placeholder="Last name"
                           />
                         </label>
                       </div>
                     </div>
 
                     <div>
                       <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-gray-500">
                         Billing address
                       </p>
 
                       <div className="space-y-4">
                         <label className="block">
                           <span className="mb-1.5 block text-xs font-medium text-gray-700">
                             Address line
                           </span>
 
                           <input
                             required
                             autoComplete="address-line1"
                             value={customer.address}
                             onChange={(event) =>
                               updateCustomer(
                                 'address',
                                 event.target.value
                               )
                             }
                             className="w-full border border-gray-300 px-3 py-3 text-sm outline-none transition focus:border-emerald-900"
                             placeholder="Street address"
                           />
                         </label>
 
                         <div className="grid gap-4 sm:grid-cols-2">
                           <label className="block">
                             <span className="mb-1.5 block text-xs font-medium text-gray-700">
                               City
                             </span>
 
                             <input
                               required
                               autoComplete="address-level2"
                               value={customer.city}
                               onChange={(event) =>
                                 updateCustomer(
                                   'city',
                                   event.target.value
                                 )
                               }
                               className="w-full border border-gray-300 px-3 py-3 text-sm outline-none transition focus:border-emerald-900"
                               placeholder="City"
                             />
                           </label>
 
                           <label className="block">
                             <span className="mb-1.5 block text-xs font-medium text-gray-700">
                               State / Province
                             </span>
 
                             <input
                               required
                               autoComplete="address-level1"
                               value={customer.state}
                               onChange={(event) =>
                                 updateCustomer(
                                   'state',
                                   event.target.value
                                 )
                               }
                               className="w-full border border-gray-300 px-3 py-3 text-sm outline-none transition focus:border-emerald-900"
                               placeholder="State"
                             />
                           </label>
                         </div>
 
                         <div className="grid gap-4 sm:grid-cols-2">
                           <label className="block">
                             <span className="mb-1.5 block text-xs font-medium text-gray-700">
                               Postal code{' '}
                               <span className="font-normal text-gray-400">
                                 (optional)
                               </span>
                             </span>
 
                             <input
                               autoComplete="postal-code"
                               value={customer.postalCode}
                               onChange={(event) =>
                                 updateCustomer(
                                   'postalCode',
                                   event.target.value
                                 )
                               }
                               className="w-full border border-gray-300 px-3 py-3 text-sm outline-none transition focus:border-emerald-900"
                               placeholder="Postal code (optional)"
                             />
                           </label>
 
                           <label className="block">
                             <span className="mb-1.5 block text-xs font-medium text-gray-700">
                               Country code
                             </span>
 
                             <input
                               required
                               maxLength={2}
                               autoComplete="country"
                               value={customer.country}
                               onChange={(event) =>
                                 updateCustomer(
                                   'country',
                                   event.target.value.toUpperCase()
                                 )
                               }
                               className="w-full border border-gray-300 px-3 py-3 text-sm uppercase outline-none transition focus:border-emerald-900"
                               placeholder="NG"
                             />
                           </label>
                         </div>
                       </div>
                     </div>
 
                     <div>
                       <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-gray-500">
                         Phone number
                       </p>
 
                       <div className="grid grid-cols-[110px_1fr] gap-3">
                         <label className="block">
                           <span className="mb-1.5 block text-xs font-medium text-gray-700">
                             Dial code
                           </span>
 
                           <input
                             required
                             inputMode="numeric"
                             value={customer.countryCode}
                             onChange={(event) =>
                               updateCustomer(
                                 'countryCode',
                                 event.target.value
                               )
                             }
                             className="w-full border border-gray-300 px-3 py-3 text-sm outline-none transition focus:border-emerald-900"
                             placeholder="234"
                           />
                         </label>
 
                         <label className="block">
                           <span className="mb-1.5 block text-xs font-medium text-gray-700">
                             Phone number
                           </span>
 
                           <input
                             required
                             inputMode="numeric"
                             autoComplete="tel-national"
                             value={customer.phone}
                             onChange={(event) =>
                               updateCustomer(
                                 'phone',
                                 event.target.value
                               )
                             }
                             className="w-full border border-gray-300 px-3 py-3 text-sm outline-none transition focus:border-emerald-900"
                             placeholder="8012345678"
                           />
                         </label>
                       </div>
                     </div>
 
                     <div>
                       <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-gray-500">
                         Payment method
                       </p>
 
                       <div className="grid grid-cols-2 gap-3">
                         <button
                           type="button"
                           disabled={currency !== 'NGN'}
                           onClick={() => setPaymentMethod('bank_transfer')}
                           className={`flex items-center gap-3 border p-4 text-left transition ${
                             paymentMethod === 'bank_transfer'
                               ? 'border-emerald-900 bg-emerald-900/[0.035]'
                               : 'border-gray-200 hover:border-gray-400'
                           } disabled:cursor-not-allowed disabled:opacity-40`}
                         >
                           <Building2
                             className={`h-5 w-5 shrink-0 ${
                               paymentMethod === 'bank_transfer'
                                 ? 'text-emerald-900'
                                 : 'text-gray-400'
                             }`}
                           />
 
                           <span>
                             <span className="block text-xs font-semibold text-gray-900">
                               Bank transfer
                             </span>
 
                             <span className="mt-1 block text-[10px] text-gray-500">
                               NGN only
                             </span>
                           </span>
                         </button>
 
                         <button
                           type="button"
                           onClick={() => setPaymentMethod('card')}
                           className={`flex items-center gap-3 border p-4 text-left transition ${
                             paymentMethod === 'card'
                               ? 'border-emerald-900 bg-emerald-900/[0.035]'
                               : 'border-gray-200 hover:border-gray-400'
                           }`}
                         >
                           <CreditCard
                             className={`h-5 w-5 shrink-0 ${
                               paymentMethod === 'card'
                                 ? 'text-emerald-900'
                                 : 'text-gray-400'
                             }`}
                           />
 
                           <span>
                             <span className="block text-xs font-semibold text-gray-900">
                               Debit / Credit card
                             </span>
 
                             <span className="mt-1 block text-[10px] text-gray-500">
                               NGN and XOF
                             </span>
                           </span>
                         </button>
                       </div>
 
                       {paymentMethod === 'card' && (
                         <div className="mt-5 space-y-4 border border-gray-200 p-4">
                           <div>
                             <p className="text-xs font-semibold text-gray-900">
                               Card details
                             </p>
 
                             <p className="mt-1 text-[10px] leading-5 text-gray-500">
                               Your card information is encrypted in your
                               browser before being sent to Monietar's payment
                               server.
                             </p>
                           </div>
 
                           <label className="block">
                             <span className="mb-1.5 block text-xs font-medium text-gray-700">
                               Card number
                             </span>
 
                             <input
                               required
                               type="text"
                               inputMode="numeric"
                               autoComplete="cc-number"
                               maxLength={23}
                               value={card.number}
                               onChange={(event) =>
                                 updateCard(
                                   'number',
                                   event.target.value.replace(/[^\d\s-]/g, '')
                                 )
                               }
                               className="w-full border border-gray-300 px-3 py-3 text-sm outline-none transition focus:border-emerald-900"
                               placeholder="0000 0000 0000 0000"
                             />
                           </label>
 
                           <div className="grid grid-cols-3 gap-3">
                             <label className="block">
                               <span className="mb-1.5 block text-xs font-medium text-gray-700">
                                 Expiry month
                               </span>
 
                               <input
                                 required
                                 type="text"
                                 inputMode="numeric"
                                 autoComplete="cc-exp-month"
                                 maxLength={2}
                                 value={card.expiryMonth}
                                 onChange={(event) =>
                                   updateCard(
                                     'expiryMonth',
                                     event.target.value.replace(/\D/g, '')
                                   )
                                 }
                                 className="w-full border border-gray-300 px-3 py-3 text-sm outline-none transition focus:border-emerald-900"
                                 placeholder="MM"
                               />
                             </label>
 
                             <label className="block">
                               <span className="mb-1.5 block text-xs font-medium text-gray-700">
                                 Expiry year
                               </span>
 
                               <input
                                 required
                                 type="text"
                                 inputMode="numeric"
                                 autoComplete="cc-exp-year"
                                 maxLength={4}
                                 value={card.expiryYear}
                                 onChange={(event) =>
                                   updateCard(
                                     'expiryYear',
                                     event.target.value.replace(/\D/g, '')
                                   )
                                 }
                                 className="w-full border border-gray-300 px-3 py-3 text-sm outline-none transition focus:border-emerald-900"
                                 placeholder="YY"
                               />
                             </label>
 
                             <label className="block">
                               <span className="mb-1.5 block text-xs font-medium text-gray-700">
                                 CVV
                               </span>
 
                               <input
                                 required
                                 type="password"
                                 inputMode="numeric"
                                 autoComplete="cc-csc"
                                 maxLength={4}
                                 value={card.cvv}
                                 onChange={(event) =>
                                   updateCard(
                                     'cvv',
                                     event.target.value.replace(/\D/g, '')
                                   )
                                 }
                                 className="w-full border border-gray-300 px-3 py-3 text-sm outline-none transition focus:border-emerald-900"
                                 placeholder="•••"
                               />
                             </label>
                           </div>
 
                           <p className="text-[10px] leading-5 text-gray-400">
                             Card details are not saved in your Monietar
                             account. Your bank may request additional
                             authentication to complete the payment.
                           </p>
                         </div>
                       )}
 
                       {paymentMethod === 'bank_transfer' && (
                         <div className="mt-4 border border-gray-200 bg-gray-50 p-4">
                           <p className="text-xs font-semibold text-gray-900">
                             Nigerian bank transfer
                           </p>
 
                           <p className="mt-1 text-xs leading-5 text-gray-500">
                             Flutterwave will generate a payment account for
                             your subscription. Transfer the exact amount
                             displayed using the account details provided
                             after checkout.
                           </p>
                         </div>
                       )}
 
                       {currency === 'XOF' &&
                         paymentMethod === 'card' && (
                           <p className="mt-3 text-[10px] leading-5 text-gray-500">
                             XOF checkout uses card payment. Bank transfer is
                             currently available for NGN only.
                           </p>
                         )}
                     </div>
 
                     {checkoutError && (
                       <div
                         role="alert"
                         className="border border-red-200 bg-red-50 px-4 py-3 text-xs leading-5 text-red-700"
                       >
                         {checkoutError}
                       </div>
                     )}
 
                     <button
                       type="submit"
                       disabled={
                         submitting ||
                         (currency !== 'NGN' &&
                           paymentMethod === 'bank_transfer')
                       }
                       className="flex w-full items-center justify-center gap-2 bg-emerald-900 px-5 py-4 text-xs font-semibold uppercase tracking-[0.14em] text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                     >
                       {submitting ? (
                         <>
                           <Loader2 className="h-4 w-4 animate-spin" />
                           {paymentMethod === 'card'
                             ? 'Securing card payment...'
                             : 'Initialising payment...'}
                         </>
                       ) : (
                         <>
                           {paymentMethod === 'card'
                             ? 'Pay with card'
                             : 'Continue to payment'}
                           <ArrowUpRight className="h-4 w-4" />
                         </>
                       )}
                     </button>
 
                     <p className="text-center text-[10px] leading-5 text-gray-400">
                       Payment confirmation is handled by Flutterwave. Your
                       subscription is activated only after payment
                       verification and successful fulfilment.
                     </p>
                   </form>
                 </>
               )}
 
               {checkoutError && checkoutResult && (
                 <div
                   role="alert"
                   className="mt-5 border border-red-200 bg-red-50 px-4 py-3 text-xs leading-5 text-red-700"
                 >
                   {checkoutError}
                 </div>
               )}
 
               {checkoutResult && (
                 <button
                   type="button"
                   onClick={closeCheckout}
                   disabled={authorizationLoading}
                   className="mt-6 w-full border border-gray-300 px-5 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-gray-700 transition hover:border-gray-500 hover:text-gray-950 disabled:opacity-50"
                 >
                   {paymentFailed ? 'Close' : 'Close'}
                 </button>
               )}
             </div>
           </div>
         </div>
       )}
    </>
  );
}
