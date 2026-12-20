'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, Bell, Building2, Check, ChevronRight, CreditCard, Globe2,
  HelpCircle, KeyRound, Lock, Loader2, Mail, Monitor, Save, ShieldCheck,
  Smartphone, User, WalletCards,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { ConfirmModal } from '@/app/components/dashboard/ConfirmModal';

type Section = 'profile' | 'business' | 'preferences' | 'notifications' | 'security' | 'connections' | 'plan';
type Plan = 'retail-starter' | 'growing-merchant' | 'borderless-pro';
type Profile = { firstName: string; lastName: string; email: string; phone: string; emailConfirmed: boolean };
type Business = { name: string; type: string; country: string; currency: string };
type Preferences = { language: string; timezone: string; dateFormat: string; weekStarts: string };
type Notifications = { transactions: boolean; lowStock: boolean; cashFlow: boolean; weeklyReport: boolean; productUpdates: boolean };
type Subscription = {
  id: string; plan: 'growing_merchant' | 'borderless_pro'; billing_cycle: 'monthly' | 'yearly';
  currency: 'NGN' | 'XOF'; amount: number; status: string; starts_at: string | null;
  ends_at: string | null; cancelled_at: string | null;
};

type Metadata = { name?: string; first_name?: string; last_name?: string; phone?: string; preferences?: Partial<Preferences>; notifications?: Partial<Notifications> };
const DEFAULT_PREFERENCES: Preferences = { language: 'English', timezone: 'Africa/Lagos', dateFormat: 'DD/MM/YYYY', weekStarts: 'Monday' };
const PREFERENCE_TIMEZONES = [
  'Africa/Lagos', 'Africa/Abidjan', 'Africa/Accra', 'Africa/Addis_Ababa',
  'Africa/Cairo', 'Africa/Casablanca', 'Africa/Dakar', 'Africa/Johannesburg',
  'Africa/Kampala', 'Africa/Khartoum', 'Africa/Kigali', 'Africa/Lome',
  'Africa/Luanda', 'Africa/Maputo', 'Africa/Nairobi', 'Africa/Porto-Novo',
  'Africa/Tripoli', 'Africa/Tunis', 'Europe/London', 'Europe/Paris',
  'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles',
  'Asia/Dubai', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney',
  'UTC',
] as const;
const PREFERENCE_DATE_FORMATS = ['DD/MM/YYYY', 'DD MMM YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'] as const;

function formatPreferenceDate(date: Date, format: string, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: format === 'DD MMM YYYY' ? 'short' : '2-digit',
    year: 'numeric', timeZone: timezone,
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value ?? '';
  const day = part('day');
  const month = part('month');
  const year = part('year');
  if (format === 'MM/DD/YYYY') return `${month}/${day}/${year}`;
  if (format === 'YYYY-MM-DD') return `${year}-${month}-${day}`;
  return format === 'DD MMM YYYY' ? `${day} ${month} ${year}` : `${day}/${month}/${year}`;
}

function getTimezoneLabel(timezone: string) {
  return timezone.replaceAll('_', ' ').replaceAll('/', ' / ');
}
const DEFAULT_NOTIFICATIONS: Notifications = { transactions: true, lowStock: true, cashFlow: true, weeklyReport: true, productUpdates: false };
const NAV: { id: Section; label: string; description: string; icon: typeof User }[] = [
  { id: 'profile', label: 'Profile', description: 'Your personal information', icon: User },
  { id: 'business', label: 'Business', description: 'Business details and identity', icon: Building2 },
  { id: 'preferences', label: 'Preferences', description: 'How Monietar works for you', icon: Monitor },
  { id: 'notifications', label: 'Notifications', description: 'Alerts and activity updates', icon: Bell },
  { id: 'security', label: 'Security', description: 'Account protection', icon: ShieldCheck },
  { id: 'connections', label: 'Connected accounts', description: 'Financial data sources', icon: WalletCards },
  { id: 'plan', label: 'Plan & billing', description: 'Your Monietar subscription', icon: CreditCard },
];

function normalizeBusinessType(value?: string | null): string {
  const legacy: Record<string, string> = { Retail: 'Retail and Commerce', Wholesale: 'Wholesales and Distribution', Services: 'Professional Services' };
  return legacy[value ?? ''] ?? value ?? 'Retail and Commerce';
}

function planFromSubscription(plan?: string | null): Plan {
  if (plan === 'growing_merchant') return 'growing-merchant';
  if (plan === 'borderless_pro') return 'borderless-pro';
  return 'retail-starter';
}
function planName(plan: Plan) {
  return plan === 'growing-merchant' ? 'Growing Merchant' : plan === 'borderless-pro' ? 'Borderless Pro' : 'Retail Starter';
}
function money(value: number, currency: string) {
  try { return new Intl.NumberFormat('en-NG', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value); }
  catch { return `${currency} ${value.toLocaleString()}`; }
}
function dateLabel(value: string | null) {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not available' : new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lagos' }).format(date);
}

