
import 'server-only';

import { createHmac, timingSafeEqual } from 'node:crypto';

type FlutterwaveEnvironment = 'test' | 'live';

type FlutterwaveTokenResponse = {
  access_token: string;
  expires_in: number;
  token_type: string;
};

type FlutterwaveResponse<T> = {
  status?: string;
  message?: string;
  data?: T;
};

const environment = (process.env.FLW_ENVIRONMENT || 'test') as FlutterwaveEnvironment;

const BASE_URLS: Record<FlutterwaveEnvironment, string> = {
  test: 'https://developersandbox-api.flutterwave.com',
  live: 'https://f4bexperience.flutterwave.com',
};

const TOKEN_URL =
  'https://idp.flutterwave.com/realms/flutterwave/protocol/openid-connect/token';

let cachedToken: string | null = null;
let tokenExpiresAt = 0;

function getCredentials() {
  const clientId = process.env.FLW_CLIENT_ID;
  const clientSecret = process.env.FLW_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error('Flutterwave V4 credentials are not configured.');
  }

  if (!BASE_URLS[environment]) {
    throw new Error('Invalid FLW_ENVIRONMENT. Use test or live.');
  }

  return { clientId, clientSecret };
}

export async function getFlutterwaveAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < tokenExpiresAt - 60_000) {
    return cachedToken;
  }

  const { clientId, clientSecret } = getCredentials();

  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'client_credentials',
    }),
    cache: 'no-store',
  });

  const result = (await response.json()) as FlutterwaveTokenResponse & {
    error?: string;
    error_description?: string;
  };

  if (!response.ok || !result.access_token) {
    throw new Error(
      result.error_description ||
        result.error ||
        'Unable to authenticate with Flutterwave.'
    );
  }

  cachedToken = result.access_token;
  tokenExpiresAt = Date.now() + result.expires_in * 1000;

  return cachedToken;
}

export async function flutterwaveRequest<T>(
  endpoint: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH';
    body?: Record<string, unknown>;
    idempotencyKey?: string;
  } = {}
): Promise<FlutterwaveResponse<T>> {
  const token = await getFlutterwaveAccessToken();

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  if (options.idempotencyKey) {
    headers['X-Idempotency-Key'] = options.idempotencyKey;
  }

  headers['X-Trace-Id'] = crypto.randomUUID();

  const response = await fetch(
    `${BASE_URLS[environment]}${endpoint}`,
    {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
    }
  );

  const result = await response.json();

  if (!response.ok) {
    console.error('Flutterwave API error:', {
      status: response.status,
      message: result?.message,
      data: result?.data,
    });

    throw new Error(
      result?.message || `Flutterwave request failed (${response.status}).`
    );
  }

  return result as FlutterwaveResponse<T>;
}

export function verifyFlutterwaveWebhook(
  rawBody: string,
  signature: string | null
): boolean {
  const secretHash = process.env.FLW_SECRET_HASH;

  if (!secretHash || !signature) {
    return false;
  }

  const expectedSignature = createHmac('sha256', secretHash)
    .update(rawBody)
    .digest('base64');

  const expected = Buffer.from(expectedSignature);
  const received = Buffer.from(signature);

  return (
    expected.length === received.length &&
    timingSafeEqual(expected, received)
  );
}
