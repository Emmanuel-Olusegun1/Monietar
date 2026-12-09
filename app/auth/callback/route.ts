
import { createServerClient } from '@supabase/ssr';
import {
  createClient as createSupabaseAdminClient,
} from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const LOGO_URL =
  'https://res.cloudinary.com/dzibfknxq/image/upload/v1768783064/Artboard_23_hn5kno.png';

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;',
      })[character] || character,
  );

async function sendWelcomeEmail(
  userId: string,
  email: string,
  name: string,
) {
  const resendApiKey = process.env.RESEND_API_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!resendApiKey || !supabaseUrl || !serviceRoleKey) {
    console.error(
      '[Welcome Email Configuration Error] Missing RESEND_API_KEY, NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.',
    );
    return;
  }

  const admin = createSupabaseAdminClient(
    supabaseUrl,
    serviceRoleKey,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    },
  );

  try {
    // Retrieve the authoritative user record.
    const {
      data: { user },
      error: userError,
    } = await admin.auth.admin.getUserById(userId);

    if (userError || !user) {
      console.error(
        '[Welcome Email] Could not retrieve verified user:',
        userError?.message,
      );
      return;
    }

    // Never send a welcome email before email verification.
    if (!user.email_confirmed_at) {
      console.warn(
        '[Welcome Email] User email is not confirmed. Skipping.',
      );
      return;
    }

    // Prevent ordinary repeat welcome emails.
    if (user.app_metadata?.welcome_email_sent_at) {
      console.log(
        '[Welcome Email] Already sent for user:',
        userId,
      );
      return;
    }

    const safeName = escapeHtml(name || 'there');
    const resend = new Resend(resendApiKey);

    const { error: sendError } = await resend.emails.send({
      from: 'Emmanuel from Monietar <emmanuel@monietar.com.ng>',
      to: user.email || email,
      subject: 'Welcome to Monietar',
      html: `
        <div style="margin:0;background:#171916;padding:32px 16px;font-family:Arial,sans-serif;color:#f5f5f0;">
          <div style="max-width:620px;margin:0 auto;background:#20231f;border:1px solid #343a32;">
            <div style="padding:28px 28px 20px;border-bottom:1px solid #343a32;">
              <img src="${LOGO_URL}" alt="Monietar" width="150" style="display:block;width:150px;height:auto;" />
            </div>

            <div style="padding:34px 28px 30px;">
              <p style="margin:0 0 14px;color:#8ca693;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;">
                Welcome to Monietar
              </p>

              <h1 style="margin:0;color:#ffffff;font-size:32px;line-height:1.15;font-weight:700;">
                Your money, clearer from day one.
              </h1>

              <p style="margin:22px 0 0;color:#c6ccc4;font-size:16px;line-height:1.7;">
                Hi ${safeName}, your Monietar account is ready. You now have a focused workspace for understanding sales, expenses, cash, and business growth.
              </p>

              <div style="margin:28px 0;padding:20px;border-left:3px solid #79b58a;background:#293029;">
                <p style="margin:0;color:#ffffff;font-size:15px;line-height:1.6;">
                  Start by adding your first transaction or importing a statement to get a clearer picture of your business finances.
                </p>
              </div>

              <a
                href="https://www.monietar.com.ng/dashboard/overview"
                style="display:inline-block;background:#79b58a;color:#122016;text-decoration:none;padding:13px 20px;font-size:14px;font-weight:bold;"
              >
                Open your dashboard
              </a>
            </div>

            <div style="padding:20px 28px;border-top:1px solid #343a32;color:#8f998e;font-size:12px;line-height:1.6;">
              Monietar &bull; Built for clearer business decisions.
            </div>
          </div>
        </div>
      `,
    });

    if (sendError) {
      console.error(
        '[Welcome Email Dispatch Error]:',
        sendError,
      );
      return;
    }

    // Record successful dispatch in protected server-side metadata.
    const { error: updateError } =
      await admin.auth.admin.updateUserById(userId, {
        app_metadata: {
          ...user.app_metadata,
          welcome_email_sent_at: new Date().toISOString(),
        },
      });

    if (updateError) {
      console.error(
        '[Welcome Email Tracking Error]:',
        updateError.message,
      );
    } else {
      console.log(
        '[Welcome Email] Successfully sent to:',
        user.email,
      );
    }
  } catch (error) {
    console.error('[Welcome Email Exception]:', error);
  }
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);

  const code = requestUrl.searchParams.get('code');
  const error = requestUrl.searchParams.get('error');
  const errorDescription =
    requestUrl.searchParams.get('error_description');

  const requestedNext =
    requestUrl.searchParams.get('next') ||
    '/dashboard/overview';

  const next =
    requestedNext.startsWith('/') &&
    !requestedNext.startsWith('//')
      ? requestedNext
      : '/dashboard/overview';

  const source =
    requestUrl.searchParams.get('source') === 'signup'
      ? 'signup'
      : 'signin';

  // Preserve cookies written during the PKCE exchange.
  const cookiesToSet: Array<{
    name: string;
    value: string;
    options?: any;
  }> = [];

  const redirectTo = (path: string) => {
    const response = NextResponse.redirect(
      new URL(path, requestUrl.origin),
    );

    cookiesToSet.forEach(({ name, value, options }) => {
      response.cookies.set(name, value, options);
    });

    return response;
  };

  if (error) {
    return redirectTo(
      `/auth/${source}?error=${encodeURIComponent(
        errorDescription || error,
      )}`,
    );
  }

  if (!code) {
    return redirectTo(
      `/auth/${source}?error=${encodeURIComponent(
        'Missing authorization code',
      )}`,
    );
  }

  try {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookies) {
            cookies.forEach(({ name, value, options }) => {
              request.cookies.set(name, value);

              cookiesToSet.push({
                name,
                value,
                options,
              });
            });
          },
        },
      },
    );

    const {
      data: { session },
      error: authError,
    } = await supabase.auth.exchangeCodeForSession(code);

    if (authError) {
      console.error(
        '[Auth Callback Error]:',
        authError.message,
      );

      return redirectTo(
        `/auth/${source}?error=${encodeURIComponent(
          authError.message,
        )}`,
      );
    }

    if (!session) {
      return redirectTo(
        `/auth/${source}?error=no_session`,
      );
    }

    const user = session.user;
    const userMeta = user.user_metadata || {};

    const hasBusinessName = !!userMeta.business_name;
    const hasName = !!userMeta.name;

    const isProfileComplete =
      hasBusinessName && hasName;

    const isNewUser =
      !hasBusinessName && !hasName;

    let redirectPath = next;

    if (isNewUser) {
      redirectPath = '/auth/complete-profile';
    } else if (!isProfileComplete && source === 'signup') {
      redirectPath = '/auth/complete-profile';
    }

    // Send welcome email only after successful signup verification.
    // Ordinary sign-ins must never trigger this.
    if (
      source === 'signup' &&
      user.email_confirmed_at &&
      user.email
    ) {
      await sendWelcomeEmail(
        user.id,
        user.email,
        typeof userMeta.name === 'string'
          ? userMeta.name.trim().slice(0, 100)
          : '',
      );
    }

    return redirectTo(redirectPath);
  } catch (error) {
    console.error('[Unexpected Callback Error]:', error);

    return redirectTo(
      `/auth/${source}?error=${encodeURIComponent(
        'Authentication failed. Please try again.',
      )}`,
    );
  }
}
