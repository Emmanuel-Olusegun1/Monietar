import 'server-only';

import { supabaseAdmin } from '@/lib/supabase/admin';

export type PlanKey =
  | 'retail_starter'
  | 'growing_merchant'
  | 'borderless_pro';

export const PLAN_FEATURES = [
  'team_access',
  'end_of_day_summary',
  'low_stock_email_alerts',
  'inventory_restock_suggestions',
  'inventory_movement_analytics',
  'live_profit_loss',
  'detailed_cash_flow',
  'advanced_analytics',
  'cash_vault_capacity_500k',
  'watermark_free_receipts',
  'unlimited_bank_transactions',
  'unlimited_cash_vault_capacity',
  'dual_currency_ledger',
  'exchange_rate_history',
  'financial_statement_exports',
  'ai_accounting_assistant',
  'ai_voice_reports',
] as const;

export type PlanFeature = (typeof PLAN_FEATURES)[number];

export type PlanAccess = {
  plan: PlanKey;
  features: Record<PlanFeature, boolean>;
  subscription: {
    id: string;
    plan: PlanKey;
    billing_cycle: 'monthly' | 'yearly';
    currency: string;
    amount: number;
    status: string;
    starts_at: string | null;
    ends_at: string | null;
    cancelled_at: string | null;
  } | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPlanKey(value: unknown): value is PlanKey {
  return (
    value === 'retail_starter' ||
    value === 'growing_merchant' ||
    value === 'borderless_pro'
  );
}

export async function getPlanAccessForUser(
  userId: string,
): Promise<PlanAccess> {
  const { data, error } = await supabaseAdmin.rpc(
    'get_plan_access_for_user',
    { p_user_id: userId },
  );

  if (error) {
    console.error('Plan access lookup failed:', {
      userId,
      message: error.message,
    });
    throw new Error('Unable to verify your current plan.');
  }

  if (!isRecord(data) || !isPlanKey(data.plan) || !isRecord(data.features)) {
    throw new Error('Plan access returned an invalid response.');
  }

  const planFeatures = data.features;
  const features = Object.fromEntries(
    PLAN_FEATURES.map((feature) => [
      feature,
      planFeatures[feature] === true,
    ]),
  ) as Record<PlanFeature, boolean>;

  let subscription: PlanAccess['subscription'] = null;
  if (data.subscription !== null && data.subscription !== undefined) {
    if (
      !isRecord(data.subscription) ||
      !isPlanKey(data.subscription.plan) ||
      typeof data.subscription.id !== 'string' ||
      typeof data.subscription.billing_cycle !== 'string' ||
      typeof data.subscription.amount !== 'number'
    ) {
      throw new Error('Plan access returned invalid subscription details.');
    }

    subscription = {
      id: data.subscription.id,
      plan: data.subscription.plan,
      billing_cycle:
        data.subscription.billing_cycle === 'yearly' ? 'yearly' : 'monthly',
      currency:
        typeof data.subscription.currency === 'string'
          ? data.subscription.currency
          : 'NGN',
      amount: data.subscription.amount,
      status:
        typeof data.subscription.status === 'string'
          ? data.subscription.status
          : 'active',
      starts_at:
        typeof data.subscription.starts_at === 'string'
          ? data.subscription.starts_at
          : null,
      ends_at:
        typeof data.subscription.ends_at === 'string'
          ? data.subscription.ends_at
          : null,
      cancelled_at:
        typeof data.subscription.cancelled_at === 'string'
          ? data.subscription.cancelled_at
          : null,
    };
  }

  return {
    plan: data.plan,
    features,
    subscription,
  };
}

export async function hasPlanFeatureForUser(
  userId: string,
  feature: PlanFeature,
): Promise<boolean> {
  const { data, error } = await supabaseAdmin.rpc(
    'has_plan_feature_for_user',
    {
      p_user_id: userId,
      p_feature_key: feature,
    },
  );

  if (error) {
    console.error('Plan feature check failed:', {
      userId,
      feature,
      message: error.message,
    });
    throw new Error('Unable to verify access to this feature.');
  }

  if (typeof data !== 'boolean') {
    throw new Error('Plan feature check returned an invalid response.');
  }

  return data;
}
