
import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';

import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { flutterwaveRequest } from '@/lib/payments/flutterwave';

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
    // Use a literal select string so Supabase can infer the row type.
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
        },
        { status: 410 }
      );
    }

    const currentStatus = String(paymentOrder.status || '').toLowerCase();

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

    // 5. Submit authorization to Flutterwave.
    // Never log or persist the submitted PIN or OTP.
    const flutterwaveResponse =
      await flutterwaveRequest<FlutterwaveChargeResponse>(
        `/charges/${encodeURIComponent(paymentOrder.provider_charge_id)}`,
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

    // 6. Store only useful response fields.
    // Do not replace the original initialization response.
    const previousProviderResponse = isRecord(
      paymentOrder.provider_response
    )
      ? paymentOrder.provider_response
      : {};

    const updatedProviderResponse = {
      ...previousProviderResponse,
      latest_authorization_response: {
        status: charge.status ?? null,
        next_action: charge.next_action ?? null,
        redirect_url: charge.redirect_url ?? null,
        message: flutterwaveResponse.message ?? null,
      },
      last_authorization_type: authorization.type,
      last_authorization_at: new Date().toISOString(),
    };

    // Only update while the order is still pending.
    // This prevents a concurrent webhook from having its verified
    // payment response overwritten by this authorization request.
    const { data: updatedOrder, error: updateError } =
      await supabaseAdmin
        .from('payment_orders')
        .update({
          provider_response: updatedProviderResponse,
        })
        .eq('id', paymentOrder.id)
        .eq('user_id', user.id)
        .eq('status', 'pending')
        .select('status')
        .maybeSingle();

    if (updateError) {
      console.error('Failed to save authorization response:', {
        reference,
        message: updateError.message,
      });

      return NextResponse.json(
        {
          success: false,
          message:
            'Authorization was submitted, but we could not save its latest status. Please check your payment status before trying again.',
        },
        { status: 500 }
      );
    }

    // If no row was updated, the webhook or another request may
    // have changed the order while Flutterwave was processing.
    let finalStatus = updatedOrder?.status;

    if (!finalStatus) {
      const { data: latestOrder, error: latestOrderError } =
        await supabaseAdmin
          .from('payment_orders')
          .select('status')
          .eq('id', paymentOrder.id)
          .eq('user_id', user.id)
          .maybeSingle();

      if (latestOrderError) throw latestOrderError;

      finalStatus = latestOrder?.status;
    }

    if (!finalStatus) {
      throw new Error('Unable to retrieve the latest payment status.');
    }

    // 7. Return the charge state to the checkout page.
    const nextAction = charge.next_action ?? null;
    const redirectUrl = getRedirectUrl(charge);

    return NextResponse.json({
      success: true,
      message:
        flutterwaveResponse.message ||
        'Payment authorization submitted successfully.',
      payment: {
        id: charge.id || paymentOrder.provider_charge_id,
        reference: charge.reference || paymentOrder.reference,

        // Database status is authoritative.
        // Only the webhook can verify and record payment completion.
        status: finalStatus,

        // Flutterwave's charge status is exposed separately.
        providerStatus: charge.status || 'pending',

        nextAction,
        next_action: nextAction,
        redirectUrl,
        redirect_url: redirectUrl,
        providerChargeId: paymentOrder.provider_charge_id,
      },
    });
  } catch (error) {
    // Do not log request bodies, PINs, OTPs, or authorization payloads.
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
