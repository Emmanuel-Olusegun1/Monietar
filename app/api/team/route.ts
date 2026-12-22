
import { NextResponse } from 'next/server';

import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const jsonError = (message: string, status: number) =>
  NextResponse.json({ message }, { status });

const MODULES = [
  'overview',
  'cash_vault',
  'inventory',
  'sales',
  'transactions',
  'reports',
] as const;

type PermissionModule = (typeof MODULES)[number];

export async function GET() {
  try {
    // 1. Authenticate the current user.
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonError(
        'You must be signed in to view team management.',
        401
      );
    }

    // 2. Find the business owned by this user.
    const { data: business, error: businessError } =
      await supabaseAdmin
        .from('businesses')
        .select('id, name, owner_id')
        .eq('owner_id', user.id)
        .eq('is_active', true)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

    if (businessError) {
      console.error('[Team API] Business lookup failed:', businessError);
      return jsonError(
        'We could not load your business information.',
        500
      );
    }

    if (!business) {
      return jsonError(
        'No active business was found for your account.',
        404
      );
    }

    // 3. Verify an active eligible subscription.
    const { data: subscriptions, error: subscriptionError } =
      await supabaseAdmin
        .from('subscriptions')
        .select('id, plan, status, starts_at, ends_at, created_at')
        .eq('user_id', user.id)
        .eq('status', 'active')
        .in('plan', ['growing_merchant', 'borderless_pro'])
        .order('created_at', { ascending: false })
        .limit(10);

    if (subscriptionError) {
      console.error(
        '[Team API] Subscription lookup failed:',
        subscriptionError
      );

      return jsonError(
        'We could not verify your subscription.',
        500
      );
    }

    const now = Date.now();

    const eligibleSubscription = (subscriptions ?? []).find(
      (subscription) => {
        const startsAt = subscription.starts_at
          ? new Date(subscription.starts_at).getTime()
          : 0;

        const endsAt = subscription.ends_at
          ? new Date(subscription.ends_at).getTime()
          : null;

        return (
          startsAt <= now &&
          (endsAt === null || endsAt > now)
        );
      }
    );

    if (!eligibleSubscription) {
      return jsonError(
        'Team Management requires an active Growing Merchant or Borderless Pro subscription.',
        403
      );
    }

    // 4. Fetch accepted, non-owner business memberships.
    const { data: memberships, error: membershipError } =
      await supabaseAdmin
        .from('business_members')
        .select(`
          id,
          user_id,
          role,
          is_owner,
          accepted_at,
          created_at
        `)
        .eq('business_id', business.id)
        .eq('is_owner', false)
        .not('accepted_at', 'is', null)
        .order('accepted_at', { ascending: false });

    if (membershipError) {
      console.error(
        '[Team API] Membership lookup failed:',
        membershipError
      );

      return jsonError(
        'We could not load your team members.',
        500
      );
    }

    // 5. Fetch the business Cash Vaults.
    const { data: vaults, error: vaultError } =
      await supabaseAdmin
        .from('cash_vaults')
        .select('id, user_id, name, currency')
        .eq('user_id', user.id)
        .in('currency', ['NGN', 'XOF'])
        .order('created_at', { ascending: true });

    if (vaultError) {
      console.error(
        '[Team API] Cash Vault lookup failed:',
        vaultError
      );

      return jsonError(
        'We could not load your Cash Vaults.',
        500
      );
    }

    // 6. Fetch Cash Vault assignments.
    const { data: assignments, error: assignmentError } =
      await supabaseAdmin
        .from('cash_vault_access')
        .select('cash_vault_id, member_user_id')
        .eq('business_id', business.id);

    if (assignmentError) {
      console.error(
        '[Team API] Cash Vault access lookup failed:',
        assignmentError
      );

      return jsonError(
        'We could not load team access permissions.',
        500
      );
    }

    // 7. Fetch all module permissions for this business.
    const { data: permissionRows, error: permissionError } =
      await supabaseAdmin
        .from('business_member_permissions')
        .select(`
          id,
          member_user_id,
          module,
          can_view,
          can_create,
          can_update,
          can_delete
        `)
        .eq('business_id', business.id);

    if (permissionError) {
      console.error(
        '[Team API] Module permission lookup failed:',
        permissionError
      );

      return jsonError(
        'We could not load assistant permissions.',
        500
      );
    }

    // 8. Fetch invitation records, including their assigned roles.
    const { data: invitations, error: invitationError } =
      await supabaseAdmin
        .from('team_invitations')
        .select(`
          id,
          email,
          status,
          created_at,
          expires_at,
          assistant_role
        `)
        .eq('business_id', business.id)
        .order('created_at', { ascending: false });

    if (invitationError) {
      console.error(
        '[Team API] Invitation lookup failed:',
        invitationError
      );

      return jsonError(
        'We could not load your invitations.',
        500
      );
    }

    // Mark expired pending invitations in the response.
    // The actual database record remains available for owner deletion.
    const normalizedInvitations = (invitations ?? []).map(
      (invitation) => {
        const expired =
          invitation.status === 'pending' &&
          new Date(invitation.expires_at).getTime() <= now;

        return {
          ...invitation,
          status: expired ? 'expired' : invitation.status,
        };
      }
    );

    // 9. Resolve assistant account details.
    const members = await Promise.all(
      (memberships ?? []).map(async (membership) => {
        const {
          data: { user: assistant },
          error: assistantError,
        } = await supabaseAdmin.auth.admin.getUserById(
          membership.user_id
        );

        if (assistantError || !assistant) {
          console.error(
            '[Team API] Assistant account lookup failed:',
            membership.user_id,
            assistantError
          );

          return null;
        }

        const metadata = assistant.user_metadata ?? {};

        const name =
          (typeof metadata.name === 'string' &&
            metadata.name.trim()) ||
          (typeof metadata.full_name === 'string' &&
            metadata.full_name.trim()) ||
          (typeof metadata.display_name === 'string' &&
            metadata.display_name.trim()) ||
          '';

        const memberVaults = (assignments ?? [])
          .filter(
            (assignment) =>
              assignment.member_user_id === membership.user_id
          )
          .map((assignment) =>
            (vaults ?? []).find(
              (vault) => vault.id === assignment.cash_vault_id
            )
          )
          .filter(
            (vault): vault is NonNullable<typeof vault> =>
              Boolean(vault)
          );

        // Return every module, including modules with no permissions.
        const memberPermissions = MODULES.map((module) => {
          const permission = (permissionRows ?? []).find(
            (row) =>
              row.member_user_id === membership.user_id &&
              row.module === module
          );

          return {
            module,
            can_view: permission?.can_view ?? false,
            can_create: permission?.can_create ?? false,
            can_update: permission?.can_update ?? false,
            can_delete: permission?.can_delete ?? false,
          };
        });

        return {
          id: membership.id,
          user_id: membership.user_id,
          name,
          email: assistant.email ?? '',
          role: membership.role,
          accepted_at: membership.accepted_at,
          created_at: membership.created_at,
          vaults: memberVaults,
          permissions: memberPermissions,
        };
      })
    );

    // 10. Return business-scoped team information.
    return NextResponse.json(
      {
        success: true,

        business: {
          id: business.id,
          name: business.name,
        },

        plan: eligibleSubscription.plan,

        members: members.filter(Boolean),

        invitations: normalizedInvitations,

        vaults: vaults ?? [],
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'private, no-store, max-age=0',
        },
      }
    );
  } catch (error) {
    console.error('[Team API] Unexpected error:', error);

    return jsonError(
      'Something went wrong while loading your team.',
      500
    );
  }
}
