
import { NextRequest, NextResponse } from 'next/server';

import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const jsonError = (message: string, status: number) =>
  NextResponse.json({ success: false, message }, { status });

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

type ExistingPermission = {
  member_user_id: string;
  module: string;
  can_view: boolean;
  can_create: boolean;
  can_update: boolean;
  can_delete: boolean;
};

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

function isPermissionModule(
  value: unknown
): value is PermissionModule {
  return (
    typeof value === 'string' &&
    MODULES.includes(value as PermissionModule)
  );
}

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate the business owner.
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonError('You must be signed in.', 401);
    }

    // 2. Validate the request body.
    let body: {
      member_user_id?: unknown;
      cash_vault_ids?: unknown;
      permissions?: unknown;
    };

    try {
      body = await request.json();
    } catch {
      return jsonError('Invalid request body.', 400);
    }

    const memberUserId = body.member_user_id;
    const rawVaultIds = body.cash_vault_ids;
    const rawPermissions = body.permissions;

    if (
      typeof memberUserId !== 'string' ||
      !UUID_REGEX.test(memberUserId)
    ) {
      return jsonError('A valid team member is required.', 400);
    }

    if (memberUserId === user.id) {
      return jsonError(
        'You cannot manage assistant permissions for yourself.',
        400
      );
    }

    if (
      !Array.isArray(rawVaultIds) ||
      !rawVaultIds.every(
        (id): id is string =>
          typeof id === 'string' && UUID_REGEX.test(id)
      )
    ) {
      return jsonError('Invalid Cash Vault selection.', 400);
    }

    const cashVaultIds = [...new Set(rawVaultIds)];

    if (cashVaultIds.length > 100) {
      return jsonError('Too many Cash Vaults selected.', 400);
    }

    if (!Array.isArray(rawPermissions)) {
      return jsonError(
        'Assistant module permissions are required.',
        400
      );
    }

    if (rawPermissions.length !== MODULES.length) {
      return jsonError(
        'Permissions for all six modules must be provided.',
        400
      );
    }

    const permissions: ModulePermission[] = [];
    const receivedModules = new Set<string>();

    for (const item of rawPermissions) {
      if (!item || typeof item !== 'object') {
        return jsonError('Invalid module permission data.', 400);
      }

      const permission = item as Record<string, unknown>;

      if (!isPermissionModule(permission.module)) {
        return jsonError(
          'An invalid permission module was provided.',
          400
        );
      }

      if (receivedModules.has(permission.module)) {
        return jsonError(
          'Duplicate module permissions were provided.',
          400
        );
      }

      if (
        !isBoolean(permission.can_view) ||
        !isBoolean(permission.can_create) ||
        !isBoolean(permission.can_update) ||
        !isBoolean(permission.can_delete)
      ) {
        return jsonError(
          'Every module permission must have valid boolean values.',
          400
        );
      }

      receivedModules.add(permission.module);

      permissions.push({
        module: permission.module,
        can_view: permission.can_view,
        can_create: permission.can_create,
        can_update: permission.can_update,
        can_delete: permission.can_delete,
      });
    }

    // 3. Resolve the owner's active business.
    const { data: business, error: businessError } =
      await supabaseAdmin
        .from('businesses')
        .select('id')
        .eq('owner_id', user.id)
        .eq('is_active', true)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

    if (businessError) {
      console.error(
        '[Team Access] Business lookup failed:',
        businessError
      );

      return jsonError('We could not verify your business.', 500);
    }

    if (!business) {
      return jsonError('No active business was found.', 404);
    }

    // 4. Verify the eligible subscription.
    const { data: subscriptions, error: subscriptionError } =
      await supabaseAdmin
        .from('subscriptions')
        .select('plan, starts_at, ends_at')
        .eq('user_id', user.id)
        .eq('status', 'active')
        .in('plan', ['growing_merchant', 'borderless_pro'])
        .order('created_at', { ascending: false })
        .limit(10);

    if (subscriptionError) {
      console.error(
        '[Team Access] Subscription lookup failed:',
        subscriptionError
      );

      return jsonError('We could not verify your subscription.', 500);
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
      }
    );

    if (!eligibleSubscription) {
      return jsonError(
        'An active Growing Merchant or Borderless Pro subscription is required.',
        403
      );
    }

    // 5. Confirm accepted assistant membership.
    const { data: membership, error: membershipError } =
      await supabaseAdmin
        .from('business_members')
        .select('id, user_id, is_owner, accepted_at')
        .eq('business_id', business.id)
        .eq('user_id', memberUserId)
        .eq('is_owner', false)
        .not('accepted_at', 'is', null)
        .maybeSingle();

    if (membershipError) {
      console.error(
        '[Team Access] Membership lookup failed:',
        membershipError
      );

      return jsonError(
        'We could not verify this team member.',
        500
      );
    }

    if (!membership) {
      return jsonError(
        'This user is not an accepted assistant in your business.',
        404
      );
    }

    // 6. Verify that all selected Cash Vaults belong to the owner.
    if (cashVaultIds.length > 0) {
      const { data: ownedVaults, error: vaultError } =
        await supabaseAdmin
          .from('cash_vaults')
          .select('id')
          .eq('user_id', user.id)
          .in('id', cashVaultIds);

      if (vaultError) {
        console.error(
          '[Team Access] Cash Vault lookup failed:',
          vaultError
        );

        return jsonError(
          'We could not verify the selected Cash Vaults.',
          500
        );
      }

      if ((ownedVaults ?? []).length !== cashVaultIds.length) {
        return jsonError(
          'One or more selected Cash Vaults do not belong to your business.',
          403
        );
      }
    }

    // 7. Read existing Cash Vault assignments.
    const { data: previousAssignments, error: previousAssignmentError } =
      await supabaseAdmin
        .from('cash_vault_access')
        .select('cash_vault_id, assigned_by')
        .eq('business_id', business.id)
        .eq('member_user_id', memberUserId);

    if (previousAssignmentError) {
      console.error(
        '[Team Access] Existing assignments lookup failed:',
        previousAssignmentError
      );

      return jsonError(
        'We could not load the current Cash Vault permissions.',
        500
      );
    }

    // 8. Read existing module permissions for rollback.
    const { data: previousPermissions, error: previousPermissionError } =
      await supabaseAdmin
        .from('business_member_permissions')
        .select(`
          member_user_id,
          module,
          can_view,
          can_create,
          can_update,
          can_delete
        `)
        .eq('business_id', business.id)
        .eq('member_user_id', memberUserId);

    if (previousPermissionError) {
      console.error(
        '[Team Access] Existing module permissions lookup failed:',
        previousPermissionError
      );

      return jsonError(
        'We could not load the current assistant permissions.',
        500
      );
    }

    // 9. Replace Cash Vault assignments.
    const { error: deleteVaultError } = await supabaseAdmin
      .from('cash_vault_access')
      .delete()
      .eq('business_id', business.id)
      .eq('member_user_id', memberUserId);

    if (deleteVaultError) {
      console.error(
        '[Team Access] Assignment removal failed:',
        deleteVaultError
      );

      return jsonError(
        'We could not update Cash Vault access.',
        500
      );
    }

    if (cashVaultIds.length > 0) {
      const newAssignments = cashVaultIds.map((cashVaultId) => ({
        business_id: business.id,
        cash_vault_id: cashVaultId,
        member_user_id: memberUserId,
        assigned_by: user.id,
      }));

      const { error: insertVaultError } = await supabaseAdmin
        .from('cash_vault_access')
        .insert(newAssignments);

      if (insertVaultError) {
        console.error(
          '[Team Access] New assignment insertion failed:',
          insertVaultError
        );

        // Restore previous Cash Vault assignments.
        if (previousAssignments?.length) {
          const { error: rollbackError } = await supabaseAdmin
            .from('cash_vault_access')
            .insert(
              previousAssignments.map((assignment) => ({
                business_id: business.id,
                cash_vault_id: assignment.cash_vault_id,
                member_user_id: memberUserId,
                assigned_by: assignment.assigned_by,
              }))
            );

          if (rollbackError) {
            console.error(
              '[Team Access] Assignment rollback failed:',
              rollbackError
            );
          }
        }

        return jsonError(
          'We could not save the new Cash Vault permissions.',
          500
        );
      }
    }

    // 10. Replace assistant module permissions.
    const { error: deletePermissionError } = await supabaseAdmin
      .from('business_member_permissions')
      .delete()
      .eq('business_id', business.id)
      .eq('member_user_id', memberUserId);

    if (deletePermissionError) {
      console.error(
        '[Team Access] Previous permission removal failed:',
        deletePermissionError
      );

      // Restore the previous Cash Vault assignments.
      await supabaseAdmin
        .from('cash_vault_access')
        .delete()
        .eq('business_id', business.id)
        .eq('member_user_id', memberUserId);

      if (previousAssignments?.length) {
        await supabaseAdmin
          .from('cash_vault_access')
          .insert(
            previousAssignments.map((assignment) => ({
              business_id: business.id,
              cash_vault_id: assignment.cash_vault_id,
              member_user_id: memberUserId,
              assigned_by: assignment.assigned_by,
            }))
          );
      }

      return jsonError(
        'We could not update assistant module permissions.',
        500
      );
    }

    // 11. Insert new assistant module permissions.
    // granted_by is required by the database schema.
    const newPermissionRows = permissions.map((permission) => ({
      business_id: business.id,
      member_user_id: memberUserId,
      module: permission.module,
      can_view: permission.can_view,
      can_create: permission.can_create,
      can_update: permission.can_update,
      can_delete: permission.can_delete,
      granted_by: user.id,
      updated_at: new Date().toISOString(),
    }));

    const { error: insertPermissionError } = await supabaseAdmin
      .from('business_member_permissions')
      .insert(newPermissionRows);

    if (insertPermissionError) {
      console.error(
        '[Team Access] New permission insertion failed:',
        insertPermissionError
      );

      // Restore previous module permissions.
      if (previousPermissions?.length) {
        const { error: permissionRollbackError } =
          await supabaseAdmin
            .from('business_member_permissions')
            .insert(
              (previousPermissions as ExistingPermission[]).map(
                (permission) => ({
                  business_id: business.id,
                  member_user_id: permission.member_user_id,
                  module: permission.module,
                  can_view: permission.can_view,
                  can_create: permission.can_create,
                  can_update: permission.can_update,
                  can_delete: permission.can_delete,
                  granted_by: user.id,
                  updated_at: new Date().toISOString(),
                })
              )
            );

        if (permissionRollbackError) {
          console.error(
            '[Team Access] Module permission rollback failed:',
            permissionRollbackError
          );
        }
      }

      // Restore previous Cash Vault assignments.
      await supabaseAdmin
        .from('cash_vault_access')
        .delete()
        .eq('business_id', business.id)
        .eq('member_user_id', memberUserId);

      if (previousAssignments?.length) {
        const { error: vaultRollbackError } = await supabaseAdmin
          .from('cash_vault_access')
          .insert(
            previousAssignments.map((assignment) => ({
              business_id: business.id,
              cash_vault_id: assignment.cash_vault_id,
              member_user_id: memberUserId,
              assigned_by: assignment.assigned_by,
            }))
          );

        if (vaultRollbackError) {
          console.error(
            '[Team Access] Cash Vault rollback failed:',
            vaultRollbackError
          );
        }
      }

      return jsonError(
        'We could not save the new assistant permissions. Please review the member access.',
        500
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Assistant permissions updated successfully.',
      member_user_id: memberUserId,
      cash_vault_ids: cashVaultIds,
      permissions,
    });
  } catch (error) {
    console.error('[Team Access] Unexpected error:', error);

    return jsonError(
      'Something went wrong while updating assistant permissions.',
      500
    );
  }
}
