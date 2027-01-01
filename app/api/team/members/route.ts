import { NextResponse } from 'next/server';

import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const jsonError = (message: string, status: number) =>
  NextResponse.json({ message }, { status });

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function getOwnerBusiness(ownerId: string) {
  const { data: business, error } = await supabaseAdmin
    .from('businesses')
    .select('id')
    .eq('owner_id', ownerId)
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('[Team Members] Business lookup failed:', error);
    throw new Error('We could not verify your business.');
  }

  return business;
}

async function getOwner() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) return null;

  return user;
}

export async function PATCH(request: Request) {
  try {
    const user = await getOwner();

    if (!user) {
      return jsonError('You must be signed in to manage staff.', 401);
    }

    let body: { member_user_id?: unknown; disabled?: unknown };

    try {
      body = await request.json();
    } catch {
      return jsonError('Invalid request body.', 400);
    }

    if (
      typeof body.member_user_id !== 'string' ||
      !UUID_REGEX.test(body.member_user_id) ||
      typeof body.disabled !== 'boolean'
    ) {
      return jsonError('A valid member and access state are required.', 400);
    }

    if (body.member_user_id === user.id) {
      return jsonError('You cannot disable your owner account.', 400);
    }

    const business = await getOwnerBusiness(user.id);

    if (!business) {
      return jsonError('No active business was found.', 404);
    }

    const { data: member, error: memberError } = await supabaseAdmin
      .from('business_members')
      .select('id, user_id, is_owner, accepted_at, removed_at')
      .eq('business_id', business.id)
      .eq('user_id', body.member_user_id)
      .eq('is_owner', false)
      .not('accepted_at', 'is', null)
      .maybeSingle();

    if (memberError) {
      console.error('[Team Members] Member lookup failed:', memberError);
      return jsonError('We could not verify this team member.', 500);
    }

    if (!member || member.removed_at) {
      return jsonError('This active team member was not found.', 404);
    }

    const now = new Date().toISOString();
    const { error: updateError } = await supabaseAdmin
      .from('business_members')
      .update({
        disabled_at: body.disabled ? now : null,
        updated_at: now,
      })
      .eq('id', member.id)
      .eq('business_id', business.id);

    if (updateError) {
      console.error('[Team Members] Access update failed:', updateError);
      return jsonError('We could not update staff access.', 500);
    }

    return NextResponse.json({
      success: true,
      member_user_id: member.user_id,
      disabled: body.disabled,
    });
  } catch (error) {
    console.error('[Team Members] Disable request failed:', error);
    return jsonError(
      error instanceof Error
        ? error.message
        : 'Something went wrong while updating staff access.',
      500,
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getOwner();

    if (!user) {
      return jsonError('You must be signed in to manage staff.', 401);
    }

    let body: { member_user_id?: unknown };

    try {
      body = await request.json();
    } catch {
      return jsonError('Invalid request body.', 400);
    }

    if (
      typeof body.member_user_id !== 'string' ||
      !UUID_REGEX.test(body.member_user_id)
    ) {
      return jsonError('A valid team member is required.', 400);
    }

    if (body.member_user_id === user.id) {
      return jsonError('You cannot remove your owner account.', 400);
    }

    const business = await getOwnerBusiness(user.id);

    if (!business) {
      return jsonError('No active business was found.', 404);
    }

    const { data: member, error: memberError } = await supabaseAdmin
      .from('business_members')
      .select('id, user_id, is_owner, accepted_at, removed_at')
      .eq('business_id', business.id)
      .eq('user_id', body.member_user_id)
      .eq('is_owner', false)
      .not('accepted_at', 'is', null)
      .maybeSingle();

    if (memberError) {
      console.error('[Team Members] Member lookup failed:', memberError);
      return jsonError('We could not verify this team member.', 500);
    }

    if (!member || member.removed_at) {
      return jsonError('This team member was not found.', 404);
    }

    const now = new Date().toISOString();
    const { error: assignmentError } = await supabaseAdmin
      .from('cash_vault_access')
      .delete()
      .eq('business_id', business.id)
      .eq('member_user_id', member.user_id);

    if (assignmentError) {
      console.error(
        '[Team Members] Cash Vault assignment removal failed:',
        assignmentError,
      );

      return jsonError(
        "We could not remove this member's Cash Vault assignments.",
        500,
      );
    }

    const { error: removeError } = await supabaseAdmin
      .from('business_members')
      .update({
        disabled_at: now,
        removed_at: now,
        updated_at: now,
      })
      .eq('id', member.id)
      .eq('business_id', business.id);

    if (removeError) {
      console.error('[Team Members] Removal failed:', removeError);
      return jsonError('We could not remove this team member.', 500);
    }

    return NextResponse.json({
      success: true,
      member_user_id: member.user_id,
      removed: true,
    });
  } catch (error) {
    console.error('[Team Members] Removal request failed:', error);
    return jsonError(
      error instanceof Error
        ? error.message
        : 'Something went wrong while removing this team member.',
      500,
    );
  }
}
