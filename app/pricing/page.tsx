'use client';

import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { motion } from 'framer-motion';
import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowUpRight,
  Check,
  X,
  Loader2,
  Copy,
  ShieldCheck,
  CreditCard,
  Building2,
  LockKeyhole,
  AlertCircle,
  Clock3,
} from 'lucide-react';

type Currency = 'NGN' | 'XOF';
type BillingPeriod = 'monthly' | 'yearly';
type PlanKey = 'free' | 'pro' | 'premium';
type PaidPlanKey = 'pro' | 'premium';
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

type CheckoutForm = {
  firstName: string;
  lastName: string;
  addressLine1: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  phoneCountryCode: string;
  phoneNumber: string;
};

type CardForm = {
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

type BankTransferDetails = {
  account_number?: string;
  account_bank_name?: string;
  account_name?: string;
  bank_name?: string;
  bank_code?: string;
  account_expiration_datetime?: string;
  customer_reference?: string;
  note?: string | null;
  reference?: string;
  currency?: string;
  amount?: number | string;
};

type PaymentNextAction = {
  type?: string;
  redirect_url?: string | { url?: string };
  paymentInstruction?: unknown;
  payment_instruction?: unknown;
  bankTransfer?: unknown;
  bank_transfer?: unknown;
  requires_bank_transfer?: unknown;
  expiresAt?: string;
  expires_at?: string;
  [key: string]: unknown;
};

type PaymentData = {
  id?: string;
  reference?: string;
  amount?: number | string;
  currency?: string;
  status?: string;
  providerStatus?: string;
  nextStep?: string;
  nextAction?: PaymentNextAction | null;
  next_action?: PaymentNextAction | null;
  redirectUrl?: string | null;
  redirect_url?: string | null;
  paymentInstruction?: unknown;
  payment_instruction?: unknown;
  bankTransfer?: unknown;
  bank_transfer?: unknown;
  expiresAt?: string | null;
  expires_at?: string | null;
  message?: string;
  failureReason?: string;
  failure_reason?: string;
  processorResponse?: string;
  processor_response?: string;
  providerStatusCode?: string;
  providerHttpStatus?: number | null;
  provider_status?: string;
  validationErrors?: unknown;
  code?: string;
};

type PaymentResponse = {
  success?: boolean;
  message?: string;
  nextStep?: string;
  payment?: PaymentData;
  failureReason?: string;
  failure_reason?: string;
  processorResponse?: string;
  processor_response?: string;
  providerStatus?: string;
  providerHttpStatus?: number | null;
  validationErrors?: unknown;
  code?: string;
};

const plans: Record<PlanKey, Plan> = {
  free: {
    name: 'Retail Starter',
    description:
      'The essentials for keeping your business money organised, recording transactions, and understanding where your money goes.',
    price: { NGN: 0, XOF: 0 },
    yearlyPrice: { NGN: 0, XOF: 0 },
    originalPrice: null,
    features: [
      'Unlimited bank statement (PDF/CSV) parsing',
      'Unlimited manual bookkeeping entries',
      'Basic Profit & Loss (P&L) dashboard views',
      '1 included Cash Vault with 100,000 units of capacity',
      'Up to 3 Cash Vaults total with paid add-ons',
      'Increase each vault up to 300,000 units through PAYG',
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
      'For growing businesses that need help managing daily activity, working with a team, and understanding their cash flow.',
    price: { NGN: 3500, XOF: 2800 },
    yearlyPrice: { NGN: 35000, XOF: 28000 },
    originalPrice: { NGN: 7000, XOF: 5600 },
    features: [
      'Everything in Retail Starter, plus:',
      '2 included Cash Vaults',
      'Team access for shop assistants to help manage daily business activity, even when you are away',
      'Owner end-of-day business summary delivered in-app at a time you choose',
      'Live, instant Profit & Loss (P&L) dashboard views',
      'Low-stock alerts by email',
      'Restock suggestions using recent sales and available stock',
      'Fast- and slow-moving stock rankings for rolling 7- or 30-day periods',
      '500,000 units of capacity per Cash Vault',
      'Additional Cash Vaults available through PAYG',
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
      'For businesses working across currencies or regions that need detailed financial records, useful reports, and a clearer view of their money.',
    price: { NGN: 15000, XOF: 8500 },
    yearlyPrice: { NGN: 150000, XOF: 85000 },
    originalPrice: { NGN: 30000, XOF: 17000 },
    features: [
      'Everything in Growing Merchant, plus:',
      '3 included Cash Vaults with unlimited capacity each',
      'Additional Cash Vaults available through PAYG',
      'Unlimited monthly transaction records',
      'Dual-Currency Ledger Engine (Naira ⇄ CFA Franc)',
      'User-entered exchange rates with date and time history',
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

const comparisonRows: Array<{
  feature: string;
  free: string | boolean;
  pro: string | boolean;
  premium: string | boolean;
}> = [
  {
    feature: 'Bank statement imports',
    free: 'Unlimited PDF / CSV',
    pro: 'Unlimited',
    premium: 'Unlimited',
  },
  {
    feature: 'Manual bookkeeping',
    free: 'Unlimited',
    pro: 'Unlimited',
    premium: 'Unlimited',
  },
  {
    feature: 'Physical Cash Vaults',
    free: '1 included; up to 3 total',
    pro: '2 included',
    premium: '3 included',
  },
  {
    feature: 'Cash Vault capacity',
    free: '100,000; PAYG up to 300,000 each',
    pro: '500,000 each',
    premium: 'Unlimited each',
  },
  {
    feature: 'Additional Cash Vaults',
    free: '₦500 each; max 3 total',
    pro: '₦500 each',
    premium: '₦500 each',
  },
  {
    feature: 'Optional capacity upgrades',
    free: '₦10 per 10,000; max 300,000',
    pro: 'Included in plan',
    premium: 'Not required',
  },
  {
    feature: 'Profit & Loss dashboard',
    free: 'Basic',
    pro: 'Live & instant',
    premium: 'Advanced',
  },
  {
    feature: 'Cash-flow visibility',
    free: 'Basic',
    pro: 'Detailed',
    premium: 'Advanced',
  },
  {
    feature: 'Product catalog & sales summaries',
    free: 'Basic',
    pro: 'Advanced',
    premium: 'Advanced',
  },
  {
    feature: 'Team access for shop assistants',
    free: false,
    pro: true,
    premium: true,
  },
  {
    feature: "Owner's end-of-day business summary (in-app)",
    free: false,
    pro: true,
    premium: true,
  },
  {
    feature: 'Stock tracking, automatic stock reduction & in-app low-stock warnings',
    free: true,
    pro: true,
    premium: true,
  },
  {
    feature: 'Low-stock alerts by email',
    free: false,
    pro: true,
    premium: true,
  },
  {
    feature: 'Restock suggestions with sales rate and suggested quantity',
    free: false,
    pro: true,
    premium: true,
  },
  {
    feature: 'Fast- and slow-moving stock rankings (rolling 7 or 30 days)',
    free: false,
    pro: true,
    premium: true,
  },
  {
    feature: 'CSV transaction exports',
    free: false,
    pro: '5 CSV exports per week',
    premium: 'Unlimited CSV exports',
  },
  {
    feature: 'Dual-Currency Ledger',
    free: false,
    pro: false,
    premium: 'Naira ⇄ CFA Franc',
  },
  {
    feature: 'Exchange rate history',
    free: false,
    pro: false,
    premium: 'User-entered rates with date and time history',
  },
  {
    feature: 'AI Accounting Assistant',
    free: false,
    pro: false,
    premium: true,
  },
  {
    feature: 'AI Voice Reports',
    free: false,
    pro: false,
    premium: 'Pidgin / English',
  },
  {
    feature: 'Support',
    free: 'Standard email',
    pro: 'Priority email & chat',
    premium: 'Dedicated priority',
  },
];

const initialCheckoutForm: CheckoutForm = {
  firstName: '',
  lastName: '',
  addressLine1: '',
  city: '',
  state: '',
  postalCode: '',
  country: 'NG',
  phoneCountryCode: '234',
  phoneNumber: '',
};

const initialCardForm: CardForm = {
  number: '',
  expiryMonth: '',
  expiryYear: '',
  cvv: '',
};

const FAILED_STATUSES = [
  'failed',
  'declined',
  'cancelled',
  'canceled',
  'voided',
  'expired',
  'reversed',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function generateNonce(): string {
  const characters =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

  const randomValues = new Uint8Array(12);
  crypto.getRandomValues(randomValues);

  return Array.from(
    randomValues,
    (value) => characters[value % characters.length]
  ).join('');
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';

  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }

  return btoa(binary);
}

async function getFlutterwaveEncryptionKey(): Promise<CryptoKey> {
  const encryptionKey =
    process.env.NEXT_PUBLIC_FLUTTERWAVE_ENCRYPTION_KEY;

  if (!encryptionKey) {
    throw new Error(
      'Card payments are not configured. Please contact support or use bank transfer.'
    );
  }

  if (!window.crypto?.subtle) {
    throw new Error(
      'Secure encryption is unavailable in this browser. Please use a supported browser or bank transfer.'
    );
  }

  let rawKey: Uint8Array;

  try {
    const binaryKey = atob(encryptionKey.trim());

    rawKey = Uint8Array.from(binaryKey, (character) =>
      character.charCodeAt(0)
    );
  } catch {
    throw new Error(
      'The card payment security configuration is invalid. Please use bank transfer or contact support.'
    );
  }

  if (rawKey.length !== 32) {
    throw new Error(
      'The card payment security configuration is invalid. Please use bank transfer or contact support.'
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

  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(encoder.encode(nonce)),
    },
    key,
    toArrayBuffer(encoder.encode(value))
  );

  return arrayBufferToBase64(encrypted);
}

async function encryptCardDetails(
  card: CardForm
): Promise<EncryptedCardDetails> {
  const key = await getFlutterwaveEncryptionKey();
  const nonce = generateNonce();

  const cardNumber = card.number.replace(/\D/g, '');
  const expiryMonth = card.expiryMonth.padStart(2, '0');
  const expiryYear = card.expiryYear.slice(-2);
  const cvv = card.cvv.replace(/\D/g, '');

  const [
    encryptedCardNumber,
    encryptedExpiryMonth,
    encryptedExpiryYear,
    encryptedCvv,
  ] = await Promise.all([
    encryptField(cardNumber, key, nonce),
    encryptField(expiryMonth, key, nonce),
    encryptField(expiryYear, key, nonce),
    encryptField(cvv, key, nonce),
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
  const key = await getFlutterwaveEncryptionKey();
  const nonce = generateNonce();

  const encryptedPin = await encryptField(pin, key, nonce);

  return {
    nonce,
    encrypted_pin: encryptedPin,
  };
}

function getNextAction(payment: PaymentData): PaymentNextAction | null {
  return payment.nextAction || payment.next_action || null;
}

function getAuthorizationType(
  payment: PaymentData
): AuthorizationType {
  const action = getNextAction(payment);
  const type = action?.type?.toLowerCase();

  if (type === 'requires_pin') return 'pin';
  if (type === 'requires_otp') return 'otp';

  return null;
}

function getBankTransferDetails(
  payment: PaymentData
): BankTransferDetails | null {
  const nextAction = getNextAction(payment);

  const candidates = [
    payment.bankTransfer,
    payment.bank_transfer,
    nextAction?.bankTransfer,
    nextAction?.bank_transfer,
    nextAction?.requires_bank_transfer,
  ];

  for (const candidate of candidates) {
    if (!isRecord(candidate)) continue;

    const account = isRecord(candidate.data)
      ? candidate.data
      : candidate;

    const accountNumber =
      account.account_number ??
      account.accountNumber;

    const bankName =
      account.account_bank_name ??
      account.bank_name ??
      account.bankName ??
      account.bank;

    if (
      typeof accountNumber === 'string' &&
      accountNumber.trim() &&
      typeof bankName === 'string' &&
      bankName.trim()
    ) {
      return {
        account_number: accountNumber,
        account_bank_name: bankName,
        account_name:
          typeof account.account_name === 'string'
            ? account.account_name
            : typeof account.accountName === 'string'
              ? account.accountName
              : undefined,
        bank_code:
          typeof account.bank_code === 'string'
            ? account.bank_code
            : undefined,
        account_expiration_datetime:
          typeof account.account_expiration_datetime === 'string'
            ? account.account_expiration_datetime
            : undefined,
        customer_reference:
          typeof account.customer_reference === 'string'
            ? account.customer_reference
            : undefined,
        note:
          typeof account.note === 'string'
            ? account.note
            : null,
        reference:
          typeof account.reference === 'string'
            ? account.reference
            : undefined,
        currency:
          typeof account.currency === 'string'
            ? account.currency
            : undefined,
        amount:
          typeof account.amount === 'number' ||
          typeof account.amount === 'string'
            ? account.amount
            : undefined,
      };
    }
  }

  return null;
}

function getPaymentInstruction(payment: PaymentData): string | null {
  const nextAction = getNextAction(payment);

  const candidates = [
    payment.paymentInstruction,
    payment.payment_instruction,
    nextAction?.paymentInstruction,
    nextAction?.payment_instruction,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate;
    }

    if (isRecord(candidate)) {
      const note = candidate.note ?? candidate.message;

      if (typeof note === 'string' && note.trim()) {
        return note;
      }
    }
  }

  return null;
}

function getPaymentExpiry(payment: PaymentData): string | null {
  const nextAction = getNextAction(payment);

  return (
    payment.expiresAt ||
    payment.expires_at ||
    nextAction?.expiresAt ||
    nextAction?.expires_at ||
    null
  );
}

function getRedirectUrl(payment: PaymentData): string | null {
  const nextAction = getNextAction(payment);

  const redirectValue =
    payment.redirectUrl ||
    payment.redirect_url ||
    nextAction?.redirect_url;

  if (typeof redirectValue === 'string') {
    return redirectValue;
  }

  if (
    isRecord(redirectValue) &&
    typeof redirectValue.url === 'string'
  ) {
    return redirectValue.url;
  }

  return null;
}

/**
 * Converts common Flutterwave/bank response descriptions into
 * messages that make sense to a customer.
 */
function getCustomerPaymentError(
  message: string | undefined | null
): string | null {
  if (!message) return null;

  const normalized = message.toLowerCase();

  if (
    normalized.includes('insufficient fund') ||
    normalized.includes('insufficient balance') ||
    normalized.includes('not enough fund')
  ) {
    return 'Your card has insufficient funds. Please make sure you have enough money in your account and try again, or use another card.';
  }

  if (
    normalized.includes('incorrect pin') ||
    normalized.includes('invalid pin') ||
    normalized.includes('wrong pin')
  ) {
    return 'The card PIN you entered could not be verified. Please check your PIN and try again.';
  }

  if (
    normalized.includes('incorrect otp') ||
    normalized.includes('invalid otp') ||
    normalized.includes('wrong otp') ||
    normalized.includes('expired otp') ||
    normalized.includes('invalid one time password')
  ) {
    return 'The verification code could not be verified. Check that you entered the latest code sent by your bank and try again.';
  }

  if (
    normalized.includes('expired card') ||
    normalized.includes('card expired')
  ) {
    return 'This card has expired. Please use a card that is still valid.';
  }

  if (
    normalized.includes('invalid card') ||
    normalized.includes('card number is invalid') ||
    normalized.includes('invalid card details')
  ) {
    return 'The card details could not be verified. Please check your card number, expiry date and CVV.';
  }

  if (
    normalized.includes('do not honor') ||
    normalized.includes('do not honour') ||
    normalized.includes('card declined') ||
    normalized.includes('transaction declined') ||
    normalized.includes('issuer declined') ||
    normalized.includes('issuer rejected')
  ) {
    return 'Your bank declined this payment. Please contact your bank for more information or try another card.';
  }

  if (
    normalized.includes('restricted card') ||
    normalized.includes('card not permitted') ||
    normalized.includes('transaction not permitted')
  ) {
    return 'Your card cannot be used for this transaction. Please contact your bank or try another card.';
  }

  if (
    normalized.includes('suspected fraud') ||
    normalized.includes('fraudulent')
  ) {
    return 'Your bank could not approve this transaction for security reasons. Please contact your bank before trying again.';
  }

  return null;
}

/**
 * Extracts the most useful diagnostic message returned by
 * Flutterwave or the payment processor.
 */
function getExactPaymentFailureReason(
  payment?: PaymentData | null,
  response?: PaymentResponse | null
): string | null {
  const candidates = [
    payment?.processorResponse,
    payment?.processor_response,
    payment?.failureReason,
    payment?.failure_reason,
    response?.processorResponse,
    response?.processor_response,
    response?.failureReason,
    response?.failure_reason,
    payment?.message,
    response?.message,
  ];

  for (const candidate of candidates) {
    if (
      typeof candidate === 'string' &&
      candidate.trim() &&
      candidate.trim().toLowerCase() !== 'success'
    ) {
      return candidate.trim();
    }
  }

  return null;
}

function getAuthorizationFailureMessage(
  payment?: PaymentData | null,
  response?: PaymentResponse | null,
  authorizationType?: AuthorizationType
): string {
  const exactReason = getExactPaymentFailureReason(
    payment,
    response
  );

  if (!exactReason) {
    return authorizationType === 'pin'
      ? 'Your bank could not verify the card PIN. Check the PIN and try again. If the problem continues, contact your bank.'
      : 'Your bank could not verify the OTP. Check that you entered the latest code and try again.';
  }

  const friendlyMessage = getCustomerPaymentError(exactReason);

  if (friendlyMessage) {
    return `${friendlyMessage} Payment provider response: ${exactReason}`;
  }

  return `Payment verification was unsuccessful. Payment provider response: ${exactReason}`;
}

function getCheckoutFailureMessage(
  response: PaymentResponse
): string {
  const exactReason = getExactPaymentFailureReason(
    response.payment,
    response
  );

  if (!exactReason) {
    return 'We could not start your payment. Please check your details and try again.';
  }

  const friendlyMessage = getCustomerPaymentError(exactReason);

  return friendlyMessage
    ? `${friendlyMessage} Payment provider response: ${exactReason}`
    : `Payment could not be started. Payment provider response: ${exactReason}`;
}

/**
 * Only the payment status maintained by Monietar determines
 * whether the payment has reached a terminal failure.
 *
 * A failed provider authorization attempt does not automatically
 * mean the entire payment has failed.
 */
function isFailedPayment(payment: PaymentData): boolean {
  const status = payment.status?.toLowerCase().trim();

  return FAILED_STATUSES.includes(status || '');
}

function isSuccessfulPayment(payment: PaymentData): boolean {
  return (
    payment.status?.toLowerCase() === 'succeeded' ||
    payment.status?.toLowerCase() === 'successful'
  );
}

function getPaymentStatusLabel(payment: PaymentData): string {
  if (isFailedPayment(payment)) return 'Payment failed';
  if (isSuccessfulPayment(payment)) return 'Payment successful';

  const status = payment.status?.toLowerCase();

  if (
    status === 'processing' ||
    status === 'pending' ||
    status === 'initiated'
  ) {
    return 'Payment pending';
  }

  if (getAuthorizationType(payment)) {
    return 'Action required';
  }

  return 'Payment processing';
}

function getPaymentStatusMessage(payment: PaymentData): string {
  const rawMessage = getExactPaymentFailureReason(payment);

  const friendlyError = getCustomerPaymentError(rawMessage);

  if (isFailedPayment(payment)) {
    return friendlyError
      ? `${friendlyError}${rawMessage ? ` Provider response: ${rawMessage}` : ''}`
      : rawMessage
        ? `Payment unsuccessful. Provider response: ${rawMessage}`
        : 'We could not complete this payment. No subscription has been activated. Please try another payment method or contact support.';
  }

  if (isSuccessfulPayment(payment)) {
    return 'Your payment has been confirmed. Your subscription activation is being processed.';
  }

  if (getAuthorizationType(payment) === 'pin') {
    return 'Your bank requires your card PIN to continue. Enter the PIN for the card you are using for this payment.';
  }

  if (getAuthorizationType(payment) === 'otp') {
    return 'Your bank has requested an additional verification code. Enter the one-time password sent to the phone number registered with your bank card.';
  }

  if (rawMessage && friendlyError) {
    return `${friendlyError} Provider response: ${rawMessage}`;
  }

  if (rawMessage) {
    return `Payment provider response: ${rawMessage}`;
  }

  return 'Your payment request has been received. We are waiting for confirmation from the payment provider. Your subscription will be activated after payment is verified.';
}

export default function PricingPage() {
  const [currency, setCurrency] = useState<Currency>('NGN');
  const [billingPeriod, setBillingPeriod] =
    useState<BillingPeriod>('monthly');

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] =
    useState<PaidPlanKey | null>(null);

  const [checkoutForm, setCheckoutForm] =
    useState<CheckoutForm>(initialCheckoutForm);

  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>('bank_transfer');

  const [cardForm, setCardForm] =
    useState<CardForm>(initialCardForm);

  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [authorizationLoading, setAuthorizationLoading] =
    useState(false);

  const [checkoutError, setCheckoutError] = useState('');
  const [authorizationError, setAuthorizationError] = useState('');

  const [paymentResult, setPaymentResult] =
    useState<PaymentData | null>(null);

  const [paymentMethodUsed, setPaymentMethodUsed] =
    useState<PaymentMethod>('bank_transfer');

  const [paymentMessage, setPaymentMessage] = useState('');
  const [copiedField, setCopiedField] = useState('');

  const [pin, setPin] = useState('');
  const [otp, setOtp] = useState('');

  const getPrice = (plan: Plan) => {
    const amount =
      billingPeriod === 'yearly'
        ? plan.yearlyPrice[currency]
        : plan.price[currency];

    const originalAmount =
      plan.originalPrice === null
        ? null
        : billingPeriod === 'yearly'
          ? plan.originalPrice[currency] * 10
          : plan.originalPrice[currency];

    return {
      amount,
      originalAmount,
      symbol: currency === 'NGN' ? '₦' : '',
      suffix: currency === 'XOF' ? ' CFA' : '',
      period: billingPeriod === 'yearly' ? '/year' : '/month',
    };
  };

  const openCheckout = (planKey: PaidPlanKey) => {
    if (plans[planKey].comingSoon) return;

    setSelectedPlan(planKey);
    setCheckoutForm(initialCheckoutForm);
    setCardForm(initialCardForm);
    setPaymentMethod('bank_transfer');
    setPaymentMethodUsed('bank_transfer');
    setCheckoutError('');
    setAuthorizationError('');
    setPaymentMessage('');
    setPaymentResult(null);
    setCopiedField('');
    setPin('');
    setOtp('');
    setCheckoutOpen(true);
  };

  const closeCheckout = () => {
    if (checkoutLoading || authorizationLoading) return;

    setCheckoutOpen(false);
    setCheckoutError('');
    setAuthorizationError('');
    setPaymentMessage('');
    setPaymentResult(null);
    setCardForm(initialCardForm);
    setPin('');
    setOtp('');
    setCopiedField('');
  };

  const updateCheckoutField = (
    field: keyof CheckoutForm,
    value: string
  ) => {
    setCheckoutForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const updateCardField = (
    field: keyof CardForm,
    value: string
  ) => {
    setCardForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const validateCard = (): string | null => {
    const cardNumber = cardForm.number.replace(/\D/g, '');
    const expiryMonth = Number(cardForm.expiryMonth);
    const expiryYear = Number(cardForm.expiryYear);
    const cvv = cardForm.cvv.replace(/\D/g, '');

    if (cardNumber.length < 13 || cardNumber.length > 19) {
      return 'Enter a valid card number.';
    }

    if (
      !cardForm.expiryMonth ||
      !Number.isInteger(expiryMonth) ||
      expiryMonth < 1 ||
      expiryMonth > 12
    ) {
      return 'Enter a valid expiry month.';
    }

    if (
      !cardForm.expiryYear ||
      !/^\d{2}(\d{2})?$/.test(cardForm.expiryYear)
    ) {
      return 'Enter a valid expiry year.';
    }

    const fullYear =
      cardForm.expiryYear.length === 2
        ? 2000 + expiryYear
        : expiryYear;

    const currentDate = new Date();
    const currentYear = currentDate.getFullYear();
    const currentMonth = currentDate.getMonth() + 1;

    if (
      fullYear < currentYear ||
      (fullYear === currentYear && expiryMonth < currentMonth)
    ) {
      return 'This card has expired. Check the expiry date.';
    }

    if (fullYear > currentYear + 20) {
      return 'Enter a valid card expiry year.';
    }

    if (cvv.length < 3 || cvv.length > 4) {
      return 'Enter a valid CVV.';
    }

    return null;
  };

  const handleCheckout = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    setCheckoutError('');
    setAuthorizationError('');
    setPaymentMessage('');
    setPaymentResult(null);

    if (!selectedPlan) {
      setCheckoutError('Select a subscription plan to continue.');
      return;
    }

    if (
      paymentMethod === 'bank_transfer' &&
      currency !== 'NGN'
    ) {
      setCheckoutError(
        'Bank transfer is currently available for NGN payments only. Select card payment for XOF checkout.'
      );
      return;
    }

    const phoneNumber = checkoutForm.phoneNumber.replace(/\D/g, '');
    const countryCode =
      checkoutForm.phoneCountryCode.replace(/\D/g, '');

    if (phoneNumber.length < 7 || phoneNumber.length > 10) {
      setCheckoutError('Enter a valid phone number (7–10 digits).');
      return;
    }

    if (!countryCode || countryCode.length > 3) {
      setCheckoutError('Enter a valid phone country code.');
      return;
    }

    if (paymentMethod === 'card') {
      const cardError = validateCard();

      if (cardError) {
        setCheckoutError(cardError);
        return;
      }
    }

    setCheckoutLoading(true);

    try {
      let paymentMethodPayload:
        | { type: 'bank_transfer' }
        | {
            type: 'card';
            card: EncryptedCardDetails;
          };

      if (paymentMethod === 'card') {
        const encryptedCard = await encryptCardDetails(cardForm);

        paymentMethodPayload = {
          type: 'card',
          card: encryptedCard,
        };
      } else {
        paymentMethodPayload = {
          type: 'bank_transfer',
        };
      }

      const response = await fetch('/api/payments/initialize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          productType: 'subscription',
          productCode:
            selectedPlan === 'pro'
              ? 'growing_merchant'
              : 'borderless_pro',
          currency,
          billingCycle: billingPeriod,
          customer: {
            name: {
              first: checkoutForm.firstName.trim(),
              last: checkoutForm.lastName.trim(),
            },
            address: {
              line1: checkoutForm.addressLine1.trim(),
              city: checkoutForm.city.trim(),
              state: checkoutForm.state.trim(),
              postal_code: checkoutForm.postalCode.trim(),
              country: checkoutForm.country.trim().toUpperCase(),
            },
            phone: {
              country_code: countryCode,
              number: phoneNumber,
            },
          },
          paymentMethod: paymentMethodPayload,
        }),
      });

      const result = (await response.json()) as PaymentResponse;

      if (!response.ok || !result.success || !result.payment) {
        /*
         * Some payment providers return a payment object even when
         * a transaction has failed. Preserve that status so the
         * customer sees the actual payment outcome.
         */
        if (result.payment) {
          setPaymentResult(result.payment);
          setPaymentMethodUsed(paymentMethod);

          setPaymentMessage(
            getPaymentStatusMessage(result.payment)
          );

          setCardForm(initialCardForm);
          return;
        }

        const friendlyError = getCustomerPaymentError(result.message);

        if (
          paymentMethod === 'card' &&
          friendlyError &&
          (
            friendlyError.includes('insufficient funds') ||
            friendlyError.includes('declined') ||
            friendlyError.includes('expired') ||
            friendlyError.includes('cannot be used')
          )
        ) {
          setPaymentResult({
            status: 'failed',
            providerStatus: result.providerStatus || 'failed',
            message: result.message,
            failureReason:
              result.failureReason || result.failure_reason,
            processorResponse:
              result.processorResponse || result.processor_response,
            code: result.code,
            providerHttpStatus: result.providerHttpStatus,
          });

          setPaymentMethodUsed('card');
          setPaymentMessage(
            getCheckoutFailureMessage(result)
          );
          setCardForm(initialCardForm);
          return;
        }

        throw new Error(getCheckoutFailureMessage(result));
      }

      const payment = result.payment;

      setPaymentResult(payment);
      setPaymentMethodUsed(paymentMethod);

      setPaymentMessage(
        getPaymentStatusMessage(payment)
      );

      setCardForm(initialCardForm);

      if (isFailedPayment(payment)) {
        return;
      }

      const authorizationType = getAuthorizationType(payment);
      const redirectUrl = getRedirectUrl(payment);

      if (redirectUrl && !authorizationType) {
        window.location.assign(redirectUrl);
        return;
      }
    } catch (error) {
      setCheckoutError(
        error instanceof Error
          ? error.message
          : 'Something went wrong while starting checkout.'
      );
    } finally {
      setCheckoutLoading(false);
    }
  };

  const handleAuthorization = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    if (!paymentResult?.reference) {
      setAuthorizationError(
        'We could not find your payment reference. Please restart checkout.'
      );
      return;
    }

    const currentAuthorizationType =
      getAuthorizationType(paymentResult);

    if (!currentAuthorizationType) {
      setAuthorizationError(
        'No additional card verification is currently required.'
      );
      return;
    }

    setAuthorizationError('');
    setAuthorizationLoading(true);

    try {
      let authorization:
        | {
            type: 'pin';
            pin: EncryptedPin;
          }
        | {
            type: 'otp';
            otp: { code: string };
          };

      if (currentAuthorizationType === 'pin') {
        if (!/^\d{4,6}$/.test(pin)) {
          throw new Error('Enter a valid card PIN.');
        }

        const encryptedPin = await encryptPin(pin);

        authorization = {
          type: 'pin',
          pin: encryptedPin,
        };
      } else {
        if (!/^\d{4,8}$/.test(otp)) {
          throw new Error('Enter a valid verification code.');
        }

        authorization = {
          type: 'otp',
          otp: { code: otp },
        };
      }

      const response = await fetch('/api/payments/authorize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          reference: paymentResult.reference,
          authorization,
        }),
      });

      const result = (await response.json()) as PaymentResponse;

      /*
       * Clear authorization inputs after every submission.
       * The customer must re-enter the PIN/OTP if another attempt
       * is required. Never retain these values after submission.
       */
      setPin('');
      setOtp('');

      if (result.payment) {
        const updatedPayment: PaymentData = {
          ...paymentResult,
          ...result.payment,
        };

        setPaymentResult(updatedPayment);

        setPaymentMessage(
          getPaymentStatusMessage(updatedPayment)
        );

        /*
         * A verified terminal payment failure is different from
         * a rejected authorization attempt.
         */
        if (isFailedPayment(updatedPayment)) {
          setAuthorizationError('');
          return;
        }

        if (isSuccessfulPayment(updatedPayment)) {
          setAuthorizationError('');
          return;
        }

        const nextAuthorization =
          getAuthorizationType(updatedPayment);

        const redirectUrl = getRedirectUrl(updatedPayment);

        if (redirectUrl && !nextAuthorization) {
          window.location.assign(redirectUrl);
          return;
        }

        /*
         * The payment may still be pending even when Flutterwave
         * rejects an authorization attempt. Keep checkout open
         * and show the exact reason so the customer can retry.
         */
        if (!response.ok || !result.success) {
          setAuthorizationError(
            getAuthorizationFailureMessage(
              updatedPayment,
              result,
              currentAuthorizationType
            )
          );

          return;
        }

        setAuthorizationError('');
        return;
      }

      /*
       * An error without a payment object is not enough evidence
       * to mark the payment itself as failed.
       */
      if (!response.ok || !result.success) {
        setAuthorizationError(
          getAuthorizationFailureMessage(
            paymentResult,
            result,
            currentAuthorizationType
          )
        );

        return;
      }

      setPaymentMessage(
        result.message ||
          'Your verification details have been submitted. We are checking your payment.'
      );

      setAuthorizationError('');
    } catch (error) {
      setAuthorizationError(
        error instanceof Error
          ? error.message
          : 'We could not verify your card. Please try again.'
      );

      setPin('');
      setOtp('');
    } finally {
      setAuthorizationLoading(false);
    }
  };

  const copyValue = async (value: string, field: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setPaymentMessage(`${field} copied successfully.`);
    } catch {
      setPaymentMessage(
        `Unable to copy ${field.toLowerCase()}. Please copy it manually.`
      );
    }
  };

  const copyReference = async () => {
    if (!paymentResult?.reference) return;
    await copyValue(paymentResult.reference, 'Payment reference');
  };

  const bankTransfer = paymentResult
    ? getBankTransferDetails(paymentResult)
    : null;

  const paymentInstruction = paymentResult
    ? getPaymentInstruction(paymentResult)
    : null;

  const paymentExpiry = paymentResult
    ? getPaymentExpiry(paymentResult)
    : null;

  const authorizationType = paymentResult
    ? getAuthorizationType(paymentResult)
    : null;

  const paymentStatus = paymentResult?.status?.toLowerCase();
  const providerStatus = paymentResult?.providerStatus?.toLowerCase();

  const paymentFailed = paymentResult
    ? isFailedPayment(paymentResult)
    : false;

  const paymentSucceeded = paymentResult
    ? isSuccessfulPayment(paymentResult)
    : false;

  const paymentStatusLabel = paymentResult
    ? getPaymentStatusLabel(paymentResult)
    : '';

  const customerStatusMessage = paymentResult
    ? getPaymentStatusMessage(paymentResult)
    : '';

  return (
    <div className="min-h-screen bg-[#f1f1f1] font-sans text-gray-900 antialiased selection:bg-emerald-900/10 selection:text-emerald-900">
      <Header />

      <main>
        <section
          id="pricing"
          className="px-5 pb-16 pt-28 sm:px-8 sm:pb-20 sm:pt-32 lg:px-12 lg:pb-24 lg:pt-36"
        >
          <div className="mx-auto max-w-[1440px]">
            <div className="pt-10 sm:pt-14 lg:pt-16">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6 }}
              >
                <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gray-500">
                  Pricing
                </span>

                <h1 className="mt-5 max-w-6xl text-[clamp(3.2rem,8vw,8rem)] font-bold leading-[0.88] tracking-[-0.065em] text-gray-950">
                  Financial intelligence
                  <br />
                  <span className="text-emerald-900">
                    that grows with you.
                  </span>
                </h1>
              </motion.div>

              <motion.div
                className="mt-12 grid grid-cols-1 gap-8 border-t border-gray-300 pt-7 sm:grid-cols-[1fr_1.5fr] lg:mt-16"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.6, delay: 0.15 }}
              >
                <div>
                  <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-gray-400">
                    Pioneer cohort
                  </span>

                  <p className="mt-3 text-sm font-medium text-gray-900">
                    Early access pricing
                  </p>
                </div>

                <p className="max-w-2xl text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                  Start with the essentials for free. As your business grows,
                  get more ways to manage daily operations, understand your
                  cash flow, and make sense of your finances across currencies.
                  Every plan comes with Cash Vault capacity designed around
                  your business needs.
                </p>
              </motion.div>
            </div>
          </div>
        </section>

        <section className="bg-white px-5 pb-20 sm:px-8 lg:px-12 lg:pb-24">
          <div className="mx-auto max-w-[1440px]">
            <motion.div
              className="flex flex-wrap items-center justify-between gap-6 border-y border-gray-300 py-4"
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
            >
              <div className="flex items-center gap-1">
                <span className="mr-3 text-[9px] font-semibold uppercase tracking-[0.18em] text-gray-400">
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
                <span className="mr-3 text-[9px] font-semibold uppercase tracking-[0.18em] text-gray-400">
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

            <div className="mt-10 grid grid-cols-1 border-t border-gray-300 lg:grid-cols-3">
              {Object.entries(plans).map(([key, plan], index) => {
                const price = getPrice(plan);
                const isPaidPlan = key === 'pro' || key === 'premium';

                return (
                  <motion.div
                    key={key}
                    className={`flex h-full flex-col border-b border-gray-300 py-8 lg:min-h-[720px] lg:border-r lg:px-8 lg:py-10 ${
                      index === 2 ? 'lg:border-r-0' : ''
                    } ${plan.popular ? 'bg-[#f8faf9]' : 'bg-white'}`}
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.55, delay: index * 0.08 }}
                  >
                    <div className="flex items-start justify-between">
                      <span className="font-mono text-[10px] tracking-widest text-gray-400">
                        0{index + 1}
                      </span>

                      {plan.comingSoon ? (
                        <span className="rounded-full bg-gray-100 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.15em] text-gray-600">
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
                      <h2 className="text-2xl font-semibold tracking-[-0.025em] text-gray-950">
                        {plan.name}
                      </h2>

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

                    <ul className="mt-7 flex-1 space-y-3.5">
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

                    {isPaidPlan ? (
                      <motion.button
                        type="button"
                        disabled={plan.comingSoon}
                        onClick={() =>
                          openCheckout(key as PaidPlanKey)
                        }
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
                    ) : (
                      <motion.a
                        href={plan.url}
                        whileHover={{ x: 3 }}
                        className="mt-8 flex w-full items-center justify-between border-t border-gray-300 pt-4 text-xs font-semibold uppercase tracking-[0.12em] text-gray-600 transition-colors hover:border-emerald-900 hover:text-emerald-900"
                      >
                        <span>{plan.cta}</span>
                        <ArrowUpRight className="h-4 w-4" />
                      </motion.a>
                    )}
                  </motion.div>
                );
              })}
            </div>

            <motion.div
              className="mt-12 grid grid-cols-1 gap-8 border-y border-gray-300 py-8 md:grid-cols-[1fr_1.5fr] md:items-center"
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
            >
              <div>
                <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-900">
                  Flexible capacity
                </span>

                <h3 className="mt-3 text-2xl font-semibold tracking-[-0.035em] text-gray-950">
                  Room for more cash.
                </h3>

                <p className="mt-2 text-sm leading-6 text-gray-500">
                  Expand your Cash Vault setup as your business grows.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <div className="border-l-2 border-emerald-900 pl-5">
                  <p className="text-2xl font-semibold tracking-[-0.04em] text-gray-950">
                    ₦500
                  </p>

                  <p className="mt-1 text-xs font-medium text-gray-900">
                    Per additional Cash Vault
                  </p>

                  <p className="mt-2 text-xs leading-5 text-gray-500">
                    Add another independent physical cash record to organise
                    different locations, tills, or cash pools.
                  </p>
                </div>

                <div className="border-l-2 border-emerald-900 pl-5">
                  <p className="text-2xl font-semibold tracking-[-0.04em] text-gray-950">
                    ₦10
                  </p>

                  <p className="mt-1 text-xs font-medium text-gray-900">
                    Per additional 10,000 capacity
                  </p>

                  <p className="mt-2 text-xs leading-5 text-gray-500">
                    Retail Starter vaults can increase from 100,000 to 300,000
                      units in 10,000-unit blocks. Pricing is charged in Naira.
                  </p>
                </div>
              </div>
            </motion.div>

            <p className="mt-5 text-[10px] leading-5 text-gray-400">
              Cash Vault capacity is measured in the currency of each vault.
              Additional vaults cost ₦500 each; Retail Starter vaults can use
              paid capacity increments up to 300,000 units per vault.
            </p>
          </div>
        </section>

        <section className="bg-[#f1f1f1] px-5 py-20 sm:px-8 lg:px-12 lg:py-24">
          <div className="mx-auto max-w-[1440px]">
            <motion.div
              className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_1.5fr]"
              initial={{ opacity: 0, y: 15 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6 }}
            >
              <div>
                <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-900">
                  Compare plans
                </span>

                <h2 className="mt-5 max-w-xl text-3xl font-bold leading-[0.98] tracking-[-0.045em] text-gray-950 sm:text-5xl">
                  Start with the core.
                  <br />
                  <span className="text-emerald-900">
                    Scale when you need more.
                  </span>
                </h2>
              </div>

              <p className="max-w-2xl text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                Retail Starter gives you the tools to record transactions and
                understand your business finances. Growing Merchant adds team
                access, stronger day-to-day business visibility, and more Cash
                Vault capacity. Borderless Pro removes the standard Cash Vault
                capacity ceiling and adds multi-currency tools, financial
                exports, and AI-powered reports.
              </p>
            </motion.div>

            <div className="mt-14 overflow-x-auto border-y border-gray-300">
              <table className="w-full min-w-[850px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-gray-300">
                    <th className="px-4 py-5 text-[9px] font-semibold uppercase tracking-[0.18em] text-gray-400 sm:px-6">
                      Capability
                    </th>
                    <th className="px-4 py-5 text-center text-[9px] font-semibold uppercase tracking-[0.18em] text-gray-400 sm:px-6">
                      Retail Starter
                    </th>
                    <th className="bg-emerald-900/[0.025] px-4 py-5 text-center text-[9px] font-semibold uppercase tracking-[0.18em] text-emerald-900 sm:px-6">
                      Growing Merchant
                    </th>
                    <th className="px-4 py-5 text-center text-[9px] font-semibold uppercase tracking-[0.18em] text-gray-400 sm:px-6">
                      Borderless Pro
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-200">
                  {comparisonRows.map((row, index) => (
                    <motion.tr
                      key={row.feature}
                      className="group transition-colors hover:bg-white/60"
                      initial={{ opacity: 0 }}
                      whileInView={{ opacity: 1 }}
                      viewport={{ once: true }}
                      transition={{
                        duration: 0.35,
                        delay: index * 0.025,
                      }}
                    >
                      <td className="px-4 py-5 text-xs font-semibold text-gray-900 sm:px-6">
                        {row.feature}
                      </td>

                      <td className="px-4 py-5 text-center text-xs text-gray-500 sm:px-6">
                        {typeof row.free === 'boolean' ? (
                          row.free ? (
                            <Check className="mx-auto h-4 w-4 text-emerald-900" />
                          ) : (
                            <span className="text-gray-300">—</span>
                          )
                        ) : (
                          row.free
                        )}
                      </td>

                      <td className="bg-emerald-900/[0.025] px-4 py-5 text-center text-xs font-medium text-gray-700 sm:px-6">
                        {typeof row.pro === 'boolean' ? (
                          row.pro ? (
                            <Check className="mx-auto h-4 w-4 text-emerald-900" />
                          ) : (
                            <span className="text-gray-300">—</span>
                          )
                        ) : (
                          row.pro
                        )}
                      </td>

                      <td className="px-4 py-5 text-center text-xs text-gray-500 sm:px-6">
                        {typeof row.premium === 'boolean' ? (
                          row.premium ? (
                            <Check className="mx-auto h-4 w-4 text-emerald-900" />
                          ) : (
                            <span className="text-gray-300">—</span>
                          )
                        ) : (
                          row.premium
                        )}
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="mt-4 text-[10px] leading-5 text-gray-400">
              Capacity figures represent the standard included allowance per
              plan. Cash Vault add-ons are subject to the applicable
              additional purchase pricing.
            </p>
          </div>
        </section>

        <section className="bg-white px-5 py-20 sm:px-8 lg:px-12 lg:py-24">
          <div className="mx-auto max-w-[1440px]">
            <motion.div
              className="border-t border-gray-300 pt-8"
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
            >
              <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-gray-400">
                How the plans grow
              </span>

              <div className="mt-8 grid grid-cols-1 md:grid-cols-3">
                <div className="border-b border-gray-300 py-6 md:border-b-0 md:border-r md:pr-8">
                  <span className="font-mono text-[10px] tracking-widest text-gray-400">
                    01
                  </span>

                  <h3 className="mt-4 text-xl font-semibold tracking-[-0.025em] text-gray-950">
                    Experience Monietar
                  </h3>

                  <p className="mt-3 max-w-sm text-sm leading-6 text-gray-500">
                    Record income and expenses, import bank statements, keep
                    track of cash, and get a clearer picture of your business
                    money with 100,000 Cash Vault capacity.
                  </p>
                </div>

                <div className="border-b border-gray-300 py-6 md:border-b-0 md:border-r md:px-8">
                  <span className="font-mono text-[10px] tracking-widest text-emerald-900">
                    02
                  </span>

                  <h3 className="mt-4 text-xl font-semibold tracking-[-0.025em] text-gray-950">
                    Manage more
                  </h3>

                  <p className="mt-3 max-w-sm text-sm leading-6 text-gray-500">
                    Bring your team into daily operations, delegate activity
                    to shop assistants even when you are away, keep track of
                    stock, and manage up to 500,000 Cash Vault capacity as your
                    business grows.
                  </p>
                </div>

                <div className="py-6 md:pl-8">
                  <span className="font-mono text-[10px] tracking-widest text-gray-400">
                    03
                  </span>

                  <h3 className="mt-4 text-xl font-semibold tracking-[-0.025em] text-gray-950">
                    Go borderless
                  </h3>

                  <p className="mt-3 max-w-sm text-sm leading-6 text-gray-500">
                    Manage unlimited Cash Vault capacity, track money in
                    different currencies, record exchange rates, export
                    financial statements, and get AI voice reports in Pidgin
                    or English.
                  </p>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        <section className="bg-[#f1f1f1] px-5 py-12 sm:px-8 lg:px-12">
          <div className="mx-auto max-w-[1440px]">
            <div className="flex flex-col gap-6 border-t border-gray-300 pt-6 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                <span className="text-[10px] uppercase tracking-[0.12em] text-gray-400">
                  Manual records you control
                </span>
                <span className="text-[10px] uppercase tracking-[0.12em] text-gray-400">
                  Bank statement imports
                </span>
                <span className="text-[10px] uppercase tracking-[0.12em] text-gray-400">
                  Flexible Cash Vault capacity
                </span>
                <span className="text-[10px] uppercase tracking-[0.12em] text-gray-400">
                  Offline transaction syncing
                </span>
              </div>

              <p className="max-w-md text-[10px] leading-5 text-gray-400 md:text-right">
                * Subscriptions are processed in local currency. Additional
                Cash Vault purchases and capacity upgrades are priced
                separately in Naira.
              </p>
            </div>
          </div>
        </section>
      </main>

      <Footer />

      {checkoutOpen && selectedPlan && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-gray-950/60 px-4 py-6 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-title"
        >
          <div className="relative my-auto w-full max-w-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-gray-200 px-6 py-5 sm:px-8">
              <div>
                <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-900">
                  Monietar checkout
                </span>

                <h2
                  id="checkout-title"
                  className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-gray-950"
                >
                  {paymentResult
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
                disabled={checkoutLoading || authorizationLoading}
                aria-label="Close checkout"
                className="flex h-9 w-9 items-center justify-center text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 disabled:opacity-40"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[75vh] overflow-y-auto px-6 py-6 sm:px-8">
              {paymentResult ? (
                <div>
                  {/* Customer-facing payment status */}
                  <div
                    className={`flex items-start gap-3 border p-4 ${
                      paymentFailed
                        ? 'border-red-200 bg-red-50'
                        : paymentSucceeded
                          ? 'border-emerald-900/15 bg-emerald-900/[0.035]'
                          : 'border-amber-200 bg-amber-50'
                    }`}
                  >
                    {paymentFailed ? (
                      <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
                    ) : paymentSucceeded ? (
                      <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-900" />
                    ) : (
                      <Clock3 className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                    )}

                    <div>
                      <p
                        className={`text-sm font-semibold ${
                          paymentFailed
                            ? 'text-red-900'
                            : paymentSucceeded
                              ? 'text-emerald-900'
                              : 'text-amber-900'
                        }`}
                      >
                        {paymentStatusLabel}
                      </p>

                      <p className="mt-1 text-xs leading-5 text-gray-700">
                        {paymentFailed
                          ? customerStatusMessage
                          : paymentSucceeded
                            ? customerStatusMessage
                            : authorizationType
                              ? customerStatusMessage
                              : paymentMessage || customerStatusMessage}
                      </p>
                    </div>
                  </div>

                  {paymentResult.reference && (
                    <div className="mt-6 border border-gray-200 p-4">
                      <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-gray-400">
                        Payment reference
                      </p>

                      <div className="mt-2 flex items-center justify-between gap-3">
                        <code className="break-all text-sm font-semibold text-gray-950">
                          {paymentResult.reference}
                        </code>

                        <button
                          type="button"
                          onClick={copyReference}
                          className="flex shrink-0 items-center gap-2 text-xs font-medium text-emerald-900 hover:text-emerald-700"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          {copiedField === 'Payment reference'
                            ? 'Copied'
                            : 'Copy'}
                        </button>
                      </div>
                    </div>
                  )}

                  {paymentResult.amount !== undefined && (
                    <div className="mt-4 flex items-center justify-between border-b border-gray-200 py-4">
                      <span className="text-xs text-gray-500">
                        Payment amount
                      </span>

                      <span className="text-lg font-semibold text-gray-950">
                        {paymentResult.currency === 'NGN' ? '₦' : ''}
                        {Number(paymentResult.amount).toLocaleString()}
                        {paymentResult.currency === 'XOF' ? ' XOF' : ''}
                      </span>
                    </div>
                  )}

                  {/* Card PIN / OTP authorization */}
                  {paymentMethodUsed === 'card' &&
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
                  {paymentMethodUsed === 'card' && paymentFailed && (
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
                  {paymentMethodUsed === 'bank_transfer' &&
                    bankTransfer &&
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
                              {bankTransfer.account_bank_name}
                            </p>
                          </div>

                          <div className="border-y border-gray-200 py-4">
                            <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-gray-400">
                              Account number
                            </p>

                            <div className="mt-2 flex items-center justify-between gap-3">
                              <p className="break-all font-mono text-2xl font-bold tracking-[0.06em] text-gray-950">
                                {bankTransfer.account_number}
                              </p>

                              <button
                                type="button"
                                onClick={() =>
                                  copyValue(
                                    bankTransfer.account_number!,
                                    'Account number'
                                  )
                                }
                                className="flex shrink-0 items-center gap-2 text-xs font-semibold text-emerald-900 hover:text-emerald-700"
                              >
                                <Copy className="h-4 w-4" />
                                {copiedField === 'Account number'
                                  ? 'Copied'
                                  : 'Copy'}
                              </button>
                            </div>
                          </div>

                          {bankTransfer.account_name && (
                            <div>
                              <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-gray-400">
                                Account name
                              </p>

                              <p className="mt-1 text-sm font-semibold text-gray-950">
                                {bankTransfer.account_name}
                              </p>
                            </div>
                          )}

                          {bankTransfer.customer_reference && (
                            <div>
                              <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-gray-400">
                                Customer reference
                              </p>

                              <p className="mt-1 break-all font-mono text-sm font-semibold text-gray-950">
                                {bankTransfer.customer_reference}
                              </p>
                            </div>
                          )}

                          {bankTransfer.reference && (
                            <div>
                              <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-gray-400">
                                Transfer reference
                              </p>

                              <p className="mt-1 break-all font-mono text-sm font-semibold text-gray-950">
                                {bankTransfer.reference}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                  {paymentMethodUsed === 'bank_transfer' &&
                    !bankTransfer &&
                    !paymentFailed &&
                    !paymentSucceeded && (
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
                  {paymentMethodUsed === 'card' &&
                    !authorizationType &&
                    !paymentFailed && (
                      <div
                        className={`mt-6 border p-4 ${
                          paymentSucceeded
                            ? 'border-emerald-900/15 bg-emerald-900/[0.035]'
                            : 'border-gray-200 bg-gray-50'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          {paymentSucceeded ? (
                            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-900" />
                          ) : (
                            <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-emerald-900" />
                          )}

                          <div>
                            <p className="text-xs font-semibold text-gray-900">
                              {paymentSucceeded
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

                  {paymentInstruction && !paymentFailed && (
                    <div className="mt-5 border border-gray-200 bg-gray-50 p-4">
                      <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-gray-500">
                        {paymentMethodUsed === 'card'
                          ? 'Payment instructions'
                          : 'Transfer instructions'}
                      </p>

                      <p className="mt-2 whitespace-pre-wrap text-xs leading-6 text-gray-700">
                        {paymentInstruction}
                      </p>
                    </div>
                  )}

                  {paymentMethodUsed === 'card' && (
                    <div className="mt-4 text-[10px] leading-5 text-gray-400">
                      Payment status: {paymentStatusLabel}
                    </div>
                  )}

                  <p className="mt-6 text-xs leading-6 text-gray-500">
                    {paymentSucceeded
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
                        {getPrice(plans[selectedPlan]).amount.toLocaleString()}
                        {currency === 'XOF' ? ' CFA' : ''}
                        <span className="ml-1 text-xs font-normal text-gray-400">
                          {getPrice(plans[selectedPlan]).period}
                        </span>
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleCheckout} className="space-y-5">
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
                            value={checkoutForm.firstName}
                            onChange={(event) =>
                              updateCheckoutField(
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
                            value={checkoutForm.lastName}
                            onChange={(event) =>
                              updateCheckoutField(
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
                            value={checkoutForm.addressLine1}
                            onChange={(event) =>
                              updateCheckoutField(
                                'addressLine1',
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
                              value={checkoutForm.city}
                              onChange={(event) =>
                                updateCheckoutField(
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
                              value={checkoutForm.state}
                              onChange={(event) =>
                                updateCheckoutField(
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
                              value={checkoutForm.postalCode}
                              onChange={(event) =>
                                updateCheckoutField(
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
                              value={checkoutForm.country}
                              onChange={(event) =>
                                updateCheckoutField(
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
                            value={checkoutForm.phoneCountryCode}
                            onChange={(event) =>
                              updateCheckoutField(
                                'phoneCountryCode',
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
                            value={checkoutForm.phoneNumber}
                            onChange={(event) =>
                              updateCheckoutField(
                                'phoneNumber',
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
                              value={cardForm.number}
                              onChange={(event) =>
                                updateCardField(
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
                                value={cardForm.expiryMonth}
                                onChange={(event) =>
                                  updateCardField(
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
                                value={cardForm.expiryYear}
                                onChange={(event) =>
                                  updateCardField(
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
                                value={cardForm.cvv}
                                onChange={(event) =>
                                  updateCardField(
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
                        checkoutLoading ||
                        (currency !== 'NGN' &&
                          paymentMethod === 'bank_transfer')
                      }
                      className="flex w-full items-center justify-center gap-2 bg-emerald-900 px-5 py-4 text-xs font-semibold uppercase tracking-[0.14em] text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {checkoutLoading ? (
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

              {checkoutError && paymentResult && (
                <div
                  role="alert"
                  className="mt-5 border border-red-200 bg-red-50 px-4 py-3 text-xs leading-5 text-red-700"
                >
                  {checkoutError}
                </div>
              )}

              {paymentResult && (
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
    </div>
  );
}