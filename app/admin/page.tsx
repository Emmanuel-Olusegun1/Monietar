import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

type Metrics = {
    users: number;
    new_7d: number;
    dau: number;
    wau: number;
    mau: number;
    activated: number;
    entries: number;
    totals: { currency: string; type: string; total: number }[];
    daily: { day: string; active: number }[];
};

// Runs on the server only, so the service role key never reaches the browser
async function getMetrics(): Promise<Metrics> {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const store = await cookies();

    const session = createServerClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        cookies: { getAll: () => store.getAll(), setAll: () => {} },
    });
    const { data: { user } } = await session.auth.getUser();
    if (user?.app_metadata.role !== 'admin') notFound();

    const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!);
    const { data, error } = await admin.rpc('admin_metrics');
    if (error) throw new Error(error.message);
    return data as Metrics;
}

const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '0%');

function Card({ label, value, note }: { label: string; value: string | number; note: string }) {
    return (
        <div className="border border-gray-200 bg-white p-5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-gray-500">{label}</p>
            <p className="mt-2 text-3xl font-semibold tabular-nums text-gray-950">{value}</p>
            <p className="mt-1 text-xs text-gray-500">{note}</p>
        </div>
    );
}

export default async function AdminPage() {
    const m = await getMetrics();
    const peak = Math.max(1, ...m.daily.map((d) => d.active));

    return (
        <main className="min-h-screen bg-[#f1f1f1] px-5 py-8 text-gray-900 sm:px-8">
            <div className="mx-auto max-w-6xl space-y-8">
                <h1 className="text-3xl font-semibold tracking-tight text-emerald-900">Admin overview</h1>

                <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <Card label="DAU" value={m.dau} note="Recorded today" />
                    <Card label="WAU" value={m.wau} note="Last 7 days" />
                    <Card label="MAU" value={m.mau} note="Last 30 days" />
                    <Card label="Stickiness" value={percent(m.dau, m.mau)} note="DAU ÷ MAU" />
                    <Card label="Users" value={m.users.toLocaleString()} note="All sign-ups" />
                    <Card label="New users" value={m.new_7d} note="Last 7 days" />
                    <Card label="Activation" value={percent(m.activated, m.users)} note="Recorded at least once" />
                    <Card label="Entries" value={m.entries.toLocaleString()} note="All time" />
                </section>

                <section className="border border-gray-200 bg-white p-5">
                    <h2 className="text-sm font-semibold">Total amount recorded</h2>
                    <ul className="mt-3 divide-y divide-gray-100">
                        {m.totals.map((t) => (
                            <li key={`${t.currency}-${t.type}`} className="flex justify-between py-2 text-sm">
                                <span className="capitalize text-gray-600">{t.type}</span>
                                <span className="font-semibold tabular-nums">{t.currency} {Number(t.total).toLocaleString()}</span>
                            </li>
                        ))}
                        {m.totals.length === 0 && <li className="py-2 text-sm text-gray-500">No entries yet.</li>}
                    </ul>
                </section>

                <section className="border border-gray-200 bg-white p-5">
                    <h2 className="text-sm font-semibold">Daily active users, last 30 days</h2>
                    <div className="mt-4 flex h-40 items-end gap-1">
                        {m.daily.map((d) => (
                            <div
                                key={d.day}
                                title={`${d.day}: ${d.active}`}
                                className="flex-1 bg-emerald-900"
                                style={{ height: `${(d.active / peak) * 100}%` }}
                            />
                        ))}
                    </div>
                </section>
            </div>
        </main>
    );
}