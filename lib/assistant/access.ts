
import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const ASSISTANT_MODULES = [
  'overview',
  'cash_vault',
  'inventory',
  'sales',
  'transactions',
  'reports',
] as const;

export type AssistantModule = (typeof ASSISTANT_MODULES)[number];

export type AssistantPermission = {
  module: AssistantModule;
  can_view: boolean;
  can_create: boolean;
  can_update: boolean;
  can_delete: boolean;
};

export type AssistantAccessContext = {
  userId: string;
  email: string;
  businessId: string;
  businessName: string;
  membershipId: string;
  role: string;
  permissions: AssistantPermission[];
};

export type AssistantAccessResult =
  | {
      success: true;
      context: AssistantAccessContext;
    }
  | {
      success: false;
      status: number;
      message: string;
    };

const ASSISTANT_ALLOWED_ACTIONS: Record<
    AssistantModule,
    Pick<AssistantPermission, 'can_view' | 'can_create' | 'can_update' | 'can_delete'>
> = {
    overview: {
      can_view: false,
      can_create: false,
      can_update: false,
      can_delete: false,
    },
    cash_vault: {
      can_view: false,
      can_create: false,
      can_update: false,
      can_delete: false,
    },
    inventory: {
      can_view: true,
      can_create: false,
      can_update: false,
      can_delete: false,
    },
    sales: {
      can_view: true,
      can_create: true,
      can_update: false,
      can_delete: false,
    },
    transactions: {
      can_view: true,
      can_create: false,
      can_update: false,
      can_delete: false,
    },
    reports: {
      can_view: false,
      can_create: false,
      can_update: false,
      can_delete: false,
    },
};

const denied = (
  message: string,
  status = 403,
): AssistantAccessResult => ({
  success: false,
  status,
  message,
});

export async function getAssistantAccess(): Promise<AssistantAccessResult> {
  try {
    // Always authenticate with the user's own session first.
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return denied('Authentication required.', 401);
    }

    if (user.user_metadata?.account_type !== 'team_assistant') {
      return denied('This account is not an assistant account.');
    }

    // Resolve the assistant's accepted business membership.
    const { data: memberships, error: membershipError } =
      await supabaseAdmin
        .from('business_members')
        .select(
          'id, business_id, role, is_owner, accepted_at, disabled_at, removed_at',
        )
        .eq('user_id', user.id)
        .eq('is_owner', false)
        .not('accepted_at', 'is', null)
        .is('disabled_at', null)
        .is('removed_at', null)
        .limit(2);

    if (membershipError) {
      console.error(
        'Assistant membership lookup failed:',
        membershipError,
      );

      return denied('Unable to verify assistant membership.', 500);
    }

    if (!memberships?.length) {
      return denied('No accepted business membership was found.');
    }

    // An assistant must not silently choose between multiple businesses.
    if (memberships.length !== 1) {
      return denied(
        'This assistant account has multiple business memberships. Contact the business owner.',
      );
    }

    const membership = memberships[0];

    // Confirm that the business still exists and is active.
    const { data: business, error: businessError } =
      await supabaseAdmin
        .from('businesses')
        .select('id, name, owner_id, is_active')
        .eq('id', membership.business_id)
        .maybeSingle();

    if (businessError) {
      console.error(
        'Assistant business lookup failed:',
        businessError,
      );

      return denied('Unable to verify the business.', 500);
    }

    if (!business || business.is_active !== true) {
      return denied('This business is currently unavailable.');
    }

    const { data: subscriptions, error: subscriptionError } =
      await supabaseAdmin
        .from('subscriptions')
        .select('plan, status, starts_at, ends_at')
        .eq('user_id', business.owner_id)
        .eq('status', 'active')
        .in('plan', ['growing_merchant', 'borderless_pro'])
        .order('created_at', { ascending: false })
        .limit(10);

    if (subscriptionError) {
      console.error(
        'Assistant subscription lookup failed:',
        subscriptionError,
      );

      return denied('Unable to verify the business subscription.', 500);
    }

    const now = Date.now();
    const eligibleSubscription = (subscriptions ?? []).some(
      (subscription) => {
        const startsAt = subscription.starts_at
          ? new Date(subscription.starts_at).getTime()
          : 0;
        const endsAt = subscription.ends_at
          ? new Date(subscription.ends_at).getTime()
          : null;

        return startsAt <= now && (endsAt === null || endsAt > now);
      },
    );

    if (!eligibleSubscription) {
      return denied('The business team plan is not active.', 403);
    }

    const permissions: AssistantPermission[] =
      ASSISTANT_MODULES.map((module) => {
        return {
          module,
          ...ASSISTANT_ALLOWED_ACTIONS[module],
        };
      });

    return {
      success: true,
      context: {
        userId: user.id,
        email: user.email ?? '',
        businessId: membership.business_id,
        businessName: business.name,
        membershipId: membership.id,
        role: membership.role,
        permissions,
      },
    };
  } catch (error) {
    console.error('Unexpected assistant access error:', error);

    return denied('Unable to verify assistant access.', 500);
  }
}

export function hasAssistantPermission(
  permissions: AssistantPermission[],
  module: AssistantModule,
  action: keyof Omit<AssistantPermission, 'module'>,
): boolean {
  return (
    permissions.find((permission) => permission.module === module)?.[
      action
    ] === true
  );
}

