
import { NextResponse } from 'next/server';

import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MODULES = [
  'overview',
  'cash_vault',
  'inventory',
  'sales',
  'transactions',
  'reports',
] as const;

type PermissionModule = (typeof MODULES)[number];

type ModulePermission = {
  module: PermissionModule;
  can_view: boolean;
  can_create: boolean;
  can_update: boolean;
  can_delete: boolean;
};

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { success: false, message },
    {
      status,
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}

function isPermissionModule(
  value: unknown
): value is PermissionModule {
  return (
    typeof value === 'string' &&
    MODULES.includes(value as PermissionModule)
  );
}

function normalizePermissions(
  rows: Array<{
    module: string;
    can_view: boolean;
    can_create: boolean;
    can_update: boolean;
    can_delete: boolean;
  }>
): ModulePermission[] {
  return MODULES.map((module) => {
    const permission = rows.find(
      (item) => item.module === module
    );

    return {
      module,
      can_view: permission?.can_view === true,
      can_create: permission?.can_create === true,
      can_update: permission?.can_update === true,
      can_delete: permission?.can_delete === true,
    };
  });
}

export async function GET() {
  try {
    // 1. Authenticate the signed-in user.
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonError('You must be signed in.', 401);
    }

    // 2. Find the user's accepted assistant membership.
    const { data: membership, error: membershipError } =
      await supabaseAdmin
        .from('business_members')
        .select(`
          id,
          business_id,
          user_id,
          role,
          is_owner,
          invited_by,
          accepted_at
        `)
        .eq('user_id', user.id)
        .eq('is_owner', false)
        .not('accepted_at', 'is', null)
        .order('accepted_at', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (membershipError) {
      console.error(
        '[Assistant Context] Membership lookup failed:',
        membershipError
      );

      return jsonError(
        'We could not verify your assistant access.',
        500
      );
    }

    if (!membership) {
      return jsonError(
        'You do not have an accepted assistant membership.',
        403
      );
    }

    // 3. Load the business this assistant belongs to.
    const { data: business, error: businessError } =
      await supabaseAdmin
        .from('businesses')
        .select(`
          id,
          owner_id,
          name,
          legal_name,
          industry,
          email,
          phone,
          logo_url,
          address,
          city,
          state,
          country,
          currency,
          timezone,
          is_active
        `)
        .eq('id', membership.business_id)
        .maybeSingle();

    if (businessError) {
      console.error(
        '[Assistant Context] Business lookup failed:',
        businessError
      );

      return jsonError(
        'We could not load your business information.',
        500
      );
    }

    if (!business || business.is_active !== true) {
      return jsonError(
        'This business is currently unavailable.',
        403
      );
    }

    // 4. Confirm the membership belongs to this business's owner.
    if (
      membership.invited_by &&
      membership.invited_by !== business.owner_id
    ) {
      return jsonError(
        'Your assistant membership could not be verified.',
        403
      );
    }

    // 5. Load the assistant's module permissions.
    const { data: permissionRows, error: permissionError } =
      await supabaseAdmin
        .from('business_member_permissions')
        .select(`
          module,
          can_view,
          can_create,
          can_update,
          can_delete
        `)
        .eq('business_id', business.id)
        .eq('member_user_id', user.id);

    if (permissionError) {
      console.error(
        '[Assistant Context] Permission lookup failed:',
        permissionError
      );

      return jsonError(
        'We could not load your module permissions.',
        500
      );
    }

    const validPermissionRows = (permissionRows ?? [])
      .filter((permission) =>
        isPermissionModule(permission.module)
      );

    const permissions = normalizePermissions(
      validPermissionRows
    );

    // 6. Load the Cash Vaults assigned to this assistant.
    const { data: vaultAssignments, error: vaultError } =
      await supabaseAdmin
        .from('cash_vault_access')
        .select('cash_vault_id')
        .eq('business_id', business.id)
        .eq('member_user_id', user.id);

    if (vaultError) {
      console.error(
        '[Assistant Context] Cash Vault lookup failed:',
        vaultError
      );

      return jsonError(
        'We could not load your Cash Vault access.',
        500
      );
    }

    const cashVaultIds = [
      ...new Set(
        (vaultAssignments ?? []).map(
          (assignment) => assignment.cash_vault_id
        )
      ),
    ];

    // 7. Resolve a display name from available account metadata.
    const metadata = (user.user_metadata ?? {}) as Record<
      string,
      unknown
    >;

    const firstName =
      typeof metadata.first_name === 'string'
        ? metadata.first_name
        : '';

    const lastName =
      typeof metadata.last_name === 'string'
        ? metadata.last_name
        : '';

    const displayName =
      typeof metadata.display_name === 'string'
        ? metadata.display_name
        : typeof metadata.full_name === 'string'
          ? metadata.full_name
          : typeof metadata.name === 'string'
            ? metadata.name
            : [firstName, lastName]
                .filter(Boolean)
                .join(' ') ||
              user.email ||
              'Assistant';

    // 8. Return the assistant dashboard context.
    return NextResponse.json(
      {
        success: true,
        assistant: {
          id: user.id,
          email: user.email ?? null,
          name: displayName,
          first_name: firstName || null,
          last_name: lastName || null,
          role: membership.role,
        },
        business: {
          id: business.id,
          owner_id: business.owner_id,
          name: business.name,
          legal_name: business.legal_name,
          industry: business.industry,
          email: business.email,
          phone: business.phone,
          logo_url: business.logo_url,
          address: business.address,
          city: business.city,
          state: business.state,
          country: business.country,
          currency: business.currency,
          timezone: business.timezone,
        },
        permissions,
        cash_vault_ids: cashVaultIds,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  } catch (error) {
    console.error(
      '[Assistant Context] Unexpected error:',
      error
    );

    return jsonError(
      'Something went wrong while loading your assistant dashboard.',
      500
    );
  }
}
