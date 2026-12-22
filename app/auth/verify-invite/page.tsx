
'use client';

import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

import { createClient } from '@/lib/supabase/client';

type InvitationUser = {
  id: string;
  email?: string;
  user_metadata?: {
    name?: string;
    phone?: string;
    account_type?: string;
    invitation_id?: string;
  };
};

export default function VerifyInvitePage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [initializing, setInitializing] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [invitationId, setInvitationId] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const supabase = createClient();

  const initialize = useCallback(async () => {
    setInitializing(true);
    setError('');

    try {
      const id = searchParams.get('invitation');

      if (!id) {
        throw new Error(
          'This invitation link is incomplete. Please request a new invitation from your business owner.'
        );
      }

      setInvitationId(id);

      // Supabase invite tokens may arrive in the URL fragment.
      // The fragment is not sent to the server, so we must read it
      // explicitly in the browser.
      const hash = window.location.hash.replace(/^#/, '');
      const hashParams = new URLSearchParams(hash);

      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');
      const tokenType = hashParams.get('type');

      if (accessToken && refreshToken) {
        if (tokenType && tokenType !== 'invite') {
          throw new Error(
            'This is not a valid team invitation link. Please request a new invitation.'
          );
        }

        const { error: sessionError } =
          await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

        if (sessionError) {
          console.error(
            'INVITATION_SESSION_ERROR:',
            sessionError
          );

          throw new Error(
            'Your invitation session could not be verified. The link may have expired or already been used. Please request a new invitation.'
          );
        }

        // Remove sensitive tokens from the visible URL after
        // Supabase has established the session.
        window.history.replaceState(
          window.history.state,
          '',
          `${window.location.pathname}${window.location.search}`
        );
      }

      // Verify the authenticated user after setting the session.
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        console.error(
          'INVITATION_USER_ERROR:',
          userError
        );

        throw new Error(
          'We could not verify your invitation session. Please open the latest invitation link from your email.'
        );
      }

      const invitationUser = user as InvitationUser;
      const metadata = invitationUser.user_metadata || {};

      if (
        metadata.account_type !== 'team_assistant' ||
        metadata.invitation_id !== id
      ) {
        throw new Error(
          'This account is not associated with this invitation. Please use the invitation sent to your email address.'
        );
      }

      setEmail(invitationUser.email || '');
      setName(metadata.name || '');
      setPhone(metadata.phone || '');

    } catch (err) {
      console.error(
        'INVITATION_INITIALIZATION_ERROR:',
        err
      );

      setError(
        err instanceof Error
          ? err.message
          : 'Something went wrong while verifying your invitation.'
      );
    } finally {
      setInitializing(false);
    }
  }, [searchParams, supabase]);

  useEffect(() => {
    initialize();
  }, [initialize]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    setError('');
    setSuccess('');

    if (!invitationId) {
      setError('Your invitation could not be identified. Please reopen the invitation link.');
      return;
    }

    if (!name.trim()) {
      setError('Please enter your full name.');
      return;
    }

    if (password.length < 8) {
      setError('Your password must contain at least 8 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Your passwords do not match.');
      return;
    }

    setSubmitting(true);

    try {
      // Confirm that the invitation session is still active.
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error(
          'Your invitation session is no longer active. Please request a new invitation.'
        );
      }

      const metadata = user.user_metadata || {};

      if (
        metadata.account_type !== 'team_assistant' ||
        metadata.invitation_id !== invitationId
      ) {
        throw new Error(
          'This account is not associated with the invitation.'
        );
      }

      // Set the assistant's password and profile metadata.
      const { error: updateError } =
        await supabase.auth.updateUser({
          password,
          data: {
            name: name.trim(),
            phone: phone.trim() || null,
            account_type: 'team_assistant',
            invitation_id: invitationId,
            completed_profile: true,
            profile_completed_at: new Date().toISOString(),
          },
        });

      if (updateError) {
        throw updateError;
      }

      // Register the assistant as a member of the owner's business.
      const response = await fetch(
        '/api/team/invitations/accept',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            invitation_id: invitationId,
            name: name.trim(),
            phone: phone.trim(),
          }),
        }
      );

      const result = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          result?.error ||
            'We could not complete your invitation. Please try again.'
        );
      }

      setSuccess(
        'Your account has been set up successfully. Redirecting you to Monietar...'
      );

      // Give the success message a moment to display.
      window.setTimeout(() => {
        router.replace('/dashboard/overview');
        router.refresh();
      }, 1200);

    } catch (err) {
      console.error(
        'INVITATION_ACCEPTANCE_ERROR:',
        err
      );

      setError(
        err instanceof Error
          ? err.message
          : 'We could not complete your account setup. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (initializing) {
    return (
      <main className="min-h-screen bg-[#f1f1f1] flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-2xl border border-[#e5e7e5] bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#edf5ef]">
            <Loader2 className="h-7 w-7 animate-spin text-[#43865a]" />
          </div>

          <h1 className="text-xl font-semibold text-[#171916]">
            Verifying your invitation
          </h1>

          <p className="mt-2 text-sm leading-6 text-[#747a74]">
            Please wait while we securely verify your invitation.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f1f1f1] px-4 py-10 sm:px-6">
      <div className="mx-auto flex min-h-[80vh] max-w-md items-center justify-center">
        <div className="w-full overflow-hidden rounded-2xl border border-[#e5e7e5] bg-white shadow-sm">

          <div className="border-b border-[#e9ece9] px-6 py-7 text-center sm:px-8">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#edf5ef]">
              <ShieldCheck className="h-7 w-7 text-[#43865a]" />
            </div>

            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#668a70]">
              Monietar Team
            </p>

            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#171916]">
              Complete your account
            </h1>

            <p className="mt-2 text-sm leading-6 text-[#747a74]">
              You have been invited to join a business on Monietar.
              Set up your account to get started.
            </p>
          </div>

          <div className="px-6 py-7 sm:px-8">

            {error && (
              <div className="mb-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />

                <p className="text-sm leading-6 text-red-700">
                  {error}
                </p>
              </div>
            )}

            {success && (
              <div className="mb-5 flex items-start gap-3 rounded-xl border border-[#cfe4d3] bg-[#f0f8f1] px-4 py-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#43865a]" />

                <p className="text-sm leading-6 text-[#356d46]">
                  {success}
                </p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">

              <div>
                <label
                  htmlFor="email"
                  className="mb-2 block text-sm font-medium text-[#343a34]"
                >
                  Email address
                </label>

                <input
                  id="email"
                  type="email"
                  value={email}
                  readOnly
                  className="w-full rounded-xl border border-[#e2e6e2] bg-[#f6f7f6] px-4 py-3 text-sm text-[#777e77] outline-none"
                />

                <p className="mt-1.5 text-xs text-[#929892]">
                  This is the email address your invitation was sent to.
                </p>
              </div>

              <div>
                <label
                  htmlFor="name"
                  className="mb-2 block text-sm font-medium text-[#343a34]"
                >
                  Full name
                </label>

                <input
                  id="name"
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Enter your full name"
                  required
                  autoComplete="name"
                  className="w-full rounded-xl border border-[#dfe4df] bg-white px-4 py-3 text-sm text-[#171916] outline-none transition focus:border-[#79a985] focus:ring-2 focus:ring-[#79a985]/15"
                />
              </div>

              <div>
                <label
                  htmlFor="phone"
                  className="mb-2 block text-sm font-medium text-[#343a34]"
                >
                  Phone number
                  <span className="ml-1 font-normal text-[#929892]">
                    (optional)
                  </span>
                </label>

                <input
                  id="phone"
                  type="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="Enter your phone number"
                  autoComplete="tel"
                  className="w-full rounded-xl border border-[#dfe4df] bg-white px-4 py-3 text-sm text-[#171916] outline-none transition focus:border-[#79a985] focus:ring-2 focus:ring-[#79a985]/15"
                />
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="mb-2 block text-sm font-medium text-[#343a34]"
                >
                  Create password
                </label>

                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="At least 8 characters"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    className="w-full rounded-xl border border-[#dfe4df] bg-white px-4 py-3 pr-12 text-sm text-[#171916] outline-none transition focus:border-[#79a985] focus:ring-2 focus:ring-[#79a985]/15"
                  />

                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#858c85] transition hover:text-[#43865a]"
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
                <label
                  htmlFor="confirmPassword"
                  className="mb-2 block text-sm font-medium text-[#343a34]"
                >
                  Confirm password
                </label>

                <div className="relative">
                  <input
                    id="confirmPassword"
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(event) =>
                      setConfirmPassword(event.target.value)
                    }
                    placeholder="Enter your password again"
                    required
                    autoComplete="new-password"
                    className="w-full rounded-xl border border-[#dfe4df] bg-white px-4 py-3 pr-12 text-sm text-[#171916] outline-none transition focus:border-[#79a985] focus:ring-2 focus:ring-[#79a985]/15"
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setShowConfirmPassword(!showConfirmPassword)
                    }
                    aria-label={
                      showConfirmPassword
                        ? 'Hide password'
                        : 'Show password'
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#858c85] transition hover:text-[#43865a]"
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
                disabled={submitting || !!success}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#43865a] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#36734b] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Setting up your account...
                  </>
                ) : success ? (
                  'Account setup complete'
                ) : (
                  'Accept invitation'
                )}
              </button>
            </form>

            <div className="mt-6 border-t border-[#edf0ed] pt-5 text-center">
              <p className="text-xs leading-5 text-[#929892]">
                By continuing, you agree to use Monietar in accordance
                with your business owner's assigned permissions.
              </p>

              <p className="mt-4 text-sm text-[#747a74]">
                Having trouble?{' '}
                <Link
                  href="/auth/signin"
                  className="font-medium text-[#43865a] hover:underline"
                >
                  Sign in
                </Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}