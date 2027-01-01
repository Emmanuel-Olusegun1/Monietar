
import { NextResponse } from 'next/server';
import { Resend } from 'resend';

import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const LOGO_URL =
  'https://res.cloudinary.com/dzibfknxq/image/upload/v1768783064/Artboard_23_hn5kno.png';

const MODULES = [
  'overview',
  'cash_vault',
  'inventory',
  'sales',
  'transactions',
  'reports',
] as const;

type ModuleKey = (typeof MODULES)[number];

type ModulePermission = {
  module: ModuleKey;
  can_view: boolean;
  can_create: boolean;
  can_update: boolean;
  can_delete: boolean;
};

const ROLES = [
  'Assistant',
] as const;

type AssistantRole = (typeof ROLES)[number];

const ASSISTANT_PERMISSIONS: ModulePermission[] = [
  { module: 'overview', can_view: false, can_create: false, can_update: false, can_delete: false },
  { module: 'cash_vault', can_view: false, can_create: false, can_update: false, can_delete: false },
  { module: 'inventory', can_view: true, can_create: false, can_update: false, can_delete: false },
  { module: 'sales', can_view: true, can_create: true, can_update: false, can_delete: false },
  { module: 'transactions', can_view: true, can_create: false, can_update: false, can_delete: false },
  { module: 'reports', can_view: false, can_create: false, can_update: false, can_delete: false },
];

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;',
    };

    return entities[character] || character;
  });

const jsonError = (message: string, status: number) =>
  NextResponse.json({ message }, { status });

const isValidUuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );

function isAssistantRole(value: unknown): value is AssistantRole {
  return (
    typeof value === 'string' &&
    ROLES.includes(value as AssistantRole)
  );
}

/**
 * Checks whether a user already belongs to any business.
 * Such accounts must never be deleted as invitation cleanup.
 */
async function hasBusinessMembership(userId: string) {
  const { data, error } = await supabaseAdmin
    .from('business_members')
    .select('id')
    .eq('user_id', userId)
    .limit(1);

  if (error) {
    console.error(
      '[Team Invitation] Membership lookup failed:',
      error,
    );

    throw new Error(
      'Could not verify the invited account membership.',
    );
  }

  return Boolean(data?.length);
}

/**
 * Removes an Auth user only when the account is still unconfirmed
 * and has no business membership.
 */
async function removeUnconfirmedOrphanUser(userId: string) {
  const {
    data: { user },
    error: userError,
  } = await supabaseAdmin.auth.admin.getUserById(userId);

  if (userError) {
    if (userError.message?.toLowerCase().includes('not found')) {
      return;
    }

    console.error(
      '[Team Invitation] Auth user lookup failed:',
      userError,
    );

    throw new Error(
      'Could not verify the expired invitation account.',
    );
  }

  if (!user) return;

  // Never delete an account that has confirmed its email.
  if (user.email_confirmed_at) return;

  const hasMembership = await hasBusinessMembership(userId);

  if (hasMembership) return;

  const { error: deleteUserError } =
    await supabaseAdmin.auth.admin.deleteUser(userId);

  if (deleteUserError) {
    console.error(
      '[Team Invitation] Orphan Auth user cleanup failed:',
      deleteUserError,
    );

    throw new Error(
      'Could not clear the expired invitation account.',
    );
  }
}

/**
 * Permanently clears expired invitation records for a business.
 * This also cleans up unconfirmed Auth users created by those invitations.
 */
