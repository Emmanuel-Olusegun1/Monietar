
import { NextResponse } from 'next/server';

import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';

const MODULES = [
  'overview',
  'cash_vault',
  'inventory',
  'sales',
  'transactions',
  'reports',
] as const;

const ROLES = [
  'Shop Attendant',
  'Cashier',
  'Inventory Manager',
  'Accountant',
  'Manager',
  'Custom',
] as const;

type ModuleKey = (typeof MODULES)[number];
type AssistantRole = (typeof ROLES)[number];

type ModulePermission = {
  module: ModuleKey;
  can_view: boolean;
  can_create: boolean;
  can_update: boolean;
  can_delete: boolean;
};

type AcceptInvitationBody = {
  invitation_id?: string;
  name?: string;
  phone?: string;
};

const jsonError = (message: string, status: number) =>
  NextResponse.json({ error: message }, { status });

function isAssistantRole(value: unknown): value is AssistantRole {
  return (
    typeof value === 'string' &&
    ROLES.includes(value as AssistantRole)
  );
}

/**
 * Validate the saved permission configuration.
 * Permissions are read from the invitation record, never from
 * the assistant's request body.
 */
function validatePermissions(
  value: unknown,
): ModulePermission[] | null {
  if (!Array.isArray(value) || value.length !== MODULES.length) {
    return null;
  }

  const normalized: ModulePermission[] = [];
  const seen = new Set<string>();

  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return null;
    }

    const permission = item as Record<string, unknown>;

    if (
      typeof permission.module !== 'string' ||
      !MODULES.includes(permission.module as ModuleKey) ||
      seen.has(permission.module)
    ) {
      return null;
    }

    const flags = [
      'can_view',
      'can_create',
      'can_update',
      'can_delete',
    ] as const;

    for (const flag of flags) {
      if (typeof permission[flag] !== 'boolean') {
        return null;
      }
    }

    seen.add(permission.module);

    normalized.push({
      module: permission.module as ModuleKey,
      can_view: permission.can_view as boolean,
      can_create: permission.can_create as boolean,
      can_update: permission.can_update as boolean,
      can_delete: permission.can_delete as boolean,
    });
  }

  if (seen.size !== MODULES.length) {
    return null;
  }

  return MODULES.map(
    (module) =>
      normalized.find((item) => item.module === module)!,
  );
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonError(
        'Your invitation session has expired. Please open your invitation link again.',
        401,
      );
    }

    let body: AcceptInvitationBody;

    try {
      body = (await request.json()) as AcceptInvitationBody;
    } catch {
      return jsonError('Invalid request body.', 400);
    }

    const invitationId =
      typeof body.invitation_id === 'string'
        ? body.invitation_id.trim()
        : '';

    const name =
      typeof body.name === 'string'
        ? body.name.trim()
        : '';

    const phone =
      typeof body.phone === 'string'
        ? body.phone.trim() || null
        : null;

    if (!invitationId || !name) {
      return jsonError(
        'Invitation details are incomplete.',
        400,
      );
    }

    if (name.length > 150 || (phone && phone.length > 40)) {
      return jsonError(
        'Please check your profile details and try again.',
        400,
      );
    }

    if (
      user.user_metadata?.account_type !== 'team_assistant' ||
      user.user_metadata?.invitation_id !== invitationId
    ) {
      return jsonError(
        'This account is not associated with the invitation.',
        403,
      );
    }

    // Retrieve the invitation and its owner-configured permissions.
    const {
      data: invitation,
      error: invitationError,
    } = await supabaseAdmin
      .from('team_invitations')
      .select(`
        id,
        business_id,
        email,
        invited_by,
        auth_user_id,
        status,
        expires_at,
        assistant_role,
        permissions
      `)
      .eq('id', invitationId)
      .maybeSingle();

    if (invitationError || !invitation) {
      console.error(
        'INVITATION_LOOKUP_ERROR:',
        invitationError,
      );

      return jsonError(
        'This invitation could not be found.',
        404,
      );
    }

    if (invitation.status !== 'pending') {
      return jsonError(
        'This invitation has already been used or revoked.',
        409,
      );
    }

    if (
      new Date(invitation.expires_at).getTime() <= Date.now()
    ) {
      await supabaseAdmin
        .from('team_invitations')
        .update({
          status: 'expired',
          updated_at: new Date().toISOString(),
        })
        .eq('id', invitationId)
        .eq('status', 'pending');

      return jsonError(
        'This invitation has expired. Please ask the business owner to send another.',
        410,
      );
    }

    if (
      !user.email ||
      user.email.toLowerCase() !== invitation.email.toLowerCase()
    ) {
      return jsonError(
        'Your signed-in email does not match the invited email.',
        403,
      );
    }

    if (
      invitation.auth_user_id &&
      invitation.auth_user_id !== user.id
    ) {
      return jsonError(
        'This invitation belongs to a different account.',
        403,
      );
    }

    if (!invitation.invited_by) {
      console.error(
        'INVITATION_OWNER_MISSING:',
        invitation.id,
      );

      return jsonError(
        'The invitation owner could not be verified. Please contact the business owner.',
        500,
      );
    }

    // Validate the role and permissions saved by the owner.
    const role = isAssistantRole(invitation.assistant_role)
      ? invitation.assistant_role
      : null;

    const permissions = validatePermissions(
      invitation.permissions,
    );

    if (!role || !permissions) {
      console.error(
        'INVITATION_PERMISSION_CONFIGURATION_INVALID:',
        {
          invitation_id: invitation.id,
          role: invitation.assistant_role,
        },
      );

      return jsonError(
        'The permissions attached to this invitation are invalid. Please ask the business owner to send a new invitation.',
        500,
      );
    }

    // Confirm that the invitation still belongs to an active business.
    const { data: business, error: businessError } =
      await supabaseAdmin
        .from('businesses')
        .select('id, owner_id, is_active')
        .eq('id', invitation.business_id)
        .maybeSingle();

    if (businessError || !business) {
      console.error(
        'INVITATION_BUSINESS_LOOKUP_ERROR:',
        businessError,
      );

      return jsonError(
        'The business associated with this invitation could not be verified.',
        404,
      );
    }

    if (
      business.is_active !== true ||
      business.owner_id !== invitation.invited_by
    ) {
      return jsonError(
        'This business invitation is no longer valid.',
        403,
      );
    }

    const now = new Date().toISOString();

    // Check for an existing membership.
    // Never allow an invitation to modify an owner membership.
    const {
      data: existingMembership,
      error: membershipLookupError,
    } = await supabaseAdmin
      .from('business_members')
      .select('id, is_owner')
      .eq('business_id', invitation.business_id)
      .eq('user_id', user.id)
      .maybeSingle();

    if (membershipLookupError) {
      console.error(
        'EXISTING_MEMBERSHIP_LOOKUP_ERROR:',
        membershipLookupError,
      );

      return jsonError(
        'We could not verify your existing business membership.',
        500,
      );
    }

    if (existingMembership?.is_owner === true) {
      return jsonError(
        'An owner account cannot accept an assistant invitation.',
        403,
      );
    }

    // Create or update the assistant membership.
    // The role comes exclusively from the owner's invitation.
    const { error: memberError } = await supabaseAdmin
      .from('business_members')
      .upsert(
        {
          business_id: invitation.business_id,
          user_id: user.id,
          role,
          is_owner: false,
          invited_by: invitation.invited_by,
          invited_at: now,
          accepted_at: now,
          updated_at: now,
        },
        {
          onConflict: 'business_id,user_id',
        },
      );

    if (memberError) {
      console.error(
        'TEAM_MEMBERSHIP_CREATE_ERROR:',
        memberError,
      );

      return jsonError(
        'We could not activate your team membership. Please try again.',
        500,
      );
    }

    // Replace any previous permission configuration for this
    // membership with the exact configuration saved by the owner.
    //
    // If insertion fails, no old permissions remain. This is
    // intentionally fail-closed and the request can be retried.
    const { error: deletePermissionsError } =
      await supabaseAdmin
        .from('business_member_permissions')
        .delete()
        .eq('business_id', invitation.business_id)
        .eq('member_user_id', user.id);

    if (deletePermissionsError) {
      console.error(
        'TEAM_PERMISSION_CLEANUP_ERROR:',
        deletePermissionsError,
      );

      return jsonError(
        'Your membership was created, but permissions could not be prepared. Please retry.',
        500,
      );
    }

    const permissionRows = permissions.map((permission) => ({
      business_id: invitation.business_id,
      member_user_id: user.id,
      module: permission.module,
      can_view: permission.can_view,
      can_create: permission.can_create,
      can_update: permission.can_update,
      can_delete: permission.can_delete,
      granted_by: invitation.invited_by,
      created_at: now,
      updated_at: now,
    }));

    const { error: permissionInsertError } =
      await supabaseAdmin
        .from('business_member_permissions')
        .insert(permissionRows);

    if (permissionInsertError) {
      console.error(
        'TEAM_PERMISSION_CREATE_ERROR:',
        permissionInsertError,
      );

      return jsonError(
        'Your membership was created, but your permissions could not be activated. Please retry.',
        500,
      );
    }

    // Update the assistant's profile without assigning a business name.
    const { error: profileError } = await supabaseAdmin
      .from('users')
      .update({
        name,
        email: user.email,
        phone,
        updated_at: now,
      })
      .eq('id', user.id);

    if (profileError) {
      console.error(
        'ASSISTANT_PROFILE_UPDATE_ERROR:',
        profileError,
      );

      return jsonError(
        'Your membership and permissions were created, but your profile could not be updated. Please retry.',
        500,
      );
    }

    // Mark the invitation as accepted only after membership,
    // permissions, and profile updates succeed.
    const {
      data: acceptedInvitation,
      error: acceptError,
    } = await supabaseAdmin
      .from('team_invitations')
      .update({
        status: 'accepted',
        accepted_at: now,
        updated_at: now,
      })
      .eq('id', invitationId)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();

    if (acceptError || !acceptedInvitation) {
      console.error(
        'INVITATION_ACCEPT_UPDATE_ERROR:',
        acceptError,
      );

      return jsonError(
        'Your membership and permissions were created, but the invitation status could not be updated. Please retry or contact the business owner.',
        500,
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Your team membership has been activated.',
      membership: {
        business_id: invitation.business_id,
        role,
        permissions,
      },
    });
  } catch (error) {
    console.error(
      'ACCEPT_TEAM_INVITATION_ERROR:',
      error,
    );

    return jsonError(
      'An unexpected error occurred while accepting your invitation.',
      500,
    );
  }
}
