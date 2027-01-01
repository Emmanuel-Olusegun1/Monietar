
import { NextResponse } from 'next/server';

import { getAssistantAccess } from '@/lib/assistant/access';
import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { success: false, message },
    {
      status,
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}

export async function GET() {
  try {
    const access = await getAssistantAccess();

    if (!access.success) {
      return jsonError(access.message, access.status);
    }

    const { context } = access;
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonError('You must be signed in.', 401);
    }

    // 2. Load the business already verified for this assistant.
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
        .eq('id', context.businessId)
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

    // 3. Load assigned vault identifiers for the sales workflow.
    const { data: vaultAssignments, error: vaultError } =
      await supabaseAdmin
        .from('cash_vault_access')
        .select('cash_vault_id')
        .eq('business_id', business.id)
        .eq('member_user_id', context.userId);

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

    // 4. Resolve a display name from available account metadata.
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

    // 5. Return the assistant dashboard context.
    return NextResponse.json(
      {
        success: true,
        assistant: {
          id: user.id,
          email: user.email ?? null,
          name: displayName,
          first_name: firstName || null,
          last_name: lastName || null,
          role: context.role,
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
        permissions: context.permissions,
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
