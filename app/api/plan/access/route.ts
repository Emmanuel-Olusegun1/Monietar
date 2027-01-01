import { NextResponse } from 'next/server';

import { getPlanAccessForUser } from '@/lib/plan-access';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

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
        { status: 401 },
      );
    }

    return NextResponse.json(await getPlanAccessForUser(user.id));
  } catch (error) {
    console.error('Plan access endpoint failed:', error);
    return NextResponse.json(
      { error: 'Unable to load your current plan.' },
      { status: 500 },
    );
  }
}
