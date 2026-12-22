
import { NextRequest, NextResponse } from 'next/server';

import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const jsonError = (message: string, status: number) =>
  NextResponse.json({ success: false, message }, { status });

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

    // 2. Validate request body.
    let body: {
      member_user_id?: unknown;
      cash_vault_ids?: unknown;
    };

    try {
      body = await request.json();
    } catch {
      return jsonError('Invalid request body.', 400);
    }

    const memberUserId = body.member_user_id;
    const rawVaultIds = body.cash_vault_ids;

    if (
      typeof memberUserId !== 'string' ||
      !UUID_REGEX.test(memberUserId)
    ) {
      return jsonError('A valid team member is required.', 400);
    }

    if (
      !Array.isArray(rawVaultIds) ||
      !rawVaultIds.every(
        (id): id is string =>
          typeof id === 'string' && UUID_REGEX.test(id),
      )
    ) {
      return jsonError('Invalid Cash Vault selection.', 400);
    }

    const cashVaultIds = [...new Set(rawVaultIds)];

    if (cashVaultIds.length > 100) {
      return jsonError('Too many Cash Vaults selected.', 400);
    }

    if (memberUserId === user.id) {
      return jsonError('You cannot assign Cash Vaults to yourself as an assistant.', 400);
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
      console.error('[Team Access] Business lookup failed:', businessError);
      return jsonError('We could not verify your business.', 500);
    }

    if (!business) {
      return jsonError('No active business was found.', 404);
    }

    // 4. Confirm the owner has an eligible active subscription.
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
        subscriptionError,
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
      },
    );

    if (!eligibleSubscription) {
      return jsonError(
        'An active Growing Merchant or Borderless Pro subscription is required.',
        403,
      );
    }

    // 5. Confirm the assistant has accepted membership in this business.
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
        membershipError,
      );

      return jsonError('We could not verify this team member.', 500);
    }

    if (!membership) {
      return jsonError(
        'This user is not an accepted assistant in your business.',
        404,
      );
    }

    // 6. Verify every selected vault belongs to this owner.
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
          vaultError,
        );

        return jsonError('We could not verify the selected Cash Vaults.', 500);
      }

      if ((ownedVaults ?? []).length !== cashVaultIds.length) {
        return jsonError(
          'One or more selected Cash Vaults do not belong to your business.',
          403,
        );
      }
    }

    // 7. Read existing assignments so they can be restored if insertion fails.
    const { data: previousAssignments, error: previousError } =
      await supabaseAdmin
        .from('cash_vault_access')
        .select('cash_vault_id, assigned_by')
        .eq('business_id', business.id)
        .eq('member_user_id', memberUserId);

    if (previousError) {
      console.error(
        '[Team Access] Existing assignments lookup failed:',
        previousError,
      );

      return jsonError('We could not load the current access permissions.', 500);
    }

    // 8. Remove the previous assignments.
    const { error: deleteError } = await supabaseAdmin
      .from('cash_vault_access')
      .delete()
      .eq('business_id', business.id)
      .eq('member_user_id', memberUserId);

    if (deleteError) {
      console.error(
        '[Team Access] Assignment removal failed:',
        deleteError,
      );

      return jsonError('We could not update Cash Vault access.', 500);
    }

    // 9. Insert the new assignments.
    if (cashVaultIds.length > 0) {
      const newAssignments = cashVaultIds.map((cashVaultId) => ({
        business_id: business.id,
        cash_vault_id: cashVaultId,
        member_user_id: memberUserId,
        assigned_by: user.id,
      }));

      const { error: insertError } = await supabaseAdmin
        .from('cash_vault_access')
        .insert(newAssignments);

      if (insertError) {
        console.error(
          '[Team Access] New assignment insertion failed:',
          insertError,
        );

        // Restore the previous assignments if the replacement failed.
        if (previousAssignments && previousAssignments.length > 0) {
          const { error: rollbackError } = await supabaseAdmin
            .from('cash_vault_access')
            .insert(
              previousAssignments.map((assignment) => ({
                business_id: business.id,
                cash_vault_id: assignment.cash_vault_id,
                member_user_id: memberUserId,
                assigned_by: assignment.assigned_by,
              })),
            );

          if (rollbackError) {
            console.error(
              '[Team Access] Assignment rollback failed:',
              rollbackError,
            );

            return jsonError(
              'The access update failed and the previous permissions could not be fully restored. Please review this member’s access.',
              500,
            );
          }
        }

        return jsonError('We could not save the new Cash Vault permissions.', 500);
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Cash Vault access updated successfully.',
      member_user_id: memberUserId,
      cash_vault_ids: cashVaultIds,
    });
  } catch (error) {
    console.error('[Team Access] Unexpected error:', error);

    return jsonError(
      'Something went wrong while updating Cash Vault access.',
      500,
    );
  }
}
