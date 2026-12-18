
'use client';

import { useMemo, useState, FormEvent, ChangeEvent, useEffect } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Eye,
  EyeOff,
  Loader2,
  User,
  Mail,
  ArrowLeft,
} from 'lucide-react';

import Header from '@/components/Header';
import Footer from '@/components/Footer';

import { createClient } from '@/lib/supabase/client';

export default function Signup() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [isSigningup, setIsSigningup] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [pendingEmail, setPendingEmail] = useState('');

  const [formData, setFormData] = useState({
    business_name: '',
    name: '',
    email: '',
    password: '',
    confirm_password: '',
  });

  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [formMessage, setFormMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const showError = (text: string) => {
    setFormMessage({ type: 'error', text });
  };

  const duplicateBusinessMessage =
    'This business name already exists on Monietar. Please choose another business name.';

  const duplicateBusinessExplanation =
    'Every business needs a distinct identity on Monietar. Unique names help prevent duplicate business records and ensure that transactions, financial reports, and account activities are associated with the correct business.';

  useEffect(() => {
    const checkSession = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (session) {
        router.replace('/dashboard/overview');
      }
    };

    checkSession();
  }, [router, supabase]);

  const validateForm = () => {
    const errors: Record<string, string> = {};

    if (!formData.business_name.trim()) {
      errors.business_name = 'Business name is required';
    } else if (formData.business_name.trim().length < 2) {
      errors.business_name = 'Business name must be at least 2 characters';
    }

    if (!formData.name.trim()) {
      errors.name = 'Full name is required';
    } else if (formData.name.trim().length < 2) {
      errors.name = 'Full name must be at least 2 characters';
    }

    if (!formData.email.trim()) {
      errors.email = 'Email is required';
    } else if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())
    ) {
      errors.email = 'Please enter a valid email address';
    }

    if (!formData.password) {
      errors.password = 'Password is required';
    } else if (formData.password.length < 6) {
      errors.password = 'Password must be at least 6 characters';
    } else if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(formData.password)) {
      errors.password =
        'Password must contain uppercase, lowercase, and numbers';
    }

    if (!formData.confirm_password) {
      errors.confirm_password = 'Please confirm your password';
    } else if (formData.password !== formData.confirm_password) {
      errors.confirm_password = "Passwords don't match";
    }

    setFormErrors(errors);

    return Object.keys(errors).length === 0;
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { id, value } = e.target;

    setFormData((previous) => ({
      ...previous,
      [id]: value,
    }));

    if (formErrors[id]) {
      setFormErrors((previous) => ({
        ...previous,
        [id]: '',
      }));
    }

    if (id === 'business_name' && formMessage?.type === 'error') {
      setFormMessage(null);
    }
  };

  const isDuplicateBusinessError = (message: string) => {
    const normalized = message.toLowerCase();

    return (
      normalized.includes('business name already exists') ||
      normalized.includes('businesses_name_unique_ci') ||
      normalized.includes('business_name_unique')
    );
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (isSigningup) return;

    if (!validateForm()) {
      showError('Please fix the errors in the form.');
      return;
    }

    setIsSigningup(true);
    setFormMessage(null);

    try {
      const businessName = formData.business_name.trim();
      const email = formData.email.trim().toLowerCase();

      // Check business-name availability before signup.
      const {
        data: isAvailable,
        error: availabilityError,
      } = await (supabase as any).rpc(
        'is_business_name_available',
        { name: businessName }
      );

      if (availabilityError) {
        console.error(
          'Business name availability check failed:',
          availabilityError
        );

        showError(
          'We could not verify your business name right now. Please try again.'
        );

        return;
      }

      if (isAvailable !== true) {
        setFormErrors((previous) => ({
          ...previous,
          business_name: 'This business name is already registered.',
        }));

        showError(
          `${duplicateBusinessMessage}\n\nWhy unique names matter: ${duplicateBusinessExplanation}`
        );

        return;
      }

      // Create the account after confirming the name is available.
      const { data, error } = await supabase.auth.signUp({
        email,
        password: formData.password,
        options: {
          data: {
            name: formData.name.trim(),
            business_name: businessName,
          },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard/overview&source=signup`,
        },
      });

      if (error) {
        if (isDuplicateBusinessError(error.message)) {
          setFormErrors((previous) => ({
            ...previous,
            business_name: 'This business name is already registered.',
          }));

          showError(
            `${duplicateBusinessMessage}\n\nWhy unique names matter: ${duplicateBusinessExplanation}`
          );
        } else if (
          error.message.toLowerCase().includes('already registered')
        ) {
          showError('An account with this email already exists.');
        } else if (
          error.message.toLowerCase().includes('password should be')
        ) {
          showError('Password is too weak.');
        } else if (
          error.message.toLowerCase().includes('database error saving new user')
        ) {
          showError(
            'We could not complete your registration. Please check your business name and try again. If the problem continues, contact support.'
          );
        } else {
          console.error('Signup error:', error);
          showError('We could not create your account. Please try again.');
        }

        return;
      }

      if (data.user && !data.user.identities?.length) {
        showError('An account with this email already exists.');
        return;
      }

      // Do not send the welcome email here.
      // The account must first be confirmed through Supabase Auth.

      if (data.session) {
        // This normally happens when email confirmation is disabled.
        router.replace('/dashboard/overview');
        return;
      }

      setPendingEmail(email);
    } catch (error) {
      console.error('Signup error:', error);
      showError('Something went wrong. Please try again.');
    } finally {
      setIsSigningup(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#f1f1f1] text-gray-900">
      <Header />

      <main className="flex-1 bg-[#f1f1f1] px-5 pt-30 py-12 sm:px-8 sm:py-16 md:pt-0 lg:py-20">
        <div className="mx-auto w-full max-w-[520px]">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
          >
            {pendingEmail ? (
              <>
                {/* Email confirmation screen */}
                <div className="border border-gray-200 bg-white p-6 text-center sm:p-9">
                  <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50">
                    <Mail className="h-6 w-6 text-emerald-800" />
                  </div>

                  <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-800">
                    Almost there
                  </p>

                  <h1 className="text-[2rem] font-semibold leading-[1.05] tracking-[-0.045em] text-gray-950">
                    Check your email.
                  </h1>

                  <p className="mx-auto mt-4 max-w-[380px] text-sm leading-7 text-gray-500">
                    We've sent a confirmation link to:
                  </p>

                  <p className="mt-2 break-all text-sm font-semibold text-gray-900">
                    {pendingEmail}
                  </p>

                  <div className="mt-7 border border-emerald-100 bg-emerald-50/70 p-4 text-left">
                    <p className="text-xs leading-6 text-gray-600">
                      Open the email from Monietar and click
                      <strong className="text-gray-900">
                        {' '}Confirm Email Address
                      </strong>
                      {' '}to complete your registration.
                    </p>
                  </div>

                  <p className="mt-6 text-xs leading-6 text-gray-500">
                    Can't find the email? Check your spam or junk folder.
                    Make sure you entered the correct address.
                  </p>

                  <button
                    type="button"
                    onClick={() => {
                      setPendingEmail('');
                      setFormMessage(null);
                    }}
                    className="mt-7 inline-flex items-center gap-2 text-xs font-medium text-emerald-900 transition hover:underline"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to signup
                  </button>
                </div>
              </>
            ) : (
              <>
                {/* Intro */}
                <div className="mb-7 text-center">
                  <div className="mx-auto mb-3 hidden h-12 w-12 items-center justify-center rounded-full bg-gray-100 md:flex">
                    <User className="h-5 w-5 text-gray-500" />
                  </div>

                  <h1 className="text-[2rem] font-semibold leading-[1.05] tracking-[-0.045em] text-gray-950 sm:text-[2.2rem]">
                    Create your Monietar account
                  </h1>

                  <p className="mx-auto mt-3 max-w-[390px] text-[13px] leading-6 text-gray-500">
                    Start managing your daily sales, profit, and cash flow in one workspace.
                  </p>
                </div>

                {/* Form */}
                <div className="border border-gray-200 bg-white p-5 sm:p-7">
                  {/* Signup method */}
                  <div className="mb-6 grid grid-cols-2 gap-1 border border-gray-200 p-1">
                    <button
                      type="button"
                      disabled={isSigningup}
                      className="h-10 bg-gray-950 px-3 text-xs font-medium text-white"
                    >
                      Use Email
                    </button>

                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      title="Phone signup is coming soon"
                      className="relative flex h-10 cursor-not-allowed items-center justify-center gap-2 bg-gray-50 px-3 text-xs font-medium text-gray-400"
                    >
                      Use Phone
                      <span className="rounded-full bg-gray-200 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wide text-gray-500">
                        Soon
                      </span>
                    </button>
                  </div>

                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.35 }}
                  >
                    <form onSubmit={handleSubmit} className="space-y-5">
                      {formMessage && (
                        <div
                          role="alert"
                          aria-live="polite"
                          className="whitespace-pre-line border border-red-200 bg-red-50 px-3 py-3 text-sm leading-6 text-red-700"
                        >
                          {formMessage.text}
                        </div>
                      )}

                      {/* Business + Name */}
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="business_name"
                            className="mb-2 block text-xs font-medium leading-4 text-gray-700"
                          >
                            Business name
                          </label>

                          <input
                            type="text"
                            id="business_name"
                            value={formData.business_name}
                            onChange={handleChange}
                            placeholder="e.g. Alata Retail Ltd"
                            autoComplete="organization"
                            disabled={isSigningup}
                            className={`h-12 w-full border bg-[#fafafa] px-4 text-[13px] text-gray-900 outline-none transition placeholder:text-gray-400 focus:bg-white ${
                              formErrors.business_name
                                ? 'border-red-400 focus:border-red-500'
                                : 'border-gray-200 focus:border-emerald-900'
                            } ${
                              isSigningup ? 'cursor-not-allowed opacity-60' : ''
                            }`}
                          />

                          {formErrors.business_name && (
                            <p className="mt-1.5 text-[11px] leading-4 text-red-500">
                              {formErrors.business_name}
                            </p>
                          )}

                          <p className="mt-2 text-[10px] leading-5 text-gray-400">
                            Each business must have a unique name on Monietar.
                            This helps keep business records and financial
                            activities correctly separated.
                          </p>
                        </div>

                        <div>
                          <label
                            htmlFor="name"
                            className="mb-2 block text-xs font-medium leading-4 text-gray-700"
                          >
                            Full name
                          </label>

                          <input
                            type="text"
                            id="name"
                            value={formData.name}
                            onChange={handleChange}
                            placeholder="Full name"
                            autoComplete="name"
                            disabled={isSigningup}
                            className={`h-12 w-full border bg-[#fafafa] px-4 text-[13px] text-gray-900 outline-none transition placeholder:text-gray-400 focus:bg-white ${
                              formErrors.name
                                ? 'border-red-400 focus:border-red-500'
                                : 'border-gray-200 focus:border-emerald-900'
                            } ${
                              isSigningup ? 'cursor-not-allowed opacity-60' : ''
                            }`}
                          />

                          {formErrors.name && (
                            <p className="mt-1.5 text-[11px] leading-4 text-red-500">
                              {formErrors.name}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Email */}
                      <div>
                        <label
                          htmlFor="email"
                          className="mb-2 block text-xs font-medium leading-4 text-gray-700"
                        >
                          Email address
                        </label>

                        <input
                          type="email"
                          id="email"
                          value={formData.email}
                          onChange={handleChange}
                          placeholder="merchant@company.com"
                          autoComplete="email"
                          disabled={isSigningup}
                          className={`h-12 w-full border bg-[#fafafa] px-4 text-[13px] text-gray-900 outline-none transition placeholder:text-gray-400 focus:bg-white ${
                            formErrors.email
                              ? 'border-red-400 focus:border-red-500'
                              : 'border-gray-200 focus:border-emerald-900'
                          } ${
                            isSigningup ? 'cursor-not-allowed opacity-60' : ''
                          }`}
                        />

                        {formErrors.email && (
                          <p className="mt-1.5 text-[11px] leading-4 text-red-500">
                            {formErrors.email}
                          </p>
                        )}
                      </div>

                      {/* Password + Confirm password */}
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="password"
                            className="mb-2 block text-xs font-medium leading-4 text-gray-700"
                          >
                            Password
                          </label>

                          <div className="relative">
                            <input
                              type={showPassword ? 'text' : 'password'}
                              id="password"
                              value={formData.password}
                              onChange={handleChange}
                              placeholder="••••••••"
                              autoComplete="new-password"
                              disabled={isSigningup}
                              className={`h-12 w-full border bg-[#fafafa] px-4 pr-12 text-[13px] text-gray-900 outline-none transition placeholder:text-gray-400 focus:bg-white ${
                                formErrors.password
                                  ? 'border-red-400 focus:border-red-500'
                                  : 'border-gray-200 focus:border-emerald-900'
                              } ${
                                isSigningup ? 'cursor-not-allowed opacity-60' : ''
                              }`}
                            />

                            <button
                              type="button"
                              disabled={isSigningup}
                              onClick={() =>
                                setShowPassword((previous) => !previous)
                              }
                              className="absolute right-0 top-0 flex h-12 w-12 items-center justify-center text-gray-400 transition hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-50"
                              aria-label={
                                showPassword ? 'Hide password' : 'Show password'
                              }
                            >
                              {showPassword ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          </div>

                          {formErrors.password && (
                            <p className="mt-1.5 text-[11px] leading-4 text-red-500">
                              {formErrors.password}
                            </p>
                          )}

                          <p className="mt-2 text-[11px] leading-5 text-gray-400">
                            Use at least 6 characters, including uppercase,
                            lowercase, and a number.
                          </p>
                        </div>

                        <div>
                          <label
                            htmlFor="confirm_password"
                            className="mb-2 block text-xs font-medium leading-4 text-gray-700"
                          >
                            Confirm password
                          </label>

                          <div className="relative">
                            <input
                              type={showConfirmPassword ? 'text' : 'password'}
                              id="confirm_password"
                              value={formData.confirm_password}
                              onChange={handleChange}
                              placeholder="••••••••"
                              autoComplete="new-password"
                              disabled={isSigningup}
                              className={`h-12 w-full border bg-[#fafafa] px-4 pr-12 text-[13px] text-gray-900 outline-none transition placeholder:text-gray-400 focus:bg-white ${
                                formErrors.confirm_password
                                  ? 'border-red-400 focus:border-red-500'
                                  : 'border-gray-200 focus:border-emerald-900'
                              } ${
                                isSigningup ? 'cursor-not-allowed opacity-60' : ''
                              }`}
                            />

                            <button
                              type="button"
                              disabled={isSigningup}
                              onClick={() =>
                                setShowConfirmPassword((previous) => !previous)
                              }
                              className="absolute right-0 top-0 flex h-12 w-12 items-center justify-center text-gray-400 transition hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-50"
                              aria-label={
                                showConfirmPassword
                                  ? 'Hide password'
                                  : 'Show password'
                              }
                            >
                              {showConfirmPassword ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          </div>

                          {formErrors.confirm_password && (
                            <p className="mt-1.5 text-[11px] leading-4 text-red-500">
                              {formErrors.confirm_password}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Submit */}
                      <button
                        type="submit"
                        disabled={isSigningup}
                        className="group flex h-12 w-full items-center justify-between bg-emerald-900 px-4 text-[13px] font-medium text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <span>
                          {isSigningup
                            ? 'Checking details & creating account...'
                            : 'Create account'}
                        </span>

                        {isSigningup ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                        )}
                      </button>
                    </form>

                    {/* Already have an account */}
                    <div className="mt-6 border-t border-gray-100 pt-5 text-center">
                      <p className="text-xs leading-5 text-gray-500">
                        Already using Monietar?{' '}
                        <Link
                          href="/auth/signin"
                          className="font-medium text-emerald-900 transition hover:underline"
                        >
                          Sign in to workspace
                        </Link>
                      </p>
                    </div>
                  </motion.div>
                </div>

                <p className="mt-6 text-center text-[9px] font-medium uppercase leading-4 tracking-[0.16em] text-gray-400">
                  The Cash Flow Operating System
                </p>
              </>
            )}
          </motion.div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