export default function SettingsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [section, setSection] = useState<Section>('profile');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile>({ firstName: '', lastName: '', email: '', phone: '', emailConfirmed: false });
  const [business, setBusiness] = useState<Business>({ name: '', type: 'Retail', country: 'Nigeria', currency: 'NGN' });
  const [preferences, setPreferences] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [notifications, setNotifications] = useState<Notifications>(DEFAULT_NOTIFICATIONS);
  const [subscription, setSubscription] = useState<Subscription | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null); setSuccess(null);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error('Your session could not be found. Please sign in again.');
      const meta = (user.user_metadata ?? {}) as Metadata;
      const fullName = meta.name?.trim() ?? '';
      setProfile({
        firstName: meta.first_name?.trim() || fullName.split(' ')[0] || '',
        lastName: meta.last_name?.trim() || fullName.split(' ').slice(1).join(' '),
        email: user.email ?? '', phone: meta.phone?.trim() ?? '',
        emailConfirmed: Boolean(user.email_confirmed_at),
      });
      const { data: biz, error: bizError } = await supabase.from('businesses')
        .select('id, name, industry, country, currency').eq('owner_id', user.id)
        .order('created_at', { ascending: true }).limit(1).maybeSingle();
      if (bizError) throw bizError;
      if (!biz) throw new Error('Your business profile could not be found. Please contact support.');
      setBusinessId(biz.id);
      setBusiness({ name: biz.name?.trim() ?? '', type: normalizeBusinessType(biz.industry), country: biz.country ?? 'Nigeria', currency: biz.currency ?? 'NGN' });
      const savedPreferences = { ...DEFAULT_PREFERENCES, ...(meta.preferences ?? {}) };
      setPreferences({ ...savedPreferences, language: 'English', timezone: PREFERENCE_TIMEZONES.includes(savedPreferences.timezone as typeof PREFERENCE_TIMEZONES[number]) ? savedPreferences.timezone : DEFAULT_PREFERENCES.timezone, dateFormat: PREFERENCE_DATE_FORMATS.includes(savedPreferences.dateFormat as typeof PREFERENCE_DATE_FORMATS[number]) ? savedPreferences.dateFormat : DEFAULT_PREFERENCES.dateFormat, weekStarts: savedPreferences.weekStarts === 'Sunday' ? 'Sunday' : 'Monday' });
      setNotifications({ ...DEFAULT_NOTIFICATIONS, ...(meta.notifications ?? {}) });

      // The subscriptions table, not auth metadata, determines the paid plan.
      const { data: activeSub, error: subError } = await supabase.from('subscriptions')
        .select('id, plan, billing_cycle, currency, amount, status, starts_at, ends_at, cancelled_at')
        .eq('user_id', user.id).eq('status', 'active')
        .order('starts_at', { ascending: false }).limit(1).maybeSingle();
      if (subError) throw subError;
      setSubscription(activeSub as Subscription | null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load your settings.');
    } finally { setLoading(false); }
  }, [supabase]);
  useEffect(() => { void load(); }, [load]);

  const handleSave = async () => {
    if (saving) return;
    setSaving(true); setSaved(false); setError(null); setSuccess(null);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      if (!businessId) throw new Error('Your business profile could not be identified. Please reload the page.');
      const name = business.name.trim();
      if (!name) throw new Error('Business name cannot be empty.');
      if (!BUSINESS_TYPES.includes(business.type as typeof BUSINESS_TYPES[number])) throw new Error('Please choose a valid business type.');
      const expectedCurrency = COUNTRY_CURRENCY[business.country];
      if (!expectedCurrency) throw new Error('Please choose a supported business country.');
      const { data: updated, error: bizError } = await supabase.from('businesses').update({
        name, industry: business.type, country: business.country, currency: expectedCurrency,
      }).eq('id', businessId).eq('owner_id', user.id).select('id').maybeSingle();
      if (bizError) {
        if (bizError.code === '23505') throw new Error('This business name is already in use on Monietar. Please choose another business name.');
        throw bizError;
      }
      if (!updated) throw new Error('Your business details could not be updated. Please refresh and try again.');
      setBusiness(current => ({ ...current, name, currency: expectedCurrency }));
      const existing = user.user_metadata ?? {};
      const displayName = [profile.firstName.trim(), profile.lastName.trim()].filter(Boolean).join(' ');
      const { error: metadataError } = await supabase.auth.updateUser({ data: {
        ...existing, name: displayName || existing.name || undefined,
        first_name: profile.firstName.trim(), last_name: profile.lastName.trim(), phone: profile.phone.trim(),
        preferences: { ...(existing.preferences ?? {}), ...preferences },
        notifications: { ...(existing.notifications ?? {}), ...notifications },
      } });
      if (metadataError) throw new Error(`Business details were saved, but personal settings could not be saved: ${metadataError.message}`);
      setSaved(true); setSuccess('Your settings have been saved.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save your settings.'); }
    finally { setSaving(false); }
  };

  if (loading) return <main className="min-h-screen bg-[#f1f1f1] text-gray-900"><div className="mx-auto flex min-h-[70vh] max-w-[1500px] items-center justify-center gap-2 px-5 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" />Loading your settings...</div></main>;

  return <main className="min-h-screen bg-[#f1f1f1] text-gray-900"><div className="mx-auto max-w-[1500px] px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
    <section className="mb-8 border-b border-gray-200 pb-8"><p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-900">Account / Settings</p><div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between"><div><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Settings</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-gray-600 sm:text-base">Manage your account, business information, preferences, security, and Monietar plan.</p></div><button type="button" onClick={handleSave} disabled={saving || !businessId} className="flex w-fit items-center gap-2 border border-emerald-900 bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60">{saving ? <Loader2 size={16} className="animate-spin" /> : saved ? <Check size={16} /> : <Save size={16} />}{saving ? 'Saving...' : saved ? 'Changes saved' : 'Save changes'}</button></div></section>
    {error && <Notice tone="error" message={error} />}{success && !error && <Notice tone="success" message={success} />}
    <div className="grid items-start gap-6 lg:grid-cols-[280px_minmax(0,1fr)]"><aside className="lg:self-start"><div className="border border-gray-200 bg-white"><div className="border-b border-gray-200 p-4"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">Settings</p></div><nav className="p-2">{NAV.map(item => { const Icon = item.icon; const active = section === item.id; return <button key={item.id} type="button" onClick={() => setSection(item.id)} className={`mb-1 flex w-full items-center gap-3 border px-3 py-3 text-left transition ${active ? 'border-emerald-900 bg-emerald-900 text-white' : 'border-transparent text-gray-700 hover:border-gray-200 hover:bg-[#f1f1f1]'}`}><Icon size={17} className="shrink-0" /><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{item.label}</span><span className={`mt-0.5 block truncate text-xs ${active ? 'text-white/65' : 'text-gray-500'}`}>{item.description}</span></span>{active && <ChevronRight size={15} />}</button>; })}</nav></div><div className="mt-4 border border-gray-200 bg-white p-5"><div className="mb-3 flex h-9 w-9 items-center justify-center bg-gray-100"><HelpCircle size={17} /></div><h3 className="text-sm font-semibold">Need help?</h3><p className="mt-1 text-xs leading-5 text-gray-500">Find answers or contact the Monietar support team.</p><p className="mt-4 text-xs text-gray-400">Support links will be available here.</p></div></aside>
    <section className="min-w-0">{section === 'profile' && <ProfilePanel profile={profile} setProfile={setProfile} />}{section === 'business' && <BusinessPanel business={business} setBusiness={setBusiness} />}{section === 'preferences' && <PreferencesPanel preferences={preferences} setPreferences={setPreferences} />}{section === 'notifications' && <NotificationsPanel notifications={notifications} setNotifications={setNotifications} />}{section === 'security' && <SecurityPanel supabase={supabase} setError={setError} />}{section === 'connections' && <ConnectionsPanel />}{section === 'plan' && <PlanPanel subscription={subscription} />}</section></div>
  </div></main>;
}

