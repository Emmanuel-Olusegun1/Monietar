
import { NextRequest, NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'crypto';

import { supabaseAdmin } from '@/lib/supabase/admin';
import {
  flutterwaveRequest,
  getFlutterwaveWebhookSecret,
} from '@/lib/payments/flutterwave';
import { fulfilPaymentOrder } from '@/lib/payments/fulfilment';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type WebhookPayload = {
  id?: string | number;
  type?: string;
  event?: string;
  data?: {
    id?: string | number;
    reference?: string;
    status?: string;
    amount?: number | string;
    currency?: string;
  };
};

type FlutterwaveChargeResponse = {
  status?: string;
  message?: string;
  data?: {
    id?: string | number;
    reference?: string;
    status?: string;
    amount?: number | string;
    currency?: string;
    [key: string]: unknown;
  };
};

type Charge = NonNullable<FlutterwaveChargeResponse['data']>;

function isValidSignature(
  rawBody: string,
  signature: string | null,
  secret: string
): boolean {
  if (!signature || !secret) return false;

  const expected = createHmac('sha256', secret)
    .update(rawBody)
    .digest('base64');

  const expectedBuffer = Buffer.from(expected, 'utf8');
  const receivedBuffer = Buffer.from(signature, 'utf8');

  return (
    expectedBuffer.length === receivedBuffer.length &&
    timingSafeEqual(expectedBuffer, receivedBuffer)
  );
}

export async function POST(request: NextRequest) {
  let eventId: string | null = null;
  let paymentOrderId: string | null = null;

  try {
    // 1. Verify the webhook signature.
    const rawBody = await request.text();
    const signature = request.headers.get('flutterwave-signature');
    const secret = getFlutterwaveWebhookSecret();

    if (!isValidSignature(rawBody, signature, secret)) {
      return NextResponse.json(
        { error: 'Invalid webhook signature.' },
        { status: 401 }
      );
    }

    // 2. Parse the webhook payload.
    let payload: WebhookPayload;

    try {
      payload = JSON.parse(rawBody) as WebhookPayload;
    } catch {
      return NextResponse.json(
        { error: 'Invalid webhook payload.' },
        { status: 400 }
      );
    }

    const eventType = payload.type || payload.event || 'unknown';
    const chargeId = payload.data?.id;

    if (!chargeId) {
      return NextResponse.json({
        received: true,
        ignored: true,
      });
    }

    eventId = String(
      payload.id ||
        `${eventType}:${chargeId}:${payload.data?.status || 'unknown'}`
    );

    // 3. Verify the charge directly with Flutterwave.
    const chargeResponse =
      await flutterwaveRequest<FlutterwaveChargeResponse>(
        `/charges/${encodeURIComponent(String(chargeId))}`,
        {
          method: 'GET',
        }
      );

    const charge = chargeResponse?.data;

    if (!charge?.id || !charge.reference || !charge.status) {
      throw new Error('Flutterwave returned an incomplete charge.');
    }

    // 4. Find the corresponding payment order.
    const { data: order, error: orderError } = await supabaseAdmin
      .from('payment_orders')
      .select(
        'id, user_id, reference, amount, currency, status, provider_charge_id, provider_response'
      )
      .eq('reference', charge.reference)
      .eq('provider', 'flutterwave')
      .maybeSingle();

    if (orderError) throw orderError;

    if (!order) {
      return NextResponse.json({
        received: true,
        ignored: true,
      });
    }

    paymentOrderId = order.id;

    // 5. Verify the charge against the original order.
    if (
      String(order.provider_charge_id) !== String(charge.id) ||
      !Number.isFinite(Number(charge.amount)) ||
      Number(order.amount) !== Number(charge.amount) ||
      String(order.currency).toUpperCase() !==
        String(charge.currency).toUpperCase()
    ) {
      throw new Error(
        'Webhook charge does not match the payment order.'
      );
    }

    // Preserve authorization information already stored on the order.
    const previousResponse =
      order.provider_response &&
      typeof order.provider_response === 'object' &&
      !Array.isArray(order.provider_response)
        ? order.provider_response
        : {};

    const updatedProviderResponse = {
      ...previousResponse,
      verified_charge: charge,
    };

    // 6. Record the webhook event.
    const { error: insertError } = await supabaseAdmin
      .from('payment_events')
      .insert({
        provider_event_id: eventId,
        event_type: eventType,
        payment_order_id: order.id,
        payload,
        processed: false,
      });

    if (insertError && insertError.code !== '23505') {
      throw insertError;
    }

    // A duplicate event may still need processing if an earlier attempt failed.
    if (insertError?.code === '23505') {
      const { data: existingEvent, error: existingError } =
        await supabaseAdmin
          .from('payment_events')
          .select('processed')
          .eq('provider_event_id', eventId)
          .maybeSingle();

      if (existingError) throw existingError;

      if (!existingEvent) {
        throw new Error('Could not retrieve the existing webhook event.');
      }

      if (existingEvent.processed) {
        return NextResponse.json({
          received: true,
          duplicate: true,
        });
      }
    }

    // 7. Process the verified charge status.
    const providerStatus = String(charge.status).toLowerCase();

    if (providerStatus === 'succeeded') {
      // Only transition pending orders to succeeded.
      const { data: updatedOrder, error: updateError } =
        await supabaseAdmin
          .from('payment_orders')
          .update({
            status: 'succeeded',
            paid_at: new Date().toISOString(),
            provider_response: updatedProviderResponse,
          })
          .eq('id', order.id)
          .eq('status', 'pending')
          .select('status')
          .maybeSingle();

      if (updateError) throw updateError;

      // Check the actual status, including orders already updated
      // by an earlier webhook delivery.
      let currentStatus = updatedOrder?.status;

      if (!currentStatus) {
        const { data: currentOrder, error: currentOrderError } =
          await supabaseAdmin
            .from('payment_orders')
            .select('status')
            .eq('id', order.id)
            .maybeSingle();

        if (currentOrderError) throw currentOrderError;

        currentStatus = currentOrder?.status;
      }

      if (currentStatus !== 'succeeded') {
        throw new Error(
          `Cannot fulfil payment order with status: ${currentStatus || 'unknown'}.`
        );
      }

      // Safe to retry: the database function locks the order
      // and checks fulfilled_at before creating entitlements.
      await fulfilPaymentOrder(order.id);
    } else if (
      providerStatus === 'failed' ||
      providerStatus === 'voided'
    ) {
      // Never downgrade an order that has already succeeded.
      const { error: updateError } = await supabaseAdmin
        .from('payment_orders')
        .update({
          status: 'failed',
          provider_response: updatedProviderResponse,
        })
        .eq('id', order.id)
        .eq('status', 'pending');

      if (updateError) throw updateError;
    }

    // Other statuses remain unchanged and are acknowledged.
    // A later webhook can report the final charge status.

    // 8. Mark the event processed only after successful handling.
    const { error: eventUpdateError } = await supabaseAdmin
      .from('payment_events')
      .update({
        processed: true,
        processed_at: new Date().toISOString(),
        processing_error: null,
      })
      .eq('provider_event_id', eventId);

    if (eventUpdateError) throw eventUpdateError;

    return NextResponse.json({
      received: true,
      processed: true,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Webhook processing failed.';

    console.error('Flutterwave webhook error:', {
      eventId,
      paymentOrderId,
      message,
    });

    // Keep failed events retryable.
    if (eventId) {
      const { error: trackingError } = await supabaseAdmin
        .from('payment_events')
        .update({
          processing_error: message,
          processed: false,
        })
        .eq('provider_event_id', eventId);

      if (trackingError) {
        console.error('Could not update webhook event:', {
          eventId,
          message: trackingError.message,
        });
      }
    }

    return NextResponse.json(
      { error: 'Webhook processing failed.' },
      { status: 500 }
    );
  }
}
