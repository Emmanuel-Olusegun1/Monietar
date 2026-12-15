
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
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
        { success: false, message: 'Please sign in to continue.' },
        { status: 401 }
      );
    }

    const { data: payments, error } = await supabaseAdmin
      .from('payment_orders')
      .select(`
        id,
        reference,
        product_type,
        product_code,
        amount,
        currency,
        status,
        provider,
        paid_at,
        fulfilled_at,
        created_at
      `)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      console.error('Payment history lookup failed:', error);

      return NextResponse.json(
        {
          success: false,
          message: 'Unable to retrieve your payment history.',
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      payments: payments || [],
    });
  } catch (error) {
    console.error('Payment history error:', error);

    return NextResponse.json(
      {
        success: false,
        message: 'Something went wrong while retrieving your payments.',
      },
      { status: 500 }
    );
  }
}
