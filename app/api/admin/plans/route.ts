import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { createClient } from '@supabase/supabase-js';

const getAdminEmails = () =>
  (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

const createAdminClient = () => {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    throw new Error('Supabase service role key not configured');
  }

  return createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
};

async function loadAllRows<T>(
  loadPage: (from: number, to: number) => PromiseLike<{
    data: T[] | null;
    error: { message: string } | null;
  }>,
): Promise<T[]> {
  const pageSize = 1000;
  const rows: T[] = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await loadPage(from, from + pageSize - 1);
    if (error) throw error;

    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) return rows;
  }
}

export async function GET(request: NextRequest) {
  const authClient = createRouteHandlerClient({ cookies });
  const { data: { user } } = await authClient.auth.getUser();

  const admins = getAdminEmails();
  const headerEmail = (request.headers.get('x-admin-email') || '').toLowerCase();
  const isAdmin =
    (user?.email && admins.includes(user.email.toLowerCase())) ||
    (headerEmail && admins.includes(headerEmail));

  if (!isAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabase = createAdminClient();
    const [users, subscriptions] = await Promise.all([
      loadAllRows<{ id: string }>((from, to) =>
        supabase.from('users').select('id').range(from, to),
      ),
      loadAllRows<{
        user_id: string;
        plan: string;
        starts_at: string | null;
        ends_at: string | null;
        created_at: string | null;
      }>((from, to) =>
        supabase
          .from('subscriptions')
          .select('user_id, plan, starts_at, ends_at, created_at')
          .eq('status', 'active')
          .order('created_at', { ascending: true })
          .range(from, to),
      ),
    ]);

    const now = Date.now();
    const currentSubscriptions = new Map<
      string,
      {
        plan: string;
        startsAt: number;
        createdAt: number;
      }
    >();

    for (const subscription of subscriptions) {
      const startsAt =
        subscription.starts_at === null
          ? Number.NEGATIVE_INFINITY
          : Date.parse(subscription.starts_at);
      const endsAt =
        subscription.ends_at === null
          ? Number.POSITIVE_INFINITY
          : Date.parse(subscription.ends_at);

      if (
        (Number.isFinite(startsAt) || startsAt === Number.NEGATIVE_INFINITY) &&
        (Number.isFinite(endsAt) || endsAt === Number.POSITIVE_INFINITY) &&
        startsAt <= now &&
        endsAt > now
      ) {
        const existing = currentSubscriptions.get(subscription.user_id);
        const createdAt = subscription.created_at
          ? Date.parse(subscription.created_at)
          : 0;

        if (
          !existing ||
          startsAt > existing.startsAt ||
          (startsAt === existing.startsAt && createdAt > existing.createdAt)
        ) {
          currentSubscriptions.set(subscription.user_id, {
            plan: subscription.plan,
            startsAt,
            createdAt,
          });
        }
      }
    }

    const planNames: Record<string, string> = {
      retail_starter: 'Retail Starter',
      growing_merchant: 'Growing Merchant',
      borderless_pro: 'Borderless Pro',
    };
    const counts: Record<string, number> = {
      'Retail Starter': 0,
      'Growing Merchant': 0,
      'Borderless Pro': 0,
    };

    for (const user of users) {
      const plan = currentSubscriptions.get(user.id)?.plan;
      const name = planNames[plan ?? 'retail_starter'] ?? 'Retail Starter';
      counts[name] += 1;
    }

    return NextResponse.json({ plans: counts });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to load plans' }, { status: 500 });
  }
}
