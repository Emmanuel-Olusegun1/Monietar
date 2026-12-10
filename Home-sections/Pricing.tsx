
'use client';

import { motion } from 'framer-motion';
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
} from 'lucide-react';

type Currency = 'NGN' | 'XOF';
type BillingPeriod = 'monthly' | 'yearly';

type PlanKey = 'free' | 'pro' | 'premium';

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
      '1 Independent Physical Cash Vault with 100,000 units of capacity',
      'Additional Cash Vaults available through PAYG',
      'Additional capacity upgrades available through PAYG',
      'Basic local product catalog & sales summaries',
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
      '500,000 units of Cash Vault capacity per vault',
      'Team access for shop assistants to help manage daily business activity, even when you are away',
      'Live, instant Profit & Loss (P&L) dashboard views',
      'Automated inventory tracking & running-low stock alerts',
      'Deeper cash-flow visibility for daily operations',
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
      'Unlimited Cash Vault capacity per vault',
      'Unlimited monthly transactions across all channels',
      'Dual-Currency Ledger Engine (Naira ⇄ CFA Franc)',
      'NGN ⇄ CFA currency tracking with parallel-market reference rates',
      '1-Tap audit-ready financial statement exports (PDF/Excel)',
      'Custom AI Accounting Chatbot assistance',
      'Weekly AI Voice Report Card summaries (Pidgin or English)',
      'Dedicated account priority channels',
    ],
    cta: 'Lock In 50% Discount',
    popular: false,
    discounted: true,
    url: '#waitlist-section',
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

function getObjectValue(
  value: unknown,
  key: string
): unknown {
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

function normalizeCheckoutResponse(
  result: PaymentApiResponse,
  fallbackAmount: number,
  fallbackCurrency: Currency
): CheckoutResult {
  // Normalize both the nested payment object and the top-level response
  // into a string-keyed record. Flutterwave may return camelCase or
  // snake_case fields, so access them through the safe helper below.
  const payment: Record<string, unknown> =
    result.payment && typeof result.payment === 'object'
      ? result.payment
      : (result as unknown as Record<string, unknown>);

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
    fallbackAmount
  );

  const amount = Number(rawAmount);

  const rawCurrency = getFirstValue(
    getObjectValue(payment, 'currency'),
    fallbackCurrency
  );

  const currency = isCurrency(rawCurrency)
    ? rawCurrency
    : fallbackCurrency;

  return {
    reference,
    amount: Number.isFinite(amount) ? amount : fallbackAmount,
    currency,
    status: getValue(getObjectValue(payment, 'status')) || 'pending',

    redirectUrl: getValue(
      getFirstValue(
        getObjectValue(payment, 'redirectUrl'),
        getObjectValue(payment, 'redirect_url'),
        getObjectValue(nextAction, 'redirect_url'),
        getObjectValue(nextAction, 'redirectUrl')
      )
    ) || null,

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

    expiresAt: getValue(
      getFirstValue(
        getObjectValue(payment, 'expiresAt'),
        getObjectValue(payment, 'expires_at')
      )
    ) || null,
  };
}