async function clearExpiredInvitations(
  businessId: string,
  email?: string,
) {
  const now = new Date().toISOString();

  let expiryQuery = supabaseAdmin
    .from('team_invitations')
    .update({
      status: 'expired',
      updated_at: now,
    })
    .eq('business_id', businessId)
    .eq('status', 'pending')
    .lte('expires_at', now);

  if (email) {
    expiryQuery = expiryQuery.eq('email', email);
  }

  const { error: expiryError } = await expiryQuery;

  if (expiryError) {
    console.error(
      '[Team Invitation] Expiry update failed:',
      expiryError,
    );

    throw new Error('Could not update expired invitations.');
  }

  let expiredQuery = supabaseAdmin
    .from('team_invitations')
    .select('id, auth_user_id')
    .eq('business_id', businessId)
    .eq('status', 'expired');

  if (email) {
    expiredQuery = expiredQuery.eq('email', email);
  }

  const {
    data: expiredInvitations,
    error: expiredError,
  } = await expiredQuery;

  if (expiredError) {
    console.error(
      '[Team Invitation] Expired invitation lookup failed:',
      expiredError,
    );

    throw new Error(
      'Could not retrieve expired invitations.',
    );
  }

  for (const invitation of expiredInvitations ?? []) {
    if (invitation.auth_user_id) {
      await removeUnconfirmedOrphanUser(invitation.auth_user_id);
    }

    const { error: deleteError } = await supabaseAdmin
      .from('team_invitations')
      .delete()
      .eq('id', invitation.id)
      .eq('business_id', businessId)
      .eq('status', 'expired');

    if (deleteError) {
      console.error(
        '[Team Invitation] Expired invitation deletion failed:',
        deleteError,
      );

      throw new Error(
        'Could not remove an expired invitation.',
      );
    }
  }
}

/**
 * Finds the active business owned by the authenticated user
 * and verifies the required subscription.
 */
async function getEligibleBusiness(userId: string) {
  const { data: business, error: businessError } =
    await supabaseAdmin
      .from('businesses')
      .select('id, name')
      .eq('owner_id', userId)
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();

  if (businessError) {
    console.error(
      '[Team Invitation] Business lookup failed:',
      businessError,
    );

    throw new Error('We could not verify your business.');
  }

  if (!business) {
    return {
      business: null,
      error:
        'You must have an active registered business to manage invitations.',
    };
  }

  const {
    data: subscriptions,
    error: subscriptionError,
  } = await supabaseAdmin
    .from('subscriptions')
    .select('id, plan, status, starts_at, ends_at')
    .eq('user_id', userId)
    .eq('status', 'active')
    .in('plan', ['growing_merchant', 'borderless_pro'])
    .order('created_at', { ascending: false })
    .limit(10);

  if (subscriptionError) {
    console.error(
      '[Team Invitation] Subscription lookup failed:',
      subscriptionError,
    );

    throw new Error('We could not verify your subscription.');
  }

  const now = Date.now();

  const eligibleSubscription = subscriptions?.some(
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
    },
  );

  if (!eligibleSubscription) {
    return {
      business: null,
      error:
        'Team Management requires an active Growing Merchant or Borderless Pro subscription.',
    };
  }

  return { business, error: null };
}

/**
 * Create and send a team invitation.
 *
 * Request body:
 * {
 *   email: string,
 *   role: AssistantRole,
 *   permissions: ModulePermission[]
 * }
 */
