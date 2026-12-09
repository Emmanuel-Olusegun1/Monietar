
import { createServerClient } from '@supabase/ssr';
import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);

  const code = requestUrl.searchParams.get('code');
  const error = requestUrl.searchParams.get('error');
  const errorDescription =
    requestUrl.searchParams.get('error_description');

  // Only allow safe, internal redirect paths.
  const requestedNext = requestUrl.searchParams.get('next') || '/dashboard/overview';

  const next =
    requestedNext.startsWith('/') && !requestedNext.startsWith('//')
      ? requestedNext
      : '/dashboard/overview';

  const sourceParam = requestUrl.searchParams.get('source');
  const source =
    sourceParam === 'signup' ? 'signup' : 'signin';

  // Keep one response so cookies written during PKCE exchange
  // are included in the final redirect.
  const response = NextResponse.redirect(
    new URL('/dashboard/overview', requestUrl.origin)
  );

  const redirectTo = (path: string) => {
    response.headers.set(
      'Location',
      new URL(path, requestUrl.origin).toString()
    );

    return response;
  };

  if (error) {
    const message = errorDescription || error;

    return redirectTo(
      `/auth/${source}?error=${encodeURIComponent(message)}`
    );
  }

  if (!code) {
    return redirectTo(
      `/auth/${source}?error=${encodeURIComponent('Missing authorization code')}`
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
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) => {
              response.cookies.set(name, value, options);
            });
          },
        },
      }
    );

    const { data, error: authError } =
      await supabase.auth.exchangeCodeForSession(code);

    if (authError) {
      console.error(
        'Supabase callback exchange error:',
        authError.message
      );

      return redirectTo(
        `/auth/${source}?error=${encodeURIComponent(authError.message)}`
      );
    }

    const session = data.session;

    if (!session) {
      return redirectTo(
        `/auth/${source}?error=no_session`
      );
    }

    const userMeta = session.user.user_metadata || {};

    const hasBusinessName = !!userMeta.business_name;
    const hasName = !!userMeta.name;

    const isProfileComplete = hasBusinessName && hasName;
    const isNewUser = !hasBusinessName && !hasName;

    let redirectPath = next;

    if (isNewUser) {
      redirectPath = '/auth/complete-profile';
    } else if (!isProfileComplete && source === 'signup') {
      redirectPath = '/auth/complete-profile';
    }

    console.log('Authentication successful. Redirecting to:', redirectPath);

    return redirectTo(redirectPath);
  } catch (error) {
    console.error('Unexpected callback error:', error);

    return redirectTo(
      `/auth/${source}?error=${encodeURIComponent('Authentication failed. Please try again.')}`
    );
  }
}

export const dynamic = 'force-dynamic';
