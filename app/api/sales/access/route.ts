
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET() {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Authentication required.' },
        { status: 401 }
      );
    }

    let business: {
      id: string;
      owner_id: string;
      name: string;
      legal_name?: string | null;
      email?: string | null;
      phone?: string | null;
      address?: string | null;
      logo_url?: string | null;
    } | null = null;

    // First, check whether the signed-in user owns a business.
    const { data: ownedBusiness, error: ownerError } = await supabase
      .from('businesses')
      .select('id, owner_id, name, legal_name, email, phone, address, logo_url')
      .eq('owner_id', user.id)
      .limit(1)
      .maybeSingle();

    if (ownerError) {
      console.error('Sales business lookup failed:', ownerError);
      return NextResponse.json(
        { error: 'Unable to load your business.' },
        { status: 500 }
      );
    }

    if (ownedBusiness) {
      business = ownedBusiness;
    } else {
      // Otherwise, resolve the user's accepted assistant membership.
      const { data: membership, error: membershipError } = await supabase
        .from('business_members')
        .select('business_id')
        .eq('user_id', user.id)
        .eq('is_owner', false)
        .not('accepted_at', 'is', null)
        .limit(1)
        .maybeSingle();

      if (membershipError) {
        console.error('Sales membership lookup failed:', membershipError);
        return NextResponse.json(
          { error: 'Unable to verify your business membership.' },
          { status: 500 }
        );
      }

      if (membership) {
        const { data: memberBusiness, error: businessError } =
          await supabase
            .from('businesses')
            .select(
              'id, owner_id, name, legal_name, email, phone, address, logo_url'
            )
            .eq('id', membership.business_id)
            .maybeSingle();

        if (businessError) {
          console.error('Sales business lookup failed:', businessError);
          return NextResponse.json(
            { error: 'Unable to load your business.' },
            { status: 500 }
          );
        }

        business = memberBusiness;
      }
    }

    if (!business) {
      return NextResponse.json(
        { error: 'No active business was found for this account.' },
        { status: 403 }
      );
    }

    const [viewPermission, createPermission, subscription] =
      await Promise.all([
        supabase.rpc('has_business_module_permission', {
          p_business_id: business.id,
          p_module: 'sales',
          p_action: 'view',
        }),
        supabase.rpc('has_business_module_permission', {
          p_business_id: business.id,
          p_module: 'sales',
          p_action: 'create',
        }),
        supabase
          .from('subscriptions')
          .select('id')
          .eq('user_id', business.owner_id)
          .eq('status', 'active')
          .in('plan', ['growing_merchant', 'borderless_pro'])
          .gt('ends_at', new Date().toISOString())
          .limit(1)
          .maybeSingle(),
      ]);

    if (viewPermission.error || createPermission.error) {
      console.error(
        'Sales permission check failed:',
        viewPermission.error || createPermission.error
      );

      return NextResponse.json(
        { error: 'Unable to verify Sales permissions.' },
        { status: 500 }
      );
    }

    if (subscription.error) {
      console.error('Sales subscription lookup failed:', subscription.error);
      return NextResponse.json(
        { error: 'Unable to verify the business subscription.' },
        { status: 500 }
      );
    }

    const canViewSales = viewPermission.data === true;
    const canCreateSales = createPermission.data === true;

    if (!canViewSales) {
      return NextResponse.json(
        {
          error: 'You do not have permission to view Sales for this business.',
          businessId: business.id,
          canViewSales: false,
          canCreateSales: false,
        },
        { status: 403 }
      );
    }

    return NextResponse.json({
      businessId: business.id,
      ownerId: business.owner_id,
      businessProfile: {
        name: business.name,
        legalName: business.legal_name ?? null,
        email: business.email ?? null,
        phone: business.phone ?? null,
        address: business.address ?? null,
        logoUrl: business.logo_url ?? null,
      },
      canViewSales,
      canCreateSales,
      hasPaidPlan: Boolean(subscription.data),
    });
  } catch (error) {
    console.error('Sales access endpoint error:', error);

    return NextResponse.json(
      { error: 'An unexpected error occurred while loading Sales.' },
      { status: 500 }
    );
  }
}
