
'use client';

import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { useRouter } from 'next/navigation';

import {
  ArrowUpRight,
  Eye,
  EyeOff,
  Loader2,
  User,
} from 'lucide-react';

import Header from '@/components/Header';
import Footer from '@/components/Footer';

import { createClient } from '@/lib/supabase/client';

function getDashboardRoute(
  accountType: unknown
): string {
  return accountType === 'team_assistant'
    ? '/assistant/overview'
    : '/dashboard/overview';
}

export default function SignInPage() {
  const router = useRouter();

  const supabase = useMemo(() => createClient(), []);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const [formMessage, setFormMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const showError = (text: string) => {
    setFormMessage({
      type: 'error',
      text,
    });
  };

  const showSuccess = (text: string) => {
    setFormMessage({
      type: 'success',
      text,
    });
  };

  // Redirect existing sessions to the correct dashboard.
  useEffect(() => {
    let active = true;

    const checkSession = async () => {
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();

      if (!active || error || !session) {
        return;
      }

      const destination = getDashboardRoute(
        session.user.user_metadata?.account_type
      );

      router.replace(destination);
    };

    checkSession();

    return () => {
      active = false;
    };
  }, [router, supabase]);

  const handleSubmit = async (
    e: FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();

    if (loading) return;

    if (!email.trim()) {
      showError('Please enter your email address.');
      return;
    }

    if (!password.trim()) {
      showError('Please enter your password.');
      return;
    }

    setLoading(true);
    setFormMessage(null);

    try {
      const {
        data,
        error,
      } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        const normalizedMessage = error.message.toLowerCase();

        if (normalizedMessage.includes('email not confirmed')) {
          showError(
            'Please confirm your email address using the verification email before signing in.'
          );
        } else if (
          normalizedMessage.includes('invalid login credentials') ||
          normalizedMessage.includes('user not found')
        ) {
          showError(
            'We could not find an account with those email and password details. Check your email and password, and make sure your email is verified.'
          );
        } else {
          showError(error.message);
        }

        return;
      }

      if (!data.user) {
        showError(
          'We could not verify your account. Please try again.'
        );
        return;
      }

      showSuccess('Signed in successfully.');

      const destination = getDashboardRoute(
        data.user.user_metadata?.account_type
      );

      window.location.replace(destination);
    } catch (error) {
      console.error('Email sign-in error:', error);

      showError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#f1f1f1] text-gray-900">
      <Header />

      <main className="flex-1 bg-[#f1f1f1] px-5 pt-30 py-12 sm:px-8 sm:py-16 md:pt-0 lg:py-20">
        <div className="mx-auto w-full max-w-[440px]">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.45,
              ease: 'easeOut',
            }}
          >
            {/* Intro */}
            <div className="mb-7 text-center">
              <div className="mx-auto mb-3 hidden h-12 w-12 items-center justify-center rounded-full bg-gray-100 md:flex">
                <User className="h-5 w-5 text-gray-500" />
              </div>

              <h1 className="text-[2rem] font-semibold leading-[1.05] tracking-[-0.045em] text-gray-950 sm:text-[2.2rem]">
                Welcome back.
              </h1>

              <p className="mx-auto mt-3 max-w-[350px] text-[13px] leading-6 text-gray-500">
                Sign in to your Monietar workspace and stay on top of your business finances.
              </p>
            </div>

            {/* Form */}
            <div className="border border-gray-200 bg-white p-5 sm:p-7">
              {/* Login method */}
              <div className="mb-6 grid grid-cols-2 gap-1 border border-gray-200 p-1">
                <button
                  type="button"
                  disabled={loading}
                  className="h-10 bg-gray-950 px-3 text-xs font-medium text-white"
                >
                  Use Email
                </button>

                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  title="Phone sign-in is coming soon"
                  className="relative flex h-10 cursor-not-allowed items-center justify-center gap-2 bg-gray-50 px-3 text-xs font-medium text-gray-400"
                >
                  Use Phone

                  <span className="rounded-full bg-gray-200 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wide text-gray-500">
                    Soon
                  </span>
                </button>
              </div>

              <form
                onSubmit={handleSubmit}
                className="space-y-5"
              >
                {formMessage && (
                  <p
                    role="alert"
                    aria-live="polite"
                    className={`border px-3 py-2 text-sm ${
                      formMessage.type === 'error'
                        ? 'border-red-200 bg-red-50 text-red-700'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {formMessage.text}
                  </p>
                )}

                {/* Email */}
                <div>
                  <label
                    htmlFor="email"
                    className="mb-2 block text-xs font-medium leading-4 text-gray-700"
                  >
                    Email address
                  </label>

                  <input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your email address"
                    autoComplete="email"
                    disabled={loading}
                    className="h-12 w-full border border-gray-200 bg-[#fafafa] px-4 text-[13px] text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-emerald-900 focus:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                  />
                </div>

                {/* Password */}
                <div>
                  <div className="mb-2 flex items-center justify-between gap-4">
                    <label
                      htmlFor="password"
                      className="block text-xs font-medium leading-4 text-gray-700"
                    >
                      Password
                    </label>

                    <Link
                      href="/auth/forgot-password"
                      className="shrink-0 text-[11px] font-medium text-emerald-900 transition hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>

                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      disabled={loading}
                      className="h-12 w-full border border-gray-200 bg-[#fafafa] px-4 pr-12 text-[13px] text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-emerald-900 focus:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                    />

                    <button
                      type="button"
                      onClick={() =>
                        setShowPassword((previous) => !previous)
                      }
                      disabled={loading}
                      className="absolute right-0 top-0 flex h-12 w-12 items-center justify-center text-gray-400 transition hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-50"
                      aria-label={
                        showPassword
                          ? 'Hide password'
                          : 'Show password'
                      }
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Submit */}
                <button
                  type="submit"
                  disabled={loading}
                  className="group flex h-12 w-full items-center justify-between bg-emerald-900 px-4 text-[13px] font-medium text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span>
                    {loading
                      ? 'Signing in...'
                      : 'Sign in to workspace'}
                  </span>

                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  )}
                </button>
              </form>

              {/* Don't have an account */}
              <div className="mt-6 border-t border-gray-100 pt-5 text-center">
                <p className="text-xs leading-5 text-gray-500">
                  Don&apos;t have an account?{' '}

                  <Link
                    href="/auth/signup"
                    className="font-medium text-emerald-900 transition hover:underline"
                  >
                    Create an account
                  </Link>
                </p>
              </div>
            </div>

            <p className="mt-5 text-center text-[9px] font-medium uppercase leading-4 tracking-[0.16em] text-gray-400">
              The Cash Flow Operating System
            </p>
          </motion.div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
