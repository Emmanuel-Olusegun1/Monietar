import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

type Day = { day: string; active: number; signups: number; entries: number };
type Metrics = {
    users: number; new_7d: number; new_prev: number; dau: number; wau: number; wau_prev: number;
    mau: number; activated: number; dormant: number; cohort: number; retained: number; entries: number;
    totals: { currency: string; type: string; count: number; total: number }[];
    daily: Day[];
};

// Server only: checks the admin role before using the service role key
async function getMetrics(): Promise<Metrics> {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const store = await cookies();
    const session = createServerClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        cookies: { getAll: () => store.getAll(), setAll: () => {} },
    });
    const { data: { user } } = await session.auth.getUser();
    if (user?.app_metadata.role !== 'admin') notFound();

    const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!);
    const { data, error } = await admin.rpc('admin_analytics');
    if (error) throw new Error(error.message);
    return data as Metrics;
}

const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '—');
const change = (now: number, before: number) =>
    before ? `${now >= before ? '+' : ''}${Math.round(((now - before) / before) * 100)}% vs previous 7 days` : 'No earlier data yet';

function Group({ title, cards }: { title: string; cards: [string, string | number, string][] }) {
    return (
        <section>
            <h2 className="mb-3 text-sm font-semibold">{title}</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {cards.map(([label, value, note]) => (
                    <div key={label} className="border border-gray-200 bg-white p-5">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-gray-500">{label}</p>
                        <p className="mt-2 text-3xl font-semibold tabular-nums">{value.toLocaleString()}</p>
                        <p className="mt-1 text-xs text-gray-500">{note}</p>
                    </div>
                ))}
            </div>
        </section>
    );
}

function Chart({ title, data, field }: { title: string; data: Day[]; field: 'active' | 'signups' | 'entries' }) {
    const peak = Math.max(1, ...data.map((d) => d[field]));
    return (
        <section className="border border-gray-200 bg-white p-5">
            <div className="flex justify-between text-sm">
                <h2 className="font-semibold">{title}</h2>
                <span className="text-xs text-gray-500">30 days · peak {Math.max(0, ...data.map((d) => d[field]))}</span>
            </div>
            <div className="mt-4 flex h-32 items-end gap-px">
                {data.map((d) => (
                    <div key={d.day} title={`${d.day}: ${d[field]}`} className="flex-1 bg-emerald-900" style={{ height: `${(d[field] / peak) * 100}%` }} />
                ))}
            </div>
        </section>
    );
}

export default async function AnalyticsPage() {
    const m = await getMetrics();

    return (
        <main className="min-h-screen bg-[#f1f1f1] px-5 py-8 text-gray-900 sm:px-8">
            <div className="mx-auto max-w-6xl space-y-8">
                <header className="flex items-end justify-between border-b border-gray-300 pb-4">
                    <h1 className="text-3xl font-semibold tracking-tight text-emerald-900">Analytics</h1>
                    <Link href="/admin" className="text-sm text-emerald-900 underline">Back to admin</Link>
                </header>

                <Group title="Active users" cards={[
                    ['DAU', m.dau, 'Recorded today'],
                    ['WAU', m.wau, change(m.wau, m.wau_prev)],
                    ['MAU', m.mau, 'Last 30 days'],
                    ['Stickiness', percent(m.dau, m.mau), 'DAU ÷ MAU'],
                ]} />

                <Group title="Growth and retention" cards={[
                    ['Users', m.users, 'All sign-ups'],
                    ['New users', m.new_7d, change(m.new_7d, m.new_prev)],
                    ['Activation', percent(m.activated, m.users), 'Recorded at least once'],
                    ['Week-2 retention', percent(m.retained, m.cohort), `${m.retained} of ${m.cohort} joined 8–14 days ago`],
                    ['Dormant', m.dormant, 'No entry in 30 days'],
                    ['Never recorded', m.users - m.activated, 'Signed up only'],
                    ['Entries', m.entries, 'All time'],
                    ['Per active user', m.activated ? (m.entries / m.activated).toFixed(1) : '—', 'Average entries'],
                ]} />

                <div className="grid gap-3 lg:grid-cols-3">
                    <Chart title="Active users" data={m.daily} field="active" />
                    <Chart title="Sign-ups" data={m.daily} field="signups" />
                    <Chart title="Entries" data={m.daily} field="entries" />
                </div>

                <section className="overflow-x-auto border border-gray-200 bg-white p-5">
                    <h2 className="text-sm font-semibold">Amount recorded through Monietar</h2>
                    <table className="mt-3 w-full text-left text-sm">
                        <thead className="text-xs text-gray-500">
                            <tr><th className="py-2">Type</th><th>Currency</th><th>Entries</th><th className="text-right">Total</th></tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {m.totals.map((t) => (
                                <tr key={`${t.currency}-${t.type}`}>
                                    <td className="py-2 capitalize">{t.type}</td>
                                    <td>{t.currency}</td>
                                    <td className="tabular-nums">{t.count.toLocaleString()}</td>
                                    <td className="text-right font-semibold tabular-nums">{Number(t.total).toLocaleString()}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {m.totals.length === 0 && <p className="py-2 text-sm text-gray-500">No entries yet.</p>}
                </section>
            </div>
        </main>
    );
}