export async function POST(request: Request) {
  let invitationId: string | null = null;
  let invitedUserId: string | null = null;

  try {
    const resendApiKey = process.env.RESEND_API_KEY;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

    if (!resendApiKey || !supabaseUrl) {
      console.error(
        '[Team Invitation] Missing email or Supabase configuration.',
      );

      return jsonError(
        'The invitation service is temporarily unavailable.',
        500,
      );
    }

    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonError(
        'You must be signed in to invite a team member.',
        401,
      );
    }

    let body: {
      email?: unknown;
      role?: unknown;
    };

    try {
      body = await request.json();
    } catch {
      return jsonError('Invalid request body.', 400);
    }

    const email =
      typeof body.email === 'string'
        ? body.email.trim().toLowerCase()
        : '';

    if (!EMAIL_REGEX.test(email) || email.length > 254) {
      return jsonError('Enter a valid email address.', 400);
    }

    if (email === user.email?.toLowerCase()) {
      return jsonError(
        'You cannot invite your own account.',
        400,
      );
    }

    if (!isAssistantRole(body.role)) {
      return jsonError(
        'Select a valid assistant role.',
        400,
      );
    }

    const { business, error: businessAccessError } =
      await getEligibleBusiness(user.id);

    if (businessAccessError || !business) {
      return jsonError(
        businessAccessError ||
          'Business access could not be verified.',
        403,
      );
    }

    // Clear expired invitations for this email before checking duplicates.
    await clearExpiredInvitations(business.id, email);

    const {
      data: existingInvitation,
      error: existingError,
    } = await supabaseAdmin
      .from('team_invitations')
      .select('id')
      .eq('business_id', business.id)
      .eq('email', email)
      .eq('status', 'pending')
      .maybeSingle();

    if (existingError) {
      console.error(
        '[Team Invitation] Duplicate check failed:',
        existingError,
      );

      return jsonError(
        'We could not verify this invitation.',
        500,
      );
    }

    if (existingInvitation) {
      return jsonError(
        'There is already a pending invitation for this email address.',
        409,
      );
    }

    // Create the pending invitation with its assigned role and permissions.
    const expiresAt = new Date(
      Date.now() + 7 * 24 * 60 * 60 * 1000,
    ).toISOString();

    const {
      data: invitation,
      error: invitationError,
    } = await supabaseAdmin
      .from('team_invitations')
      .insert({
        business_id: business.id,
        email,
        invited_by: user.id,
        status: 'pending',
        expires_at: expiresAt,
        assistant_role: body.role,
        permissions: ASSISTANT_PERMISSIONS,
      })
      .select('id')
      .single();

    if (invitationError || !invitation) {
      console.error(
        '[Team Invitation] Invitation creation failed:',
        invitationError,
      );

      return jsonError(
        'We could not create this invitation. Please try again.',
        500,
      );
    }

    invitationId = invitation.id;

    const siteUrl =
      process.env.NEXT_PUBLIC_SITE_URL ||
      new URL(request.url).origin;

    const redirectTo = new URL(
      '/auth/verify-invite',
      siteUrl,
    );

    redirectTo.searchParams.set(
      'invitation',
      invitation.id,
    );

    const {
      data: inviteData,
      error: inviteError,
    } = await supabaseAdmin.auth.admin.generateLink({
      type: 'invite',
      email,
      options: {
        redirectTo: redirectTo.toString(),
        data: {
          invitation_id: invitation.id,
          account_type: 'team_assistant',
        },
      },
    });

    if (
      inviteError ||
      !inviteData?.user ||
      !inviteData.properties?.action_link
    ) {
      console.error(
        '[Team Invitation] Auth invitation generation failed:',
        inviteError,
      );

      await supabaseAdmin
        .from('team_invitations')
        .delete()
        .eq('id', invitation.id);

      invitationId = null;

      return jsonError(
        'We could not invite this email address. It may already have a Monietar account.',
        409,
      );
    }

    invitedUserId = inviteData.user.id;

    const { error: updateError } = await supabaseAdmin
      .from('team_invitations')
      .update({
        auth_user_id: invitedUserId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', invitation.id);

    if (updateError) {
      console.error(
        '[Team Invitation] Auth user linking failed:',
        updateError,
      );

      await supabaseAdmin.auth.admin.deleteUser(invitedUserId);

      await supabaseAdmin
        .from('team_invitations')
        .delete()
        .eq('id', invitation.id);

      invitationId = null;
      invitedUserId = null;

      return jsonError(
        'We could not complete this invitation.',
        500,
      );
    }

    const safeBusinessName = escapeHtml(business.name);
    const safeRole = escapeHtml(body.role);

    const invitationLink = escapeHtml(
      inviteData.properties.action_link,
    );

    const resend = new Resend(resendApiKey);

    const { error: emailError } = await resend.emails.send({
      from: 'Monietar <hello@monietar.com.ng>',
      to: email,
      subject: `You're invited to join ${business.name} on Monietar`,
      html: `
        <div style="margin:0;background:#171916;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#f5f5f0;">
          <div style="max-width:620px;margin:0 auto;background:#20231f;border:1px solid #343a32;">

            <div style="padding:28px 28px 22px;border-bottom:1px solid #343a32;">
              <img
                src="${LOGO_URL}"
                alt="Monietar"
                width="150"
                style="display:block;width:150px;height:auto;"
              />
            </div>

            <div style="padding:36px 28px 34px;">

              <p style="margin:0 0 16px;color:#8ca693;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;">
                Team invitation
              </p>

              <h1 style="margin:0;color:#ffffff;font-size:30px;line-height:1.2;font-weight:700;">
                You're invited to join a team.
              </h1>

              <p style="margin:24px 0 0;color:#c6ccc4;font-size:16px;line-height:1.8;">
                You've been invited to join
                <strong style="color:#ffffff;">${safeBusinessName}</strong>
                on Monietar as a team assistant.
              </p>

              <div style="margin:22px 0;padding:18px 20px;border-left:3px solid #79b58a;background:#293029;">
                <p style="margin:0;color:#aeb7ac;font-size:12px;letter-spacing:1px;text-transform:uppercase;">
                  Assigned role
                </p>

                <p style="margin:7px 0 0;color:#ffffff;font-size:18px;font-weight:bold;">
                  ${safeRole}
                </p>
              </div>

              <p style="margin:18px 0 0;color:#c6ccc4;font-size:16px;line-height:1.8;">
                Monietar helps businesses maintain clearer financial records.
                Your access to business modules and Cash Vaults will be
                determined by the permissions assigned by the business owner.
              </p>

              <div style="margin:28px 0;padding:20px;border-left:3px solid #79b58a;background:#293029;">
                <p style="margin:0;color:#ffffff;font-size:15px;line-height:1.7;">
                  This invitation is for a new Monietar account and expires in
                  seven days. Your business access will begin only after you
                  complete registration and accept the invitation.
                </p>
              </div>

              <a
                href="${invitationLink}"
                style="display:inline-block;background:#79b58a;color:#122016;text-decoration:none;padding:14px 22px;font-size:14px;font-weight:bold;"
              >
                Accept team invitation
              </a>

              <p style="margin:24px 0 0;color:#aeb7ac;font-size:13px;line-height:1.8;">
                If you weren't expecting this invitation, you can safely
                ignore this email.
              </p>

            </div>

            <div style="padding:22px 28px;border-top:1px solid #343a32;color:#8f998e;font-size:12px;line-height:1.8;">
              <p style="margin:0;color:#c6ccc4;font-weight:bold;">
                Monietar
              </p>

              <p style="margin:5px 0 0;">
                Clearer finances. Better business decisions.
              </p>

              <p style="margin:12px 0 0;">
                Built by Algoritic Inc.
              </p>

              <p style="margin:8px 0 0;">
                <a
                  href="https://monietar.com.ng"
                  style="color:#79b58a;text-decoration:none;"
                >
                  monietar.com.ng
                </a>
              </p>
            </div>

          </div>
        </div>
      `,
    });

    if (emailError) {
      console.error(
        '[Team Invitation] Email dispatch failed:',
        emailError,
      );

      await supabaseAdmin.auth.admin.deleteUser(invitedUserId);

      await supabaseAdmin
        .from('team_invitations')
        .delete()
        .eq('id', invitation.id);

      invitationId = null;
      invitedUserId = null;

      return jsonError(
        'The invitation email could not be sent. Please try again.',
        502,
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Team invitation sent successfully.',
        invitation: {
          id: invitation.id,
          email,
          role: body.role,
          status: 'pending',
          expires_at: expiresAt,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error(
      '[Team Invitation] Unexpected error:',
      error,
    );

    if (invitedUserId) {
      await supabaseAdmin.auth.admin.deleteUser(invitedUserId);
    }

    if (invitationId) {
      await supabaseAdmin
        .from('team_invitations')
        .delete()
        .eq('id', invitationId);
    }

    return jsonError(
      error instanceof Error
        ? error.message
        : 'Something went wrong while creating the invitation.',
      500,
    );
  }
}

/**
 * Permanently delete one expired invitation belonging to the
 * authenticated business owner.
 *
 * Request body:
 * {
 *   "invitation_id": "uuid"
 * }
 */
export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonError(
        'You must be signed in to manage invitations.',
        401,
      );
    }

    let body: { invitation_id?: unknown };

    try {
      body = await request.json();
    } catch {
      return jsonError('Invalid request body.', 400);
    }

    const invitationId = body.invitation_id;

    if (!isValidUuid(invitationId)) {
      return jsonError('Invalid invitation ID.', 400);
    }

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
        '[Team Invitation] Owner business lookup failed:',
        businessError,
      );

      return jsonError(
        'We could not verify your business.',
        500,
      );
    }

    if (!business) {
      return jsonError(
        'No active business was found for your account.',
        403,
      );
    }

    const {
      data: invitation,
      error: invitationError,
    } = await supabaseAdmin
      .from('team_invitations')
      .select('id, auth_user_id, status, expires_at')
      .eq('id', invitationId)
      .eq('business_id', business.id)
      .maybeSingle();

    if (invitationError) {
      console.error(
        '[Team Invitation] Invitation lookup failed:',
        invitationError,
      );

      return jsonError(
        'We could not verify this invitation.',
        500,
      );
    }

    if (!invitation) {
      return jsonError('Invitation not found.', 404);
    }

    const isExpired =
      invitation.status === 'expired' ||
      (invitation.status === 'pending' &&
        new Date(invitation.expires_at).getTime() <= Date.now());

    const isPending =
      invitation.status === 'pending' && !isExpired;

    if (!isExpired && !isPending && invitation.status !== 'revoked') {
      return jsonError(
        'Only pending or expired invitations can be managed.',
        400,
      );
    }

    if (isPending) {
      const { data: revokedInvitation, error: revokeError } = await supabaseAdmin
        .from('team_invitations')
        .update({
          status: 'revoked',
          updated_at: new Date().toISOString(),
        })
        .eq('id', invitation.id)
        .eq('business_id', business.id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();

      if (revokeError) {
        console.error(
          '[Team Invitation] Invitation revocation failed:',
          revokeError,
        );

        return jsonError(
          'We could not revoke this invitation.',
          500,
        );
      }

      if (!revokedInvitation) {
        return jsonError(
          'This invitation was already accepted or revoked.',
          409,
        );
      }
    }

    if (isPending || invitation.status === 'revoked') {
      if (invitation.auth_user_id) {
        try {
          await removeUnconfirmedOrphanUser(
            invitation.auth_user_id,
          );
        } catch (error) {
          console.error(
            '[Team Invitation] Revoked account cleanup failed:',
            error,
          );

          return jsonError(
            'The invitation was revoked, but its unconfirmed account could not be cleared.',
            500,
          );
        }
      }

      return NextResponse.json({
        success: true,
        message: 'Invitation revoked successfully.',
        invitation_id: invitation.id,
      });
    }

    // If it has just expired, persist that status before deletion.
    if (invitation.status === 'pending') {
      const { error: expireError } = await supabaseAdmin
        .from('team_invitations')
        .update({
          status: 'expired',
          updated_at: new Date().toISOString(),
        })
        .eq('id', invitation.id)
        .eq('business_id', business.id)
        .eq('status', 'pending');

      if (expireError) {
        console.error(
          '[Team Invitation] Expiry update failed:',
          expireError,
        );

        return jsonError(
          'We could not update the expired invitation.',
          500,
        );
      }
    }

    if (invitation.auth_user_id) {
      try {
        await removeUnconfirmedOrphanUser(
          invitation.auth_user_id,
        );
      } catch (error) {
        console.error(
          '[Team Invitation] Expired account cleanup failed:',
          error,
        );

        return jsonError(
          'We could not safely clear the invited account. Please try again.',
          500,
        );
      }
    }

    const { error: deleteError } = await supabaseAdmin
      .from('team_invitations')
      .delete()
      .eq('id', invitation.id)
      .eq('business_id', business.id)
      .eq('status', 'expired');

    if (deleteError) {
      console.error(
        '[Team Invitation] Invitation deletion failed:',
        deleteError,
      );

      return jsonError(
        'We could not delete this expired invitation.',
        500,
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Expired invitation deleted successfully.',
      invitation_id: invitation.id,
    });
  } catch (error) {
    console.error(
      '[Team Invitation] Delete request failed:',
      error,
    );

    return jsonError(
      'Something went wrong while deleting the invitation.',
      500,
    );
  }
}
