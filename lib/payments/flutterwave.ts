
let cachedToken: string | null = null;
let tokenExpiresAt = 0;

const TOKEN_URL =
  'https://idp.flutterwave.com/realms/flutterwave/protocol/openid-connect/token';

const SANDBOX_BASE_URL =
  'https://developersandbox-api.flutterwave.com';

export type FlutterwaveErrorDetails = {
  httpStatus: number;
  message: string;
  code?: string;
  processorResponse?: string;
  providerStatus?: string;
  validationErrors?: unknown[];
  responseData: Record<string, unknown>;
};

export class FlutterwaveApiError extends Error {
  readonly details: FlutterwaveErrorDetails;

  constructor(details: FlutterwaveErrorDetails) {
    super(details.message);
    this.name = 'FlutterwaveApiError';
    this.details = details;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}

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

function firstString(
  source: Record<string, unknown>,
  keys: string[]
): string | undefined {
  for (const key of keys) {
    const value = source[key];

    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }

  return undefined;
}

function getProviderMessage(
  result: Record<string, unknown>,
  rawBody: string
): string {
  const data = isRecord(result.data) ? result.data : {};
  const error = isRecord(result.error) ? result.error : {};

  const candidates = [
    firstString(result, [
      'processor_response',
      'processorResponse',
      'provider_message',
      'providerMessage',
      'decline_reason',
      'declineReason',
      'failure_reason',
      'failureReason',
      'message',
      'error_description',
    ]),
    firstString(data, [
      'processor_response',
      'processorResponse',
      'provider_message',
      'providerMessage',
      'decline_reason',
      'declineReason',
      'failure_reason',
      'failureReason',
      'message',
    ]),
    firstString(error, ['message', 'description', 'detail']),
    typeof result.error === 'string' ? result.error : undefined,
  ];

  const message = candidates.find(Boolean);

  if (message) return message;

  if (Array.isArray(result.validation_errors)) {
    const messages = result.validation_errors
      .map((item) => {
        if (typeof item === 'string') return item;

        if (isRecord(item)) {
          const field = firstString(item, ['field', 'name']);
          const description = firstString(item, [
            'message',
            'error',
            'detail',
          ]);

          return [field, description].filter(Boolean).join(': ');
        }

        return undefined;
      })
      .filter(Boolean);

    if (messages.length) return messages.join('; ');
  }

  return rawBody.slice(0, 500) || 'Unknown Flutterwave API error';
}

function getSafeErrorDetails(
  result: Record<string, unknown>,
  httpStatus: number,
  rawBody: string
): FlutterwaveErrorDetails {
  const data = isRecord(result.data) ? result.data : {};
  const error = isRecord(result.error) ? result.error : {};

  const responseData: Record<string, unknown> = {};

  // Preserve diagnostic fields only. Do not return or persist arbitrary
  // provider response objects that could contain sensitive information.
  const safeKeys = [
    'status',
    'code',
    'message',
    'processor_response',
    'processorResponse',
    'provider_message',
    'providerMessage',
    'decline_reason',
    'declineReason',
    'failure_reason',
    'failureReason',
    'next_action',
    'redirect_url',
  ];

  for (const key of safeKeys) {
    if (result[key] !== undefined) {
      responseData[key] = result[key];
    }

    if (data[key] !== undefined) {
      responseData[key] = data[key];
    }

    if (error[key] !== undefined) {
      responseData[`error_${key}`] = error[key];
    }
  }

  if (Array.isArray(result.validation_errors)) {
    responseData.validation_errors = result.validation_errors;
  }

  return {
    httpStatus,
    message: getProviderMessage(result, rawBody),
    code:
      firstString(result, ['code', 'error_code']) ||
      firstString(data, ['code', 'error_code']) ||
      firstString(error, ['code', 'error_code']),
    processorResponse:
      firstString(result, ['processor_response', 'processorResponse']) ||
      firstString(data, ['processor_response', 'processorResponse']),
    providerStatus:
      firstString(data, ['status']) ||
      firstString(result, ['status']),
    validationErrors: Array.isArray(result.validation_errors)
      ? result.validation_errors
      : undefined,
    responseData,
  };
}

export async function getFlutterwaveAccessToken(): Promise<string> {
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

  let result: unknown;

  try {
    result = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    result = {};
  }

  if (!response.ok) {
    const parsed = isRecord(result) ? result : {};

    console.error('Flutterwave token request failed:', {
      httpStatus: response.status,
      message: getProviderMessage(parsed, rawBody),
    });

    throw new Error(
      `Flutterwave authentication failed (${response.status}): ${
        getProviderMessage(parsed, rawBody)
      }`
    );
  }

  if (!isRecord(result)) {
    throw new Error('Flutterwave returned an invalid token response.');
  }

  const accessToken = result.access_token;
  const expiresIn = Number(result.expires_in || 3600);

  if (
    typeof accessToken !== 'string' ||
    !accessToken.trim()
  ) {
    throw new Error(
      'Flutterwave authentication succeeded but no valid access token was returned.'
    );
  }

  cachedToken = accessToken;
  tokenExpiresAt =
    Date.now() + Math.max(expiresIn - 60, 60) * 1000;

  return accessToken;
}

export async function flutterwaveRequest<T = unknown>(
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

  let result: unknown;

  try {
    result = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    result = { message: rawBody.slice(0, 500) };
  }

  const parsed = isRecord(result) ? result : {};

  if (!response.ok) {
    const details = getSafeErrorDetails(
      parsed,
      response.status,
      rawBody
    );

    console.error('Flutterwave API request failed:', {
      endpoint,
      httpStatus: response.status,
      providerMessage: details.message,
      providerCode: details.code,
      processorResponse: details.processorResponse,
    });

    throw new FlutterwaveApiError(details);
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
