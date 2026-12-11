
import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';

import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import {
  flutterwaveRequest,
  FlutterwaveApiError,
} from '@/lib/payments/flutterwave';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type AuthorizationPayload =
  | {
      type: 'pin';
      pin: {
        nonce: string;
        encrypted_pin: string;
      };
    }
  | {
      type: 'otp';
      otp: {
        code: string;
      };
    };

type FlutterwaveChargeResponse = {
  status?: string;
  message?: string;
  data?: {
    id?: string | number;
    reference?: string;
    status?: string;
    next_action?: Record<string, unknown> | null;
    redirect_url?: unknown;
    processor_response?: string;
    processorResponse?: string;
    decline_reason?: string;
    declineReason?: string;
    failure_reason?: string;
    failureReason?: string;
    code?: string;
    [key: string]: unknown;
  };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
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

function validateAuthorization(
  value: unknown
): AuthorizationPayload | null {
  if (!isRecord(value)) return null;

  if (value.type === 'pin') {
    if (!isRecord(value.pin)) return null;

    const nonce = value.pin.nonce;
    const encryptedPin = value.pin.encrypted_pin;

    if (
      typeof nonce !== 'string' ||
      !/^[a-zA-Z0-9]{12}$/.test(nonce) ||
      typeof encryptedPin !== 'string' ||
      encryptedPin.trim().length === 0 ||
      encryptedPin.length > 2048
    ) {
      return null;
    }

    return {
      type: 'pin',
      pin: {
        nonce,
        encrypted_pin: encryptedPin,
      },
    };
  }

  if (value.type === 'otp') {
    if (!isRecord(value.otp)) return null;

    const code = value.otp.code;

    if (
      typeof code !== 'string' ||
      !/^\d{4,8}$/.test(code)
    ) {
      return null;
    }

    return {
      type: 'otp',
      otp: { code },
    };
  }

  return null;
}

function getRedirectUrl(
  charge: NonNullable<FlutterwaveChargeResponse['data']>
): string | null {
  const nextAction = charge.next_action;

  if (isRecord(nextAction)) {
    const redirect = nextAction.redirect_url;

    if (typeof redirect === 'string') {
      return redirect;
    }

    if (isRecord(redirect) && typeof redirect.url === 'string') {
      return redirect.url;
    }
  }

  return typeof charge.redirect_url === 'string'
    ? charge.redirect_url
    : null;
}

function getChargeDiagnostics(
  response: FlutterwaveChargeResponse
) {
  const charge = isRecord(response.data) ? response.data : {};

  const processorResponse = firstString(charge, [
    'processor_response',
    'processorResponse',
  ]);

  const failureReason = firstString(charge, [
    'decline_reason',
    'declineReason',
    'failure_reason',
    'failureReason',
  ]);

  const code = firstString(charge, [
    'code',
    'error_code',
  ]);

  return {
    processorResponse: processorResponse ?? null,
    failureReason: failureReason ?? null,
    code: code ?? null,
    providerMessage:
      firstString(charge, ['message']) ||
      response.message ||
      null,
  };
}

function getSafeProviderError(error: unknown) {
  if (error instanceof FlutterwaveApiError) {
    return {
      message: error.details.message,
      httpStatus: error.details.httpStatus,
      code: error.details.code ?? null,
      processorResponse:
        error.details.processorResponse ?? null,
      providerStatus:
        error.details.providerStatus ?? null,
      validationErrors:
        error.details.validationErrors ?? null,
      responseData: error.details.responseData,
    };
  }

  return {
    message:
      error instanceof Error
        ? error.message
        : 'Unknown Flutterwave authorization error.',
    httpStatus: null,
    code: null,
    processorResponse: null,
    providerStatus: null,
    validationErrors: null,
    responseData: {},
  };
}

async function saveAuthorizationDiagnostics(
  paymentOrder: {
    id: string;
    user_id: string;
    provider_response: unknown;
  },
  diagnostics: Record<string, unknown>,
  authorizationType: 'pin' | 'otp'
) {
  const previousProviderResponse = isRecord(
    paymentOrder.provider_response
  )
    ? paymentOrder.provider_response
    : {};

  const updatedProviderResponse = {
    ...previousProviderResponse,
    latest_authorization_response: diagnostics,
    last_authorization_type: authorizationType,
    last_authorization_at: new Date().toISOString(),
  };

  const { error } = await supabaseAdmin
    .from('payment_orders')
    .update({
      provider_response: updatedProviderResponse,
    })
    .eq('id', paymentOrder.id)
    .eq('user_id', paymentOrder.user_id)
    .eq('status', 'pending');

  if (error) {
    console.error('Failed to save authorization diagnostics:', {
      message: error.message,
    });
  }
}

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate the current user.
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        {
          success: false,
          message: 'Your session has expired. Please sign in again.',
        },
        { status: 401 }
      );
    }

    // 2. Validate the request body.
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid request body.',
        },
        { status: 400 }
      );
    }

    if (!isRecord(body)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid authorization request.',
        },
        { status: 400 }
      );
    }

    const reference = body.reference;

    if (
      typeof reference !== 'string' ||
      !/^[a-zA-Z0-9-]{6,42}$/.test(reference)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'A valid payment reference is required.',
        },
        { status: 400 }
      );
    }

    const authorization = validateAuthorization(body.authorization);

    if (!authorization) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid PIN or OTP authorization details.',
        },
        { status: 400 }
      );
    }

    // 3. Retrieve the payment order and verify ownership.
    const { data: paymentOrder, error: orderError } =
      await supabaseAdmin
        .from('payment_orders')
        .select(
          'id, reference, user_id, provider, provider_charge_id, provider_response, status, expires_at'
        )
        .eq('reference', reference)
        .eq('user_id', user.id)
        .maybeSingle();

    if (orderError) {
      console.error('Payment authorization lookup failed:', {
        reference,
        message: orderError.message,
      });

      return NextResponse.json(
        {
          success: false,
          message: 'Unable to retrieve this payment. Please try again.',
        },
        { status: 500 }
      );
    }

    if (!paymentOrder) {
      return NextResponse.json(
        {
          success: false,
          message: 'Payment not found.',
        },
        { status: 404 }
      );
    }

    if (paymentOrder.provider !== 'flutterwave') {
      return NextResponse.json(
        {
          success: false,
          message: 'This payment does not use Flutterwave.',
        },
        { status: 400 }
      );
    }

    if (!paymentOrder.provider_charge_id) {
      return NextResponse.json(
        {
          success: false,
          message: 'The Flutterwave charge could not be found for this payment.',
        },
        { status: 409 }
      );
    }

    // 4. Check expiry and current payment status.
    if (
      paymentOrder.expires_at &&
      new Date(paymentOrder.expires_at).getTime() <= Date.now()
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'This payment session has expired. Please start a new payment.',
          failureReason: 'Payment session expired.',
        },
        { status: 410 }
      );
    }

    const currentStatus = String(
      paymentOrder.status || ''
    ).toLowerCase();

    if (currentStatus !== 'pending') {
      return NextResponse.json(
        {
          success: false,
          message:
            currentStatus === 'succeeded'
              ? 'This payment has already been completed.'
              : 'This payment can no longer be authorized. Please start a new payment.',
          paymentStatus: currentStatus,
        },
        { status: 409 }
      );
    }

    // 5. Submit the authorization to Flutterwave.
    // The provider/card issuer validates the PIN or OTP.
    // Never log or persist the submitted authorization payload.
    let flutterwaveResponse: FlutterwaveChargeResponse;

    try {
      flutterwaveResponse =
        await flutterwaveRequest<FlutterwaveChargeResponse>(
          `/charges/${encodeURIComponent(
            paymentOrder.provider_charge_id
          )}`,
          {
            method: 'PUT',
            headers: {
              'X-Trace-Id': randomUUID(),
            },
            body: JSON.stringify({
              authorization,
            }),
          },
          `${reference}-authorization-${randomUUID()}`
        );
    } catch (providerError) {
      const providerDetails = getSafeProviderError(providerError);

      const failureMessage =
        providerDetails.message ||
        'Flutterwave could not authorize this payment.';

      await saveAuthorizationDiagnostics(
        paymentOrder,
        {
          http_status: providerDetails.httpStatus,
          message: failureMessage,
          code: providerDetails.code,
          processor_response: providerDetails.processorResponse,
          provider_status: providerDetails.providerStatus,
          validation_errors: providerDetails.validationErrors,
          response_data: providerDetails.responseData,
          authorization_type: authorization.type,
          recorded_at: new Date().toISOString(),
        },
        authorization.type
      );

      // Do not mark the order failed here. A rejected PIN/OTP attempt
      // does not necessarily mean the underlying charge is terminal.
      return NextResponse.json({
        success: false,
        message: failureMessage,
        failureReason: failureMessage,
        code: providerDetails.code,
        processorResponse: providerDetails.processorResponse,
        providerStatus: providerDetails.providerStatus,
        providerHttpStatus: providerDetails.httpStatus,
        validationErrors: providerDetails.validationErrors,
        payment: {
          reference: paymentOrder.reference,
          status: 'pending',
          providerStatus:
            providerDetails.providerStatus || 'authorization_failed',
          failureReason: failureMessage,
          processorResponse: providerDetails.processorResponse,
          code: providerDetails.code,
        },
      });
    }

    const charge = flutterwaveResponse?.data;

    if (!charge || typeof charge !== 'object') {
      console.error('Flutterwave authorization returned an invalid response:', {
        reference,
        chargeId: paymentOrder.provider_charge_id,
      });

      return NextResponse.json(
        {
          success: false,
          message:
            'Flutterwave returned an unexpected payment response. Please check your payment status before retrying.',
        },
        { status: 502 }
      );
    }

    // 6. Extract useful provider diagnostics.
    const diagnostics = getChargeDiagnostics(flutterwaveResponse);

    const nextAction = charge.next_action ?? null;
    const redirectUrl = getRedirectUrl(charge);

    const providerStatus = String(
      charge.status || flutterwaveResponse.status || 'pending'
    ).toLowerCase();

    const providerFailed = [
      'failed',
      'declined',
      'cancelled',
      'canceled',
      'rejected',
      'error',
    ].includes(providerStatus);

    const providerMessage =
      diagnostics.failureReason ||
      diagnostics.processorResponse ||
      diagnostics.providerMessage ||
      (providerFailed
        ? 'The card issuer declined this payment.'
        : 'Payment authorization submitted.');

    const safeDiagnostics = {
      status: charge.status ?? null,
      next_action: nextAction,
      redirect_url: redirectUrl,
      message: diagnostics.providerMessage,
      processor_response: diagnostics.processorResponse,
      failure_reason: diagnostics.failureReason,
      code: diagnostics.code,
    };

    await saveAuthorizationDiagnostics(
      paymentOrder,
      safeDiagnostics,
      authorization.type
    );

    // 7. Re-read the order status.
    // Only the webhook/verified fulfilment process can complete payment.
    const { data: latestOrder, error: latestOrderError } =
      await supabaseAdmin
        .from('payment_orders')
        .select('status')
        .eq('id', paymentOrder.id)
        .eq('user_id', user.id)
        .maybeSingle();

    if (latestOrderError) {
      console.error('Unable to retrieve latest payment status:', {
        reference,
        message: latestOrderError.message,
      });

      return NextResponse.json(
        {
          success: false,
          message:
            'Authorization was submitted, but we could not retrieve the latest payment status. Please check your payment status.',
          failureReason: providerFailed ? providerMessage : null,
        },
        { status: 500 }
      );
    }

    const finalStatus = String(
      latestOrder?.status || paymentOrder.status
    ).toLowerCase();

    return NextResponse.json({
      success: !providerFailed,
      message: providerMessage,
      failureReason: providerFailed
        ? providerMessage
        : diagnostics.failureReason,
      processorResponse: diagnostics.processorResponse,
      code: diagnostics.code,
      payment: {
        id: charge.id || paymentOrder.provider_charge_id,
        reference: charge.reference || paymentOrder.reference,

        // Database status remains authoritative.
        status: finalStatus,

        // Flutterwave status is reported separately.
        providerStatus: charge.status || 'pending',

        nextAction,
        next_action: nextAction,
        redirectUrl,
        redirect_url: redirectUrl,
        providerChargeId: paymentOrder.provider_charge_id,

        processorResponse: diagnostics.processorResponse,
        failureReason: diagnostics.failureReason,
        code: diagnostics.code,
      },
    });
  } catch (error) {
    // Never log request bodies, PINs, OTPs, or authorization payloads.
    console.error('Payment authorization error:', {
      message:
        error instanceof Error
          ? error.message
          : 'Unknown authorization error',
    });

    return NextResponse.json(
      {
        success: false,
        message:
          'Unable to authorize this payment. Please try again or check your payment status.',
      },
      { status: 500 }
    );
  }
}
