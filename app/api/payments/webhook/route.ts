
import { NextRequest, NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'crypto';

import { supabaseAdmin } from '@/lib/supabase/admin';
import {
  flutterwaveRequest,
  getFlutterwaveWebhookSecret,
} from '@/lib/payments/flutterwave';
import { fulfilPaymentOrder } from '@/lib/payments/fulfilment';

export const runtime = 'nodejs';

type WebhookPayload = {
  id?: string | number;
  type?: string;
  event?: string;
  data?: {
    id?: string | number;
    reference?: string;
    status?: string;
    amount?: number;
    currency?: string;
  };
};

type Charge = {
  id?: string | number;
  reference?: string;
  status?: string;
  amount?: number;
  currency?: string;
};

function isValidSignature(
  rawBody: string,
  signature: string | null,
  secret: string
): boolean {
  if (!signature) return false;

  const expected = createHmac('sha256', secret)
    .update(rawBody)
    .digest('base64');

  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(signature);

  return (
    expectedBuffer.length === receivedBuffer.length &&
    timingSafeEqual(expectedBuffer, receivedBuffer)
  );
}

export async function POST(request: NextRequest) {
  let eventId: string | null = null;
  let paymentOrderId: string | null = null;

  try {
    const rawBody = await request.text();
    const signature = request.headers.get('flutterwave-signature');

    const secret = getFlutterwaveWebhookSecret();

    if (!isValidSignature(rawBody, signature, secret)) {
      return NextResponse.json(
        { error: 'Invalid webhook signature.' },
        { status: 401 }
      );
    }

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
      return NextResponse.json(
        { received: true, ignored: true },
        { status: 200 }
      );
    }

    eventId = String(
      payload.id || `${eventType}:${chargeId}:${payload.data?.status || 'unknown'}`
    );

    // Verify the charge directly with Flutterwave.
    const providerResponse = await flutterwaveRequest<Charge>(
      `/charges/${encodeURIComponent(String(chargeId))}`,
      {
        method: 'GET',
        traceId: `monietar-webhook-${String(chargeId)}`,
      }
    );

    const charge = providerResponse.data;

    if (!charge?.id || !charge.reference) {
      throw new Error('Flutterwave returned an incomplete charge.');
    }

    const { data: order, error: orderError } =
      await supabaseAdmin
        .from('payment_orders')
        .select(
          'id, user_id, reference, amount, currency, status, provider_charge_id'
        )
        .eq('reference', charge.reference)
        .eq('provider', 'flutterwave')
        .maybeSingle();

    if (orderError) throw orderError;

    if (!order) {
      // A valid Flutterwave event may belong to another transaction.
      return NextResponse.json(
        { received: true, ignored: true },
        { status: 200 }
      );
    }

    paymentOrderId = order.id;

    if (
      String(order.provider_charge_id) !== String(charge.id) ||
      Number(order.amount) !== Number(charge.amount) ||
      order.currency !== charge.currency
    ) {
      throw new Error('Webhook charge does not match the payment order.');
    }

    // Record the event. A duplicate that was already processed is harmless.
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

    if (insertError?.code === '23505') {
      const { data: existingEvent, error: existingError } =
        await supabaseAdmin
          .from('payment_events')
          .select('processed')
          .eq('provider_event_id', eventId)
          .maybeSingle();

      if (existingError) throw existingError;

      if (existingEvent?.processed) {
        return NextResponse.json({
          received: true,
          duplicate: true,
        });
      }
    }

    const providerStatus = String(charge.status || '').toLowerCase();

    if (providerStatus === 'succeeded') {
      const { error: updateError } = await supabaseAdmin
        .from('payment_orders')
        .update({
          status: 'succeeded',
          paid_at: new Date().toISOString(),
          provider_response: providerResponse,
        })
        .eq('id', order.id)
        .eq('status', 'pending');

      if (updateError) throw updateError;

      // The database function protects against duplicate fulfilment.
      await fulfilPaymentOrder(order.id);
    } else if (providerStatus === 'failed') {
      const { error: updateError } = await supabaseAdmin
        .from('payment_orders')
        .update({
          status: 'failed',
          provider_response: providerResponse,
        })
        .eq('id', order.id)
        .eq('status', 'pending');

      if (updateError) throw updateError;
    }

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

    if (eventId) {
      await supabaseAdmin
        .from('payment_events')
        .update({
          processing_error: message,
          processed: false,
        })
        .eq('provider_event_id', eventId);
    }

    return NextResponse.json(
      { error: 'Webhook processing failed.' },
      { status: 500 }
    );
  }
}