function renderTransferDetails(
  value: unknown
): ReactNode {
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

  const [submitting, setSubmitting] = useState(false);

  const [checkoutError, setCheckoutError] = useState('');

  const [checkoutResult, setCheckoutResult] =
    useState<CheckoutResult | null>(null);

  const [copied, setCopied] = useState(false);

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

  const updateCustomer = (
    field: keyof CustomerDetails,
    value: string
  ) => {
    setCustomer((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const openCheckout = (planKey: PlanKey) => {
    if (planKey === 'free') {
      window.location.href = '#waitlist-section';
      return;
    }

    setSelectedPlan(planKey);
    setCustomer(initialCustomer);
    setCheckoutError('');
    setCheckoutResult(null);
    setCopied(false);
  };

  const closeCheckout = () => {
    if (submitting) return;

    setSelectedPlan(null);
    setCheckoutError('');
    setCheckoutResult(null);
    setCopied(false);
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
    setCheckoutResult(null);

    if (currency !== 'NGN') {
      setCheckoutError(
        'XOF checkout is not available through the current bank-transfer integration. Please switch to NGN to continue.'
      );
      return;
    }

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
      setCheckoutError(
        'Please complete all required billing details before continuing.'
      );
      return;
    }

    if (!/^[A-Za-z]{2}$/.test(customer.country.trim())) {
      setCheckoutError(
        'Enter a valid two-letter country code, such as NG.'
      );
      return;
    }

    if (!/^\d{1,3}$/.test(customer.countryCode.trim())) {
      setCheckoutError(
        'Enter a valid phone country code, without the plus sign.'
      );
      return;
    }

    if (!/^\d{7,10}$/.test(customer.phone.trim())) {
      setCheckoutError(
        'Enter a valid phone number using 7–10 digits, without the country code.'
      );
      return;
    }

    setSubmitting(true);

    try {
      const productCode =
        selectedPlan === 'pro'
          ? 'growing_merchant'
          : 'borderless_pro';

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

                // Postal code is optional.
                // The backend should apply its own provider fallback.
                postal_code: customer.postalCode.trim() || '',

                country: customer.country.trim().toUpperCase(),
              },

              phone: {
                country_code: customer.countryCode.trim(),
                number: customer.phone.trim(),
              },
            },

            paymentMethod: {
              type: 'bank_transfer',
            },
          }),
          cache: 'no-store',
        }
      );

      const result =
        (await response.json()) as PaymentApiResponse;

      if (!response.ok || !result.success) {
        throw new Error(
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

      if (checkout.redirectUrl) {
        window.location.assign(checkout.redirectUrl);
      }
    } catch (error) {
      console.error(
        'Monietar checkout initialization failed:',
        error
      );

      setCheckoutError(
        error instanceof Error
          ? error.message
          : 'Unable to start checkout. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const copyReference = async () => {
    if (!checkoutResult?.reference) return;

    try {
      await navigator.clipboard.writeText(
        checkoutResult.reference
      );

      setCopied(true);
    } catch {
      setCheckoutError(
        'Unable to copy the reference. Please copy it manually.'
      );
    }
  };

  const transferDetails =
    checkoutResult?.paymentInstruction ??
    checkoutResult?.bankTransfer ??
    null;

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

                      {plan.popular && (
                        <span className="text-[9px] font-semibold uppercase tracking-[0.15em] text-emerald-900">
                          Most Popular
                        </span>
                      )}

                      {plan.discounted && !plan.popular && (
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
                      {price.originalAmount !== null &&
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

                      {billingPeriod === 'yearly' &&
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
                      onClick={() => openCheckout(key)}
                      whileHover={{ x: 3 }}
                      className={`mt-8 flex w-full items-center justify-between border-t pt-4 text-left text-xs font-semibold uppercase tracking-[0.12em] transition-colors ${
                        plan.popular
                          ? 'border-emerald-900 text-emerald-900'
                          : 'border-gray-300 text-gray-600 hover:border-emerald-900 hover:text-emerald-900'
                      }`}
                    >
                      <span>{plan.cta}</span>
                      <ArrowUpRight className="h-4 w-4" />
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
                Every Retail Starter account comes with one independent physical
                Cash Vault. Growing Merchant increases the standard capacity,
                while Borderless Pro removes the capacity ceiling. Additional
                vaults are available separately.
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
                    Starter users can increase the balance capacity of a vault
                    in additional blocks of 10,000 units of its selected currency.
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
                  Units per vault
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
                  Units per vault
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
                  Capacity per vault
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
              denominated in Nigerian Naira. Capacity is measured in the
              individual vault's selected currency. Growing Merchant and
              Borderless Pro capacity allowances are included in their respective
              subscriptions.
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

      {/* Checkout Modal */}
      {selectedPlan &&
        selectedPlanDetails &&
        selectedPrice && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-gray-950/60 px-4 py-6 backdrop-blur-sm"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                closeCheckout();
              }
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="checkout-title"
              className="relative my-auto w-full max-w-2xl bg-white shadow-2xl"
            >
              {/* Modal Header */}
              <div className="flex items-start justify-between border-b border-gray-200 px-6 py-5 sm:px-8">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-900">
                    Monietar Checkout
                  </p>

                  <h2
                    id="checkout-title"
                    className="mt-2 text-xl font-semibold tracking-tight text-gray-950"
                  >
                    {checkoutResult
                      ? 'Payment instructions'
                      : 'Complete your details'}
                  </h2>

                  <p className="mt-1 text-xs text-gray-500">
                    {selectedPlanDetails.name} ·{' '}
                    {billingPeriod === 'yearly'
                      ? 'Yearly billing'
                      : 'Monthly billing'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={closeCheckout}
                  disabled={submitting}
                  aria-label="Close checkout"
                  className="p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <X size={19} />
                </button>
              </div>

              {/* Modal Body */}
              <div className="max-h-[75vh] overflow-y-auto px-6 py-6 sm:px-8">
                {!checkoutResult ? (
                  <>
                    {/* Order Summary */}
                    <div className="mb-7 border border-gray-200 p-4">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-400">
                            Selected plan
                          </p>

                          <p className="mt-2 text-sm font-semibold text-gray-950">
                            {selectedPlanDetails.name}
                          </p>

                          <p className="mt-1 text-xs text-gray-500">
                            {billingPeriod === 'yearly'
                              ? 'Annual subscription'
                              : 'Monthly subscription'}
                          </p>
                        </div>

                        <div className="text-right">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-400">
                            Amount due
                          </p>

                          <p className="mt-2 text-xl font-semibold tracking-tight text-gray-950">
                            {formatMoney(selectedPrice.amount, currency)}
                          </p>

                          <p className="mt-1 text-xs text-gray-500">
                            {selectedPrice.period}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* XOF Notice */}
                    {currency === 'XOF' && (
                      <div className="mb-6 flex gap-3 border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-800">
                        <AlertCircle
                          size={17}
                          className="mt-0.5 shrink-0"
                        />

                        <p>
                          XOF bank transfer is not supported by the current
                          checkout integration. Switch to NGN to continue.
                        </p>
                      </div>
                    )}

                    {/* Personal Details */}
                    <div className="mb-5">
                      <h3 className="text-sm font-semibold text-gray-950">
                        Personal details
                      </h3>

                      <p className="mt-1 text-xs leading-5 text-gray-500">
                        Enter your billing information to create your payment
                        request.
                      </p>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">
                          First name *
                        </label>

                        <input
                          value={customer.firstName}
                          onChange={(event) =>
                            updateCustomer('firstName', event.target.value)
                          }
                          autoComplete="given-name"
                          placeholder="First name"
                          className="w-full border border-gray-300 px-3 py-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-emerald-900"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">
                          Last name *
                        </label>

                        <input
                          value={customer.lastName}
                          onChange={(event) =>
                            updateCustomer('lastName', event.target.value)
                          }
                          autoComplete="family-name"
                          placeholder="Last name"
                          className="w-full border border-gray-300 px-3 py-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-emerald-900"
                        />
                      </div>
                    </div>

                    {/* Billing Address */}
                    <div className="mb-5 mt-7">
                      <h3 className="text-sm font-semibold text-gray-950">
                        Billing address
                      </h3>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">
                          Address line *
                        </label>

                        <input
                          value={customer.address}
                          onChange={(event) =>
                            updateCustomer('address', event.target.value)
                          }
                          autoComplete="street-address"
                          placeholder="Street address"
                          className="w-full border border-gray-300 px-3 py-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-emerald-900"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">
                          City *
                        </label>

                        <input
                          value={customer.city}
                          onChange={(event) =>
                            updateCustomer('city', event.target.value)
                          }
                          autoComplete="address-level2"
                          placeholder="City"
                          className="w-full border border-gray-300 px-3 py-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-emerald-900"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">
                          State / Province *
                        </label>

                        <input
                          value={customer.state}
                          onChange={(event) =>
                            updateCustomer('state', event.target.value)
                          }
                          autoComplete="address-level1"
                          placeholder="State or province"
                          className="w-full border border-gray-300 px-3 py-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-emerald-900"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">
                          Postal code{' '}
                          <span className="font-normal text-gray-400">
                            (optional)
                          </span>
                        </label>

                        <input
                          value={customer.postalCode}
                          onChange={(event) =>
                            updateCustomer('postalCode', event.target.value)
                          }
                          autoComplete="postal-code"
                          placeholder="Postal code (optional)"
                          className="w-full border border-gray-300 px-3 py-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-emerald-900"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">
                          Country *
                        </label>

                        <input
                          value={customer.country}
                          onChange={(event) =>
                            updateCustomer(
                              'country',
                              event.target.value.toUpperCase().slice(0, 2)
                            )
                          }
                          autoComplete="country"
                          maxLength={2}
                          placeholder="NG"
                          className="w-full border border-gray-300 px-3 py-3 text-sm uppercase text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-emerald-900"
                        />
                      </div>
                    </div>

                    {/* Phone */}
                    <div className="mb-5 mt-7">
                      <h3 className="text-sm font-semibold text-gray-950">
                        Phone number
                      </h3>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-[120px_1fr]">
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">
                          Dial code *
                        </label>

                        <input
                          value={customer.countryCode}
                          onChange={(event) =>
                            updateCustomer(
                              'countryCode',
                              event.target.value.replace(/\D/g, '').slice(0, 3)
                            )
                          }
                          placeholder="234"
                          className="w-full border border-gray-300 px-3 py-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-emerald-900"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-gray-700">
                          Phone number *
                        </label>

                        <input
                          value={customer.phone}
                          onChange={(event) =>
                            updateCustomer(
                              'phone',
                              event.target.value.replace(/\D/g, '').slice(0, 10)
                            )
                          }
                          autoComplete="tel-national"
                          placeholder="8012345678"
                          className="w-full border border-gray-300 px-3 py-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-emerald-900"
                        />
                      </div>
                    </div>

                    {/* Payment Method */}
                    <div className="mt-7">
                      <h3 className="text-sm font-semibold text-gray-950">
                        Payment method
                      </h3>

                      <div className="mt-3 border border-gray-200 p-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center bg-gray-50 text-emerald-900">
                            <Wallet size={19} />
                          </div>

                          <div>
                            <p className="text-sm font-semibold text-gray-900">
                              Bank transfer · NGN
                            </p>

                            <p className="mt-1 text-xs leading-5 text-gray-500">
                              Your registered Monietar account email will be
                              used for payment identification.
                            </p>
                          </div>

                          <CheckCircle2
                            size={18}
                            className="ml-auto shrink-0 text-emerald-800"
                          />
                        </div>

                        <div className="mt-4 border-t border-gray-100 pt-3">
                          <p className="text-[10px] leading-5 text-gray-400">
                            No card details are required. Transfer instructions
                            will be provided after your payment request is
                            initialized.
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Error */}
                    {checkoutError && (
                      <div
                        role="alert"
                        className="mt-5 flex gap-2 border border-red-100 bg-red-50 p-3 text-xs leading-5 text-red-700"
                      >
                        <AlertCircle
                          size={16}
                          className="mt-0.5 shrink-0"
                        />
                        {checkoutError}
                      </div>
                    )}

                    {/* Submit */}
                    <button
                      type="button"
                      onClick={initializeCheckout}
                      disabled={submitting || currency !== 'NGN'}
                      className="mt-7 flex w-full items-center justify-center gap-2 bg-emerald-950 px-5 py-4 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {submitting ? (
                        <>
                          <Loader2
                            size={17}
                            className="animate-spin"
                          />
                          Initialising payment...
                        </>
                      ) : (
                        <>
                          Continue to payment
                          <ArrowUpRight size={17} />
                        </>
                      )}
                    </button>

                    <p className="mt-4 text-center text-[10px] leading-5 text-gray-400">
                      Your subscription is activated only after payment
                      verification and successful account fulfilment.
                    </p>
                  </>
                ) : (
                  <>
                    {/* Payment Created */}
                    <div className="flex items-start gap-3 border border-emerald-100 bg-emerald-50 p-4">
                      <ShieldCheck
                        size={21}
                        className="mt-0.5 shrink-0 text-emerald-800"
                      />

                      <div>
                        <p className="text-sm font-semibold text-emerald-950">
                          Payment request created
                        </p>

                        <p className="mt-1 text-xs leading-5 text-emerald-800">
                          Your payment request has been initialized. Follow the
                          transfer instructions below to complete payment.
                        </p>
                      </div>
                    </div>

                    {/* Reference */}
                    <div className="mt-5 border border-gray-200 p-4">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                        Payment reference
                      </p>

                      <div className="mt-2 flex items-center justify-between gap-3">
                        <p className="break-all font-mono text-sm font-semibold text-gray-950">
                          {checkoutResult.reference}
                        </p>

                        <button
                          type="button"
                          onClick={copyReference}
                          className="flex shrink-0 items-center gap-1.5 border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 transition hover:bg-gray-50"
                        >
                          {copied ? (
                            <CheckCircle2 size={14} />
                          ) : (
                            <Copy size={14} />
                          )}

                          {copied ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>

                    {/* Payment Amount */}
                    <div className="mt-4 flex items-center justify-between border-b border-gray-200 py-4">
                      <div>
                        <p className="text-xs text-gray-500">
                          Payment amount
                        </p>

                        <p className="mt-1 text-sm font-medium text-gray-950">
                          {selectedPlanDetails.name}
                        </p>
                      </div>

                      <p className="text-lg font-semibold text-gray-950">
                        {formatMoney(
                          checkoutResult.amount,
                          checkoutResult.currency
                        )}
                      </p>
                    </div>

                    {/* Transfer Instructions */}
                    <div className="mt-6">
                      <h3 className="mb-3 text-sm font-semibold text-gray-950">
                        Transfer instructions
                      </h3>

                      {transferDetails ? (
                        <div className="border border-gray-200 bg-gray-50 p-4">
                          {renderTransferDetails(transferDetails)}
                        </div>
                      ) : (
                        <div className="border border-gray-200 bg-gray-50 p-4 text-xs leading-5 text-gray-600">
                          Your payment request has been created, but the
                          payment provider did not return transfer instructions.
                          Keep your payment reference and check your payment
                          status before attempting another payment.
                        </div>
                      )}
                    </div>

                    {/* Additional Details */}
                    {checkoutResult.additionalFields && (
                      <div className="mt-5">
                        <h3 className="mb-3 text-sm font-semibold text-gray-950">
                          Additional payment details
                        </h3>

                        <div className="border border-gray-200 p-4">
                          {renderTransferDetails(
                            checkoutResult.additionalFields
                          )}
                        </div>
                      </div>
                    )}

                    {/* Expiry */}
                    {checkoutResult.expiresAt && (
                      <p className="mt-4 text-[10px] leading-5 text-gray-400">
                        Payment request expiry:{' '}
                        {new Date(
                          checkoutResult.expiresAt
                        ).toLocaleString()}
                      </p>
                    )}

                    {/* Verify Payment */}
                    <a
                      href={`/dashboard/billing/payment-result?reference=${encodeURIComponent(
                        checkoutResult.reference
                      )}`}
                      className="mt-7 flex w-full items-center justify-center gap-2 bg-emerald-950 px-5 py-4 text-sm font-semibold text-white transition hover:bg-emerald-900"
                    >
                      I've made the transfer — verify payment
                      <ExternalLink size={16} />
                    </a>

                    <button
                      type="button"
                      onClick={() => {
                        setCheckoutResult(null);
                        setCheckoutError('');
                      }}
                      className="mt-3 w-full border border-gray-200 px-5 py-3 text-sm font-medium text-gray-600 transition hover:bg-gray-50"
                    >
                      Back to billing details
                    </button>

                    <p className="mt-4 text-center text-[10px] leading-5 text-gray-400">
                      Your subscription is not active until Flutterwave
                      confirms payment and account fulfilment is completed.
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
    </>
  );
}
