
import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },

        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });

          response = NextResponse.next({
            request,
          });

          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  // Validate the user and refresh the session when necessary.
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error) {
    console.error('Middleware auth error:', error.message);
  }

  const pathname = request.nextUrl.pathname;

  const isDashboardRoute =
    pathname.startsWith('/dashboard/overview') ||
    pathname.startsWith('/dashboard/transactions') ||
    pathname.startsWith('/dashboard/analytics') ||
    pathname.startsWith('/dashboard/dual-currency-ledger') ||
    pathname.startsWith('/dashboard/inventory-tracking') ||
    pathname.startsWith('/dashboard/statements') ||
    pathname.startsWith('/dashboard/profit-loss') ||
    pathname.startsWith('/dashboard/settings') ||
    pathname.startsWith('/dashboard/help');

  if (isDashboardRoute && !user) {
    const redirectResponse = NextResponse.redirect(
      new URL('/auth/signin', request.url)
    );

    response.cookies.getAll().forEach(({ name, value }) => {
      redirectResponse.cookies.set(name, value);
    });

    return redirectResponse;
  }

  return response;
}

export const config = {
  matcher: ['/dashboard/:path*'],
};