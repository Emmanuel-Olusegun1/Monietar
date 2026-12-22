
'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'react-hot-toast';
import { Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';

import { createClient } from '@/lib/supabase/client';

export default function VerifyInvitePage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [initializing, setInitializing] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [invitationId, setInvitationId] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  useEffect(() => {
    let mounted = true;

    const initialize = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const id = params.get('invitation');

        if (!id) {
          toast.error('This invitation link is invalid.');
          router.replace('/auth/signin');
          return;
        }

        setInvitationId(id);

        // Supabase reads the access-token session from the URL fragment.
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();

        if (error || !session?.user) {
          toast.error(
            'Your invitation session is invalid or expired. Please request a new invitation.'
          );
          router.replace('/auth/signin');
          return;
        }

        const user = session.user;

        if (
          user.user_metadata?.account_type !== 'team_assistant' ||
          user.user_metadata?.invitation_id !== id
        ) {
          toast.error('This account is not associated with this invitation.');
          router.replace('/auth/signin');
          return;
        }

        if (!mounted) return;

        setEmail(user.email || '');
        setName(
          user.user_metadata?.name ||
          user.user_metadata?.full_name ||
          ''
        );
        setPhone(user.user_metadata?.phone || '');
      } catch (error) {
        console.error('Invitation initialization error:', error);
        toast.error('Unable to verify this invitation.');
        router.replace('/auth/signin');
      } finally {
        if (mounted) setInitializing(false);
      }
    };

    initialize();

    return () => {
      mounted = false;
    };
  }, [router, supabase]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const cleanName = name.trim();
    const cleanPhone = phone.trim();

    if (!cleanName) {
      toast.error('Please enter your full name.');
      return;
    }

    if (password.length < 8) {
      toast.error('Your password must contain at least 8 characters.');
      return;
    }

    if (password !== confirmPassword) {
      toast.error('Your passwords do not match.');
      return;
    }

    setSubmitting(true);
    const loadingToast = toast.loading('Setting up your team account...');

    try {
      // Set the assistant's password and profile metadata.
      const { error: updateError } = await supabase.auth.updateUser({
        password,
        data: {
          name: cleanName,
          phone: cleanPhone,
          account_type: 'team_assistant',
          invitation_id: invitationId,
          completed_profile: true,
          profile_completed_at: new Date().toISOString(),
        },
      });

      if (updateError) throw updateError;

      // The server validates the invitation and creates the membership.
      const response = await fetch('/api/team/invitations/accept', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          invitation_id: invitationId,
          name: cleanName,
          phone: cleanPhone,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || 'We could not complete your invitation.'
        );
      }

      toast.dismiss(loadingToast);
      toast.success('Your team account is ready!');

      router.replace('/dashboard/overview');
    } catch (error) {
      console.error('Invitation acceptance error:', error);

      toast.dismiss(loadingToast);
      toast.error(
        error instanceof Error
          ? error.message
          : 'Unable to complete your invitation.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (initializing) {
    return (
      <main className="min-h-screen bg-[#f1f1f1] flex items-center justify-center px-4">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-[#347a50]" />
          <p className="text-sm text-gray-600">
            Verifying your invitation...
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f1f1f1] px-4 py-12 flex items-center justify-center">
      <div className="w-full max-w-[480px]">
        <div className="rounded-2xl border border-[#e4e7e2] bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-7 flex h-12 w-12 items-center justify-center rounded-xl bg-[#eaf3ec]">
            <ShieldCheck className="h-6 w-6 text-[#347a50]" />
          </div>

          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#548363]">
            Monietar team access
          </p>

          <h1 className="text-2xl font-bold tracking-tight text-[#171916]">
            Complete your account
          </h1>

          <p className="mt-2 text-sm leading-6 text-gray-500">
            You have been invited to join a business on Monietar.
            Complete your details to activate your team access.
          </p>

          <div className="mt-6 rounded-xl border border-[#e5e9e3] bg-[#f8faf7] p-4">
            <p className="text-xs text-gray-500">Invited email address</p>
            <p className="mt-1 break-all text-sm font-semibold text-[#252a25]">
              {email}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700">
                Full name
              </label>
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                autoComplete="name"
                placeholder="Enter your full name"
                className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-900 outline-none transition focus:border-[#57936a] focus:ring-2 focus:ring-[#57936a]/10"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700">
                Phone number <span className="text-gray-400">(optional)</span>
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                autoComplete="tel"
                placeholder="Enter your phone number"
                className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-900 outline-none transition focus:border-[#57936a] focus:ring-2 focus:ring-[#57936a]/10"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700">
                Create password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 pr-12 text-sm text-gray-900 outline-none transition focus:border-[#57936a] focus:ring-2 focus:ring-[#57936a]/10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeOff className="h-5 w-5" />
                  ) : (
                    <Eye className="h-5 w-5" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700">
                Confirm password
              </label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Enter your password again"
                  className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 pr-12 text-sm text-gray-900 outline-none transition focus:border-[#57936a] focus:ring-2 focus:ring-[#57936a]/10"
                />
                <button
                  type="button"
                  onClick={() =>
                    setShowConfirmPassword((value) => !value)
                  }
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                  aria-label={
                    showConfirmPassword ? 'Hide password' : 'Show password'
                  }
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-5 w-5" />
                  ) : (
                    <Eye className="h-5 w-5" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#347a50] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#286640] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Completing setup...
                </>
              ) : (
                'Accept invitation'
              )}
            </button>
          </form>

          <p className="mt-5 text-center text-xs leading-5 text-gray-400">
            Your account will be connected to the business that invited you.
            You do not need to create a separate business.
          </p>
        </div>

        <p className="mt-5 text-center text-xs text-gray-400">
          Monietar · Built by Algoritic Inc.
        </p>
      </div>
    </main>
  );
}