function Panel({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children: React.ReactNode }) {
  return <div className="border border-gray-200 bg-white"><div className="border-b border-gray-200 p-6 sm:p-8"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">{eyebrow}</p><h2 className="mt-2 text-2xl font-semibold tracking-tight">{title}</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-gray-500">{description}</p></div><div className="p-6 sm:p-8">{children}</div></div>;
}
function Notice({ tone, message }: { tone: 'error' | 'success'; message: string }) { return <div className={`mb-4 flex items-start gap-3 border px-4 py-3 text-sm ${tone === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>{tone === 'error' ? <AlertCircle size={17} className="mt-0.5 shrink-0" /> : <Check size={17} className="mt-0.5 shrink-0" />}<p className="whitespace-pre-line">{message}</p></div>; }
function Input({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) { return <label className="block"><span className="mb-2 block text-xs font-medium text-gray-600">{label}</span><input value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} className="w-full border border-gray-300 bg-white px-3 py-3 text-sm outline-none transition focus:border-emerald-900" /></label>; }
function Select({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) { return <label className="block"><span className="mb-2 block text-xs font-medium text-gray-600">{label}</span><select value={value} onChange={e => onChange(e.target.value)} className="w-full border border-gray-300 bg-white px-3 py-3 text-sm outline-none focus:border-emerald-900">{options.map(option => <option key={option} value={option}>{option}</option>)}</select></label>; }
function Info({ icon: Icon, label, value, positive = false }: { icon: typeof User; label: string; value: string; positive?: boolean }) { return <div className="flex items-center gap-3 border border-gray-200 p-4"><div className="flex h-8 w-8 shrink-0 items-center justify-center bg-gray-100"><Icon size={15} className="text-gray-600" /></div><div className="min-w-0"><p className="text-xs text-gray-500">{label}</p><p className={`mt-0.5 truncate text-sm font-medium ${positive ? 'text-emerald-900' : 'text-gray-900'}`}>{value}</p></div></div>; }
function ProfilePanel({ profile, setProfile }: { profile: Profile; setProfile: React.Dispatch<React.SetStateAction<Profile>> }) {
  const initials = `${profile.firstName[0] ?? ''}${profile.lastName[0] ?? ''}`.toUpperCase() || 'M';
  return <Panel eyebrow="Personal" title="Profile" description="Keep your personal account information up to date."><div className="mb-8 flex items-center gap-4 border-b border-gray-200 pb-6"><div className="flex h-16 w-16 items-center justify-center bg-emerald-900 text-xl font-semibold text-white">{initials}</div><div><p className="font-semibold">{`${profile.firstName} ${profile.lastName}`.trim() || 'Monietar account'}</p><p className="mt-1 text-sm text-gray-500">Monietar account owner</p></div></div><div className="grid gap-5 sm:grid-cols-2"><Input label="First name" value={profile.firstName} onChange={v => setProfile(s => ({ ...s, firstName: v }))} /><Input label="Last name" value={profile.lastName} onChange={v => setProfile(s => ({ ...s, lastName: v }))} /><div><label className="block"><span className="mb-2 block text-xs font-medium text-gray-600">Email address</span><input type="email" value={profile.email} disabled className="w-full border border-gray-300 bg-gray-50 px-3 py-3 text-sm text-gray-500" /></label><p className="mt-1.5 text-[11px] text-gray-400">Your login email is managed by authentication.</p></div><Input label="Phone number" value={profile.phone} placeholder="+234..." onChange={v => setProfile(s => ({ ...s, phone: v }))} /></div><div className="mt-8 border-t border-gray-200 pt-6"><p className="text-xs font-semibold uppercase tracking-[0.15em] text-gray-500">Account identity</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><Info icon={Mail} label="Email verification" value={profile.emailConfirmed ? 'Verified' : 'Not verified'} positive={profile.emailConfirmed} /><Info icon={User} label="Account role" value="Owner" /></div>{!profile.emailConfirmed && <p className="mt-3 text-xs text-amber-700">Confirm your email using the verification message sent to your inbox. Email changes are managed through account authentication.</p>}</div></Panel>;
}
const BUSINESS_TYPES = [
  'Transportation and Logistics', 'Fashion and Beauty', 'Technology and Startup',
  'Healthcare', 'Professional Services', 'Wholesales and Distribution', 'Education',
  'Import and Export', 'Food and Hospitality', 'Agriculture', 'Manufacturing',
  'Construction and Real Estate', 'Retail and Commerce',
] as const;

// Monietar supports NGN for Nigeria and XOF for West African CFA countries.
const COUNTRY_CURRENCY: Record<string, 'NGN' | 'XOF'> = {
  Nigeria: 'NGN', Benin: 'XOF', 'Burkina Faso': 'XOF', "Côte d’Ivoire": 'XOF',
  'Guinea-Bissau': 'XOF', Mali: 'XOF', Niger: 'XOF', Senegal: 'XOF', Togo: 'XOF',
};
const BUSINESS_COUNTRIES = Object.keys(COUNTRY_CURRENCY);
const CURRENCY_LABELS: Record<'NGN' | 'XOF', string> = {
  NGN: 'NGN — Nigerian Naira', XOF: 'XOF — West African CFA Franc',
};

function BusinessPanel({ business, setBusiness }: { business: Business; setBusiness: React.Dispatch<React.SetStateAction<Business>> }) {
  const update = (key: keyof Business, value: string) => setBusiness(s => ({ ...s, [key]: value }));
  const handleCountryChange = (country: string) => setBusiness(current => ({
    ...current, country, currency: COUNTRY_CURRENCY[country] ?? 'NGN',
  }));
  const availableCurrency = COUNTRY_CURRENCY[business.country] ?? 'NGN';
  return <Panel eyebrow="Business" title="Business information" description="Tell Monietar about the business behind your financial activity.">
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="sm:col-span-2"><Input label="Business name" value={business.name} onChange={v => update('name', v)} placeholder="Enter your business name" /></div>
      <Select label="Business type" value={business.type} options={[...BUSINESS_TYPES]} onChange={v => update('type', v)} />
      <Select label="Country" value={business.country} options={BUSINESS_COUNTRIES} onChange={handleCountryChange} />
      <label className="block">
        <span className="mb-2 block text-xs font-medium text-gray-600">Primary currency</span>
        <select value={availableCurrency} disabled className="w-full border border-gray-300 bg-gray-50 px-3 py-3 text-sm text-gray-700 outline-none disabled:cursor-not-allowed">
          <option value={availableCurrency}>{CURRENCY_LABELS[availableCurrency]}</option>
        </select>
        <span className="mt-1.5 block text-[11px] leading-5 text-gray-500">Currency is set automatically based on the selected country.</span>
      </label>
    </div>
    <div className="mt-8 border-t border-gray-200 pt-6">
      <Info icon={Building2} label="Business profile" value="Used to organise reports, currency settings, and insights" />
      <p className="mt-3 text-xs leading-5 text-gray-500">Changing your business country updates its primary currency. Existing transactions are not automatically converted; their recorded currencies remain unchanged.</p>
    </div>
  </Panel>;
}
function PreferencesPanel({ preferences, setPreferences }: { preferences: Preferences; setPreferences: React.Dispatch<React.SetStateAction<Preferences>> }) {
  const update = (key: keyof Preferences, value: string) => setPreferences(current => ({ ...current, [key]: value }));
  const now = new Date();
  const safeTimezone = PREFERENCE_TIMEZONES.includes(preferences.timezone as typeof PREFERENCE_TIMEZONES[number]) ? preferences.timezone : DEFAULT_PREFERENCES.timezone;
  const safeDateFormat = PREFERENCE_DATE_FORMATS.includes(preferences.dateFormat as typeof PREFERENCE_DATE_FORMATS[number]) ? preferences.dateFormat : DEFAULT_PREFERENCES.dateFormat;
  let timePreview = 'Unable to preview this timezone';
  try {
    timePreview = new Intl.DateTimeFormat('en-NG', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true, timeZone: safeTimezone }).format(now);
  } catch { /* use fallback preview text */ }
  const datePreview = formatPreferenceDate(now, safeDateFormat, safeTimezone);
  const weekdays = preferences.weekStarts === 'Sunday'
    ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const timezoneOptions = [...new Set([...PREFERENCE_TIMEZONES, safeTimezone])];
  return <Panel eyebrow="Preferences" title="Workspace preferences" description="Control the regional settings Monietar should use when displaying dates, times and calendar periods.">
    <div className="grid gap-5 sm:grid-cols-2">
      <Select label="Language" value={preferences.language} options={['English']} onChange={value => update('language', value)} />
      <Select label="Timezone" value={safeTimezone} options={timezoneOptions} onChange={value => update('timezone', value)} />
      <Select label="Date format" value={safeDateFormat} options={[...PREFERENCE_DATE_FORMATS]} onChange={value => update('dateFormat', value)} />
      <Select label="Week starts on" value={preferences.weekStarts} options={['Monday', 'Sunday']} onChange={value => update('weekStarts', value)} />
    </div>
    <div className="mt-8 border border-gray-200 bg-[#fafafa] p-5 sm:p-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div><p className="text-xs font-semibold uppercase tracking-[0.15em] text-gray-500">Live preview</p><h3 className="mt-1 text-lg font-semibold">Your workspace display</h3><p className="mt-1 text-xs text-gray-500">Preview updates as you change the settings above.</p></div>
        <span className="inline-flex w-fit items-center gap-2 border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900"><Globe2 size={13} />{getTimezoneLabel(safeTimezone)}</span>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <div className="border border-gray-200 bg-white p-4"><p className="text-xs text-gray-500">Date display</p><p className="mt-2 text-xl font-semibold tabular-nums">{datePreview}</p><p className="mt-1 text-[11px] text-gray-400">Format: {safeDateFormat}</p></div>
        <div className="border border-gray-200 bg-white p-4"><p className="text-xs text-gray-500">Local time</p><p className="mt-2 text-xl font-semibold tabular-nums">{timePreview}</p><p className="mt-1 text-[11px] text-gray-400">Based on {safeTimezone}</p></div>
      </div>
      <div className="mt-4 border border-gray-200 bg-white p-4"><div className="flex items-center justify-between gap-3"><p className="text-xs font-medium text-gray-600">Calendar week preview</p><p className="text-xs text-gray-500">Starts on {preferences.weekStarts}</p></div><div className="mt-3 grid grid-cols-7 gap-1">{weekdays.map(day => <div key={day} className="bg-gray-100 px-1 py-2 text-center text-[11px] font-semibold text-gray-600">{day}</div>)}</div></div>
    </div>
    <div className="mt-6 border-t border-gray-200 pt-5"><div className="flex items-start gap-3"><Globe2 size={17} className="mt-0.5 shrink-0 text-emerald-900"/><div><p className="text-sm font-medium">Regional settings are saved to your Monietar account</p><p className="mt-1 text-xs leading-5 text-gray-500">Use the Save changes button at the top of Settings to store your choices. Dashboard pages and reports must read these saved preferences to apply them across the product. This does not change transaction timestamps or rewrite historical records. English is currently the available interface language.</p></div></div></div>
  </Panel>;
}
function Toggle({ enabled, onChange, label }: { enabled: boolean; onChange: () => void; label: string }) {
  return <button type="button" role="switch" aria-checked={enabled} aria-label={label} onClick={onChange} className={`relative h-6 w-11 shrink-0 border transition focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:ring-offset-2 ${enabled ? 'border-emerald-900 bg-emerald-900' : 'border-gray-300 bg-gray-200'}`}><span className={`absolute top-1 h-4 w-4 bg-white transition ${enabled ? 'left-6' : 'left-1'}`} /></button>;
}
function NotificationsPanel({ notifications, setNotifications }: { notifications: Notifications; setNotifications: React.Dispatch<React.SetStateAction<Notifications>> }) {
  const groups: { title: string; description: string; items: { key: keyof Notifications; title: string; description: string }[] }[] = [
    { title: 'Financial activity', description: 'Updates related to money moving through your business.', items: [
      { key: 'transactions', title: 'Transaction activity', description: 'Updates when new financial activity is recorded in Monietar.' },
      { key: 'cashFlow', title: 'Cash flow alerts', description: 'Important cash-flow notices and changes that may need your attention.' },
    ] },
    { title: 'Business operations', description: 'Operational reminders that help you stay on top of your business.', items: [
      { key: 'lowStock', title: 'Low stock alerts', description: 'Alerts when tracked products reach their configured stock threshold.' },
      { key: 'weeklyReport', title: 'Weekly financial summary', description: 'A weekly overview of your recorded business performance.' },
    ] },
    { title: 'Monietar updates', description: 'News about the platform itself.', items: [
      { key: 'productUpdates', title: 'Product updates', description: 'Announcements about new Monietar features and improvements.' },
    ] },
  ];
  const enabledCount = Object.values(notifications).filter(Boolean).length;
  const setAll = (enabled: boolean) => setNotifications({ transactions: enabled, lowStock: enabled, cashFlow: enabled, weeklyReport: enabled, productUpdates: enabled });
  return <Panel eyebrow="Account alerts" title="Notification preferences" description="Control which types of Monietar updates you want enabled for your account. Changes are applied when you select Save changes at the top of Settings.">
    <div className="mb-6 flex flex-col gap-4 border border-gray-200 bg-[#fafafa] p-4 sm:flex-row sm:items-center sm:justify-between">
      <div><p className="text-sm font-semibold">Your notification preferences</p><p className="mt-1 text-xs text-gray-500">{enabledCount} of 5 notification types enabled</p><div className="mt-3 h-1.5 w-full max-w-xs overflow-hidden bg-gray-200"><div className="h-full bg-emerald-900 transition-all" style={{ width: `${(enabledCount / 5) * 100}%` }} /></div></div>
      <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setAll(true)} disabled={enabledCount === 5} className="border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:border-emerald-900 disabled:opacity-40">Enable all</button><button type="button" onClick={() => setAll(false)} disabled={enabledCount === 0} className="border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:border-emerald-900 disabled:opacity-40">Disable all</button><button type="button" onClick={() => setNotifications(DEFAULT_NOTIFICATIONS)} className="border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:border-emerald-900">Reset defaults</button></div>
    </div>
    <div className="space-y-6">{groups.map(group => <section key={group.title} className="border border-gray-200"><div className="border-b border-gray-200 bg-gray-50 px-4 py-3"><h3 className="text-sm font-semibold">{group.title}</h3><p className="mt-1 text-xs text-gray-500">{group.description}</p></div><div className="divide-y divide-gray-200 px-4">{group.items.map(item => <div key={item.key} className="flex items-center justify-between gap-5 py-5"><div className="min-w-0"><p className="text-sm font-medium">{item.title}</p><p className="mt-1 max-w-xl text-xs leading-5 text-gray-500">{item.description}</p></div><div className="flex shrink-0 items-center gap-3"><span className={`text-xs font-medium ${notifications[item.key] ? 'text-emerald-800' : 'text-gray-400'}`}>{notifications[item.key] ? 'On' : 'Off'}</span><Toggle label={`${item.title}: ${notifications[item.key] ? 'on' : 'off'}`} enabled={notifications[item.key]} onChange={() => setNotifications(current => ({ ...current, [item.key]: !current[item.key] }))} /></div></div>)}</div></section>)}</div>
    <div className="mt-6 border border-amber-200 bg-amber-50 p-4"><div className="flex items-start gap-3"><Bell size={17} className="mt-0.5 shrink-0 text-amber-800"/><div><p className="text-sm font-medium text-amber-900">What these settings control</p><p className="mt-1 text-xs leading-5 text-amber-900/80">These switches save your notification preferences to your Monietar account. They do not independently send email, browser push, or in-app alerts. Each notification type must also be connected to a working event trigger and delivery service before messages are delivered. Turning a preference off records that choice so notification services can respect it.</p></div></div></div>
    <p className="mt-4 text-xs leading-5 text-gray-500">Your choices are saved together with the other Settings changes. Select <span className="font-semibold text-gray-700">Save changes</span> above, then reload this page to confirm they persist.</p>
  </Panel>;
}
function SecurityPanel({ supabase, setError }: { supabase: ReturnType<typeof createClient>; setError: (v: string | null) => void }) {
  const [showPassword, setShowPassword] = useState(false); const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState('');
  const [changing, setChanging] = useState(false); const [message, setMessage] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false); const [confirmSignOut, setConfirmSignOut] = useState(false);
  const changePassword = async () => {
    setError(null); setMessage(null);
    if (password.length < 8) { setError('Your new password must contain at least 8 characters.'); return; }
    if (password !== confirm) { setError('Your new passwords do not match.'); return; }
    setChanging(true);
    try { const { error } = await supabase.auth.updateUser({ password }); if (error) throw error; setPassword(''); setConfirm(''); setShowPassword(false); setMessage('Your password has been updated.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to update your password.'); }
    finally { setChanging(false); }
  };
  const signOutOthers = async () => {
    setError(null); setSigningOut(true);
    try { const { error } = await supabase.auth.signOut({ scope: 'others' }); if (error) throw error; setMessage('Other active sessions have been signed out. This session remains active.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to sign out other sessions.'); }
    finally { setSigningOut(false); setConfirmSignOut(false); }
  };
  return <Panel eyebrow="Security" title="Account security" description="Protect your Monietar account and financial information.">{message && <div className="mb-5 flex items-start gap-3 border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"><Check size={16} />{message}</div>}<div className="space-y-3"><button type="button" onClick={() => setShowPassword(v => !v)} className="flex w-full items-center gap-4 border border-gray-200 bg-white p-5 text-left hover:border-emerald-900"><KeyRound size={19} /><span className="flex-1"><span className="block text-sm font-medium">Change password</span><span className="mt-1 block text-xs text-gray-500">Update your account password.</span></span><span className="text-xs font-semibold text-emerald-900">{showPassword ? 'Close' : 'Change'}</span></button>{showPassword && <div className="border border-gray-200 bg-gray-50 p-5"><div className="grid gap-4 sm:grid-cols-2"><PasswordInput label="New password" value={password} onChange={setPassword} /><PasswordInput label="Confirm new password" value={confirm} onChange={setConfirm} /></div><div className="mt-4 flex justify-end"><button type="button" onClick={changePassword} disabled={changing} className="bg-emerald-900 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-60">{changing ? 'Updating...' : 'Update password'}</button></div></div>}<div className="flex items-center gap-4 border border-gray-200 bg-white p-5 opacity-70"><ShieldCheck size={19} /><span className="flex-1"><span className="block text-sm font-medium">Two-factor authentication</span><span className="mt-1 block text-xs text-gray-500">An additional sign-in verification method is not available yet.</span></span><span className="text-xs text-gray-500">Not available yet</span></div><button type="button" onClick={() => setConfirmSignOut(true)} disabled={signingOut} className="flex w-full items-center gap-4 border border-gray-200 bg-white p-5 text-left hover:border-emerald-900 disabled:opacity-60"><Smartphone size={19} /><span className="flex-1"><span className="block text-sm font-medium">Active sessions</span><span className="mt-1 block text-xs text-gray-500">Sign out other devices currently signed in to your account.</span></span><span className="text-xs font-semibold text-emerald-900">{signingOut ? 'Signing out...' : 'Sign out others'}</span></button></div><div className="mt-8 border-t border-gray-200 pt-6"><div className="flex gap-3 border border-emerald-200 bg-emerald-50 p-4"><Lock size={17} className="mt-0.5 shrink-0 text-emerald-900" /><div><p className="text-sm font-semibold text-emerald-900">Account protection</p><p className="mt-1 text-xs leading-5 text-emerald-800/80">Monietar uses Supabase authentication for sign-in and session management. Keep your password private and sign out of devices you no longer use.</p></div></div></div><ConfirmModal open={confirmSignOut} title="Sign out other sessions?" description="Every other active Monietar session will be signed out. Your current session will remain active." confirmLabel="Sign out others" loading={signingOut} onCancel={() => { if (!signingOut) setConfirmSignOut(false); }} onConfirm={signOutOthers} /></Panel>;
}
function PasswordInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) { return <label className="block"><span className="mb-2 block text-xs font-medium text-gray-600">{label}</span><input type="password" autoComplete="new-password" value={value} onChange={e => onChange(e.target.value)} className="w-full border border-gray-300 bg-white px-3 py-3 text-sm focus:border-emerald-900 focus:outline-none" /></label>; }
function ConnectionsPanel() { return <Panel eyebrow="Financial connections" title="Connected accounts" description="Manage the ways financial activity enters your Monietar workspace."><div className="border border-amber-200 bg-amber-50 p-5"><div className="flex items-start gap-4"><div className="flex h-10 w-10 shrink-0 items-center justify-center bg-white text-amber-800"><WalletCards size={18} /></div><div><p className="text-sm font-semibold text-amber-900">Bank sync is temporarily on hold</p><p className="mt-1 text-sm leading-6 text-amber-900/80">Direct bank connections and automatic transaction syncing are not available for the current launch. Mono connect, sync, and disconnect actions are intentionally disabled here.</p></div></div></div><div className="mt-6"><p className="text-xs font-semibold uppercase tracking-[0.15em] text-gray-500">Available financial data sources</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><Info icon={WalletCards} label="Manual entries" value="Available" positive /><Info icon={CreditCard} label="PDF / CSV statement imports" value="Available" positive /><Info icon={Building2} label="Direct bank connection" value="On hold" /><Info icon={Lock} label="Cash Vault" value="Managed separately" /></div></div><p className="mt-6 border-t border-gray-200 pt-5 text-xs leading-5 text-gray-500">Manual entries and statement imports remain the supported ways to record financial activity. Cash Vault balances and movements are managed separately from business income and expenses.</p></Panel>; }
function PlanPanel({ subscription }: { subscription: Subscription | null }) {
  const plan = planFromSubscription(subscription?.plan); const starter = plan === 'retail-starter';
  const features = [ ['Product catalogue', 'Record products and basic product information.'], ['Manual stock management', 'Add and adjust physical stock quantities.'], ['Sales summaries', 'Review recorded sales activity.'], ['Cash Vault', 'Record and manage physical cash activity.'], ['Financial reports', 'Review recorded financial performance in Monietar.'] ];
  return <Panel eyebrow="Subscription" title="Plan & billing" description="Review your current Monietar plan and subscription details."><div className="border border-emerald-900 bg-emerald-900 p-6 text-white"><div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-white/60">Current plan</p><h2 className="mt-2 text-2xl font-semibold">{planName(plan)}</h2><p className="mt-2 text-sm text-white/70">{starter ? 'The essential Monietar workspace for getting started.' : 'Your active Monietar subscription.'}</p></div><div className="sm:text-right">{starter ? <><p className="text-2xl font-semibold">₦0</p><p className="text-xs text-white/60">Free plan</p></> : <><p className="text-2xl font-semibold">{money(Number(subscription?.amount ?? 0), subscription?.currency ?? 'NGN')}</p><p className="text-xs text-white/60">{subscription?.billing_cycle ?? 'subscription'}</p></>}</div></div></div>{subscription && <div className="mt-5 grid gap-3 border border-gray-200 p-5 sm:grid-cols-2"><Info icon={Check} label="Subscription status" value="Active" positive /><Info icon={CreditCard} label="Billing cycle" value={subscription.billing_cycle === 'yearly' ? 'Yearly' : 'Monthly'} /><Info icon={Globe2} label="Billing currency" value={subscription.currency} /><Info icon={Monitor} label="Started" value={dateLabel(subscription.starts_at)} /><div className="sm:col-span-2"><Info icon={Bell} label="Current period ends" value={dateLabel(subscription.ends_at)} /></div></div>}<div className="mt-6"><p className="mb-4 text-xs font-semibold uppercase tracking-[0.15em] text-gray-500">Workspace capabilities</p><div className="grid gap-3 sm:grid-cols-2">{features.map(([title, description]) => <div key={title} className="border border-gray-200 p-4"><div className="flex items-start gap-3"><span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center bg-emerald-50 text-emerald-800"><Check size={14} /></span><div><p className="text-sm font-medium">{title}</p><p className="mt-1 text-xs leading-5 text-gray-500">{description}</p></div></div></div>)}</div></div><div className="mt-8 border-t border-gray-200 pt-6"><div className="border border-gray-200 bg-[#f1f1f1] p-5"><p className="text-sm font-semibold">{starter ? 'Explore paid plans' : 'Need a different plan?'}</p><p className="mt-1 text-sm leading-6 text-gray-500">{starter ? 'Compare Growing Merchant and Borderless Pro to see which additional capabilities fit your business.' : 'Plan changes and billing management should be completed through the Monietar billing flow.'}</p><a href="/pricing" className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-emerald-900 hover:underline">Compare plans <ChevronRight size={13} /></a></div></div></Panel>;
}
