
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
        .select('id, business_id, role, is_owner, accepted_at')
        .eq('user_id', user.id)
        .eq('is_owner', false)
        .not('accepted_at', 'is', null)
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
        .select('id, name, is_active')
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

    // Load the assistant's explicitly granted module permissions.
    const { data: permissionRows, error: permissionError } =
      await supabaseAdmin
        .from('business_member_permissions')
        .select(
          'module, can_view, can_create, can_update, can_delete',
        )
        .eq('business_id', membership.business_id)
        .eq('member_user_id', user.id);

    if (permissionError) {
      console.error(
        'Assistant permissions lookup failed:',
        permissionError,
      );

      return denied('Unable to verify assistant permissions.', 500);
    }

    const permissionMap = new Map(
      (permissionRows ?? []).map((permission) => [
        permission.module,
        permission,
      ]),
    );

    // Missing permission rows always mean no access.
    const permissions: AssistantPermission[] =
      ASSISTANT_MODULES.map((module) => {
        const permission = permissionMap.get(module);

        return {
          module,
          can_view: permission?.can_view === true,
          can_create: permission?.can_create === true,
          can_update: permission?.can_update === true,
          can_delete: permission?.can_delete === true,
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

