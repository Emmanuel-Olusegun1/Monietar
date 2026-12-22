
import { NextResponse } from 'next/server';

import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';

type AcceptInvitationBody = {
  invitation_id?: string;
  name?: string;
  phone?: string;
};

export async function POST(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Your invitation session has expired. Please open your invitation link again.' },
        { status: 401 }
      );
    }

    const body = (await request.json()) as AcceptInvitationBody;

    const invitationId = body.invitation_id?.trim();
    const name = body.name?.trim();
    const phone = body.phone?.trim() || null;

    if (!invitationId || !name) {
      return NextResponse.json(
        { error: 'Invitation details are incomplete.' },
        { status: 400 }
      );
    }

    if (
      user.user_metadata?.account_type !== 'team_assistant' ||
      user.user_metadata?.invitation_id !== invitationId
    ) {
      return NextResponse.json(
        { error: 'This account is not associated with the invitation.' },
        { status: 403 }
      );
    }

    const { data: invitation, error: invitationError } =
      await supabaseAdmin
        .from('team_invitations')
        .select(
          'id, business_id, email, invited_by, auth_user_id, status, expires_at'
        )
        .eq('id', invitationId)
        .maybeSingle();

    if (invitationError || !invitation) {
      console.error('INVITATION_LOOKUP_ERROR:', invitationError);

      return NextResponse.json(
        { error: 'This invitation could not be found.' },
        { status: 404 }
      );
    }

    if (invitation.status !== 'pending') {
      return NextResponse.json(
        { error: 'This invitation has already been used or revoked.' },
        { status: 409 }
      );
    }

    if (new Date(invitation.expires_at).getTime() <= Date.now()) {
      await supabaseAdmin
        .from('team_invitations')
        .update({ status: 'expired' })
        .eq('id', invitationId)
        .eq('status', 'pending');

      return NextResponse.json(
        { error: 'This invitation has expired. Please ask the business owner to send another.' },
        { status: 410 }
      );
    }

    if (
      !user.email ||
      user.email.toLowerCase() !== invitation.email.toLowerCase()
    ) {
      return NextResponse.json(
        { error: 'Your signed-in email does not match the invited email.' },
        { status: 403 }
      );
    }

    if (
      invitation.auth_user_id &&
      invitation.auth_user_id !== user.id
    ) {
      return NextResponse.json(
        { error: 'This invitation belongs to a different account.' },
        { status: 403 }
      );
    }

    // Ensure this is an assistant membership, never an owner membership.
    const { error: memberError } = await supabaseAdmin
      .from('business_members')
      .upsert(
        {
          business_id: invitation.business_id,
          user_id: user.id,
          role: 'Assistant',
          is_owner: false,
          invited_by: invitation.invited_by,
          invited_at: new Date().toISOString(),
          accepted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: 'business_id,user_id',
        }
      );

    if (memberError) {
      console.error('TEAM_MEMBERSHIP_CREATE_ERROR:', memberError);

      return NextResponse.json(
        { error: 'We could not activate your team membership. Please try again.' },
        { status: 500 }
      );
    }

    // Update the assistant's profile without assigning a business name.
    const { error: profileError } = await supabaseAdmin
      .from('users')
      .update({
        name,
        email: user.email,
        phone,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id);

    if (profileError) {
      console.error('ASSISTANT_PROFILE_UPDATE_ERROR:', profileError);

      return NextResponse.json(
        { error: 'Your membership was created, but your profile could not be updated. Please retry.' },
        { status: 500 }
      );
    }

    // Mark the invitation as accepted only after membership creation.
    const { data: acceptedInvitation, error: acceptError } =
      await supabaseAdmin
        .from('team_invitations')
        .update({
          status: 'accepted',
          accepted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', invitationId)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();

    if (acceptError || !acceptedInvitation) {
      console.error('INVITATION_ACCEPT_UPDATE_ERROR:', acceptError);

      return NextResponse.json(
        { error: 'Your membership was created, but the invitation status could not be updated. Please contact the business owner.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Your team membership has been activated.',
    });
  } catch (error) {
    console.error('ACCEPT_TEAM_INVITATION_ERROR:', error);

    return NextResponse.json(
      { error: 'An unexpected error occurred while accepting your invitation.' },
      { status: 500 }
    );
  }
}
