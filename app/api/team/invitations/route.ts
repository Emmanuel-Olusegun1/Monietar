
import { NextResponse } from 'next/server';
import { Resend } from 'resend';

import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const LOGO_URL =
  'https://res.cloudinary.com/dzibfknxq/image/upload/v1768783064/Artboard_23_hn5kno.png';

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;',
      })[character] || character,
  );

const jsonError = (message: string, status: number) =>
  NextResponse.json({ message }, { status });

export async function POST(request: Request) {
  let invitationId: string | null = null;
  let invitedUserId: string | null = null;

  try {
    const resendApiKey = process.env.RESEND_API_KEY;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

    if (!resendApiKey || !supabaseUrl) {
      console.error('[Team Invitation] Missing email or Supabase configuration.');

      return jsonError('The invitation service is temporarily unavailable.', 500);
    }

    // Authenticate the business owner.
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonError('You must be signed in to invite a team member.', 401);
    }

    // Validate the request.
    let body: { email?: unknown };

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
      return jsonError('You cannot invite your own account.', 400);
    }

    // Find the business owned by the authenticated user.
    const { data: business, error: businessError } = await supabaseAdmin
      .from('businesses')
      .select('id, name')
      .eq('owner_id', user.id)
      .limit(1)
      .maybeSingle();

    if (businessError) {
      console.error('[Team Invitation] Business lookup failed:', businessError);
      return jsonError('We could not verify your business.', 500);
    }

    if (!business) {
      return jsonError('You must have a registered business to invite a team member.', 403);
    }

    // Team access requires an active eligible subscription.
    const { data: subscriptions, error: subscriptionError } =
      await supabaseAdmin
        .from('subscriptions')
        .select('id, plan, status, starts_at, ends_at')
        .eq('user_id', user.id)
        .eq('status', 'active')
        .in('plan', ['growing_merchant', 'borderless_pro'])
        .order('created_at', { ascending: false })
        .limit(10);

    if (subscriptionError) {
      console.error(
        '[Team Invitation] Subscription lookup failed:',
        subscriptionError,
      );

      return jsonError('We could not verify your subscription.', 500);
    }

    const now = Date.now();

    const eligibleSubscription = subscriptions?.some((subscription) => {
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
    });

    if (!eligibleSubscription) {
      return jsonError(
        'Team Management requires an active Growing Merchant or Borderless Pro subscription.',
        403,
      );
    }

    // Expire old pending invitations before checking for duplicates.
    const { error: expireError } = await supabaseAdmin
      .from('team_invitations')
      .update({
        status: 'expired',
        updated_at: new Date().toISOString(),
      })
      .eq('business_id', business.id)
      .eq('email', email)
      .eq('status', 'pending')
      .lte('expires_at', new Date().toISOString());

    if (expireError) {
      console.error('[Team Invitation] Expiry update failed:', expireError);
      return jsonError('We could not prepare this invitation.', 500);
    }

    const { data: existingInvitation, error: existingError } =
      await supabaseAdmin
        .from('team_invitations')
        .select('id')
        .eq('business_id', business.id)
        .eq('email', email)
        .eq('status', 'pending')
        .maybeSingle();

    if (existingError) {
      console.error('[Team Invitation] Duplicate check failed:', existingError);
      return jsonError('We could not verify this invitation.', 500);
    }

    if (existingInvitation) {
      return jsonError(
        'There is already a pending invitation for this email address.',
        409,
      );
    }

    // Create the pending invitation record.
    const expiresAt = new Date(
      Date.now() + 7 * 24 * 60 * 60 * 1000,
    ).toISOString();

    const { data: invitation, error: invitationError } =
      await supabaseAdmin
        .from('team_invitations')
        .insert({
          business_id: business.id,
          email,
          invited_by: user.id,
          status: 'pending',
          expires_at: expiresAt,
        })
        .select('id')
        .single();

    if (invitationError || !invitation) {
      console.error('[Team Invitation] Invitation creation failed:', invitationError);

      return jsonError(
        'We could not create this invitation. Please try again.',
        500,
      );
    }

    invitationId = invitation.id;

    // Generate a Supabase Auth invitation link.
    // Existing Monietar accounts are rejected by the Auth invitation flow.
    const siteUrl =
      process.env.NEXT_PUBLIC_SITE_URL ||
      new URL(request.url).origin;

    const redirectTo = new URL(
      '/auth/verify-invite',
      siteUrl,
    );

    redirectTo.searchParams.set('invitation', invitation.id);

    const { data: inviteData, error: inviteError } =
      await supabaseAdmin.auth.admin.generateLink({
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

    if (inviteError || !inviteData?.user || !inviteData.properties?.action_link) {
      console.error('[Team Invitation] Auth invitation generation failed:', inviteError);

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

    // Link the pending invitation to the newly created Auth user.
    const { error: updateError } = await supabaseAdmin
      .from('team_invitations')
      .update({
        auth_user_id: invitedUserId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', invitation.id);

    if (updateError) {
      console.error('[Team Invitation] Auth user linking failed:', updateError);

      await supabaseAdmin.auth.admin.deleteUser(invitedUserId);

      await supabaseAdmin
        .from('team_invitations')
        .delete()
        .eq('id', invitation.id);

      invitationId = null;
      invitedUserId = null;

      return jsonError('We could not complete this invitation.', 500);
    }

    // Send the invitation email.
    const safeBusinessName = escapeHtml(business.name);
    const invitationLink = escapeHtml(inviteData.properties.action_link);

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

              <p style="margin:18px 0 0;color:#c6ccc4;font-size:16px;line-height:1.8;">
                Monietar helps businesses maintain clearer financial records.
                As a team assistant, you'll be able to work with the Cash Vaults
                assigned to you by the business owner, view their balances and
                activity, and record cash movements.
              </p>

              <div style="margin:28px 0;padding:20px;border-left:3px solid #79b58a;background:#293029;">
                <p style="margin:0;color:#ffffff;font-size:15px;line-height:1.7;">
                  This invitation is for a new Monietar account and expires in
                  seven days. Your access will begin only after you complete
                  registration and accept the invitation.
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
      console.error('[Team Invitation] Email dispatch failed:', emailError);

      // Roll back the newly created Auth user and invitation.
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
          status: 'pending',
          expires_at: expiresAt,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error('[Team Invitation] Unexpected error:', error);

    // Best-effort cleanup if an unexpected error occurs mid-flow.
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
      'Something went wrong while creating the invitation.',
      500,
    );
  }
}
