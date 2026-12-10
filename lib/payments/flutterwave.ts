
let cachedToken: string | null = null;
let tokenExpiresAt = 0;

const TOKEN_URL =
  'https://idp.flutterwave.com/realms/flutterwave/protocol/openid-connect/token';

const SANDBOX_BASE_URL =
  'https://developersandbox-api.flutterwave.com';

function getBaseUrl(): string {
  return (
    process.env.FLW_BASE_URL?.replace(/\/$/, '') ||
    SANDBOX_BASE_URL
  );
}

function getCredentials() {
  const clientId = process.env.FLW_CLIENT_ID;
  const clientSecret = process.env.FLW_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error(
      'Flutterwave credentials are missing. Check FLW_CLIENT_ID and FLW_CLIENT_SECRET.'
    );
  }

  return { clientId, clientSecret };
}

export async function getFlutterwaveAccessToken(): Promise<string> {
  // Reuse the cached token while it is still valid.
  if (cachedToken && Date.now() < tokenExpiresAt) {
    return cachedToken;
  }

  const { clientId, clientSecret } = getCredentials();

  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'client_credentials',
    }),
    cache: 'no-store',
  });

  const rawBody = await response.text();

  let result: any;

  try {
    result = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    result = { raw: rawBody };
  }

  if (!response.ok) {
    console.error('FLUTTERWAVE TOKEN ERROR:', {
      status: response.status,
      statusText: response.statusText,
      responseBody: result,
    });

    throw new Error(
      `Flutterwave authentication failed (${response.status}): ${
        result?.error_description ||
        result?.message ||
        result?.error ||
        rawBody ||
        response.statusText
      }`
    );
  }

  const accessToken: unknown = result?.access_token;
  const expiresIn = Number(result?.expires_in || 3600);

  if (
    typeof accessToken !== 'string' ||
    accessToken.trim().length === 0
  ) {
    throw new Error(
      'Flutterwave authentication succeeded but no valid access token was returned.'
    );
  }

  cachedToken = accessToken;

  // Refresh 60 seconds before the token expires.
  tokenExpiresAt =
    Date.now() + Math.max(expiresIn - 60, 60) * 1000;

  // Return the validated local string, not the nullable cache.
  return accessToken;
}

function getErrorMessage(result: any, rawBody: string): string {
  if (typeof result?.error === 'string') {
    return result.error;
  }

  if (result?.error?.message) {
    return result.error.message;
  }

  if (result?.message) {
    return result.message;
  }

  if (Array.isArray(result?.validation_errors)) {
    return result.validation_errors
      .map((item: any) => {
        if (typeof item === 'string') return item;

        return [
          item?.field,
          item?.message || item?.error,
        ]
          .filter(Boolean)
          .join(': ');
      })
      .join('; ');
  }

  return rawBody || 'Unknown Flutterwave API error';
}

export async function flutterwaveRequest<T = any>(
  endpoint: string,
  options: RequestInit = {},
  idempotencyKey?: string
): Promise<T> {
  const accessToken = await getFlutterwaveAccessToken();

  const headers = new Headers(options.headers);

  headers.set('Authorization', `Bearer ${accessToken}`);
  headers.set('Content-Type', 'application/json');
  headers.set('Accept', 'application/json');

  if (!headers.has('X-Trace-Id')) {
    headers.set('X-Trace-Id', crypto.randomUUID());
  }

  if (idempotencyKey) {
    headers.set('X-Idempotency-Key', idempotencyKey);
  }

  const url = `${getBaseUrl()}${endpoint}`;

  const response = await fetch(url, {
    ...options,
    headers,
    cache: 'no-store',
  });

  const rawBody = await response.text();

  let result: any;

  try {
    result = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    result = { raw: rawBody };
  }

  /*
   * FLUTTERWAVE DIAGNOSTICS
   *
   * Logs the endpoint, HTTP status and response body.
   * Never logs access tokens or secrets.
   */
  if (!response.ok) {
    console.error('FLUTTERWAVE API DEBUG:', {
      endpoint,
      url,
      status: response.status,
      statusText: response.statusText,
      responseBody: result,
    });

    const message = getErrorMessage(result, rawBody);

    throw new Error(
      `Flutterwave API (${response.status}): ${message}`
    );
  }

  return result as T;
}

export function getFlutterwaveWebhookSecret(): string {
  const secret = process.env.FLW_SECRET_HASH;

  if (!secret) {
    throw new Error(
      'Flutterwave webhook secret is missing. Check FLW_SECRET_HASH.'
    );
  }

  return secret;
}
