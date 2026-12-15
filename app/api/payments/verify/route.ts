
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { flutterwaveRequest } from '@/lib/payments/flutterwave';
import { fulfilPaymentOrder } from '@/lib/payments/fulfilment';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ChargeStatus = 'succeeded' | 'pending' | 'failed' | 'voided';

type FlutterwaveCharge = {
  id: string;
  amount: number;
  currency: string;
  reference: string;
  status: ChargeStatus;
  refunded?: boolean;
  settled?: boolean;
  created_datetime?: string;
};

type FlutterwaveChargeResponse = {
  status: string;
  message?: string;
  data: FlutterwaveCharge;
};

function errorResponse(message: string, status = 400) {
  return NextResponse.json(
    { success: false, message },
    { status }
  );
}

function amountsMatch(
  expected: number,
  received: number
): boolean {
  if (
    !Number.isFinite(expected) ||
    !Number.isFinite(received)
  ) {
    return false;
  }

  return Math.abs(expected - received) < 0.000001;
}

function isChargeStatus(value: unknown): value is ChargeStatus {
  return (
    value === 'succeeded' ||
    value === 'pending' ||
    value === 'failed' ||
    value === 'voided'
  );
}

async function fulfilVerifiedPayment(
  orderId: string,
  reference: string
) {
  try {
    const result = await fulfilPaymentOrder(orderId);

    return {
      success: true,
      result,
    };
  } catch (error) {
    console.error('Verified payment fulfilment failed:', {
      orderId,
      reference,
      error:
        error instanceof Error
          ? error.message
          : 'Unknown fulfilment error',
    });

    return {
      success: false,
      result: null,
    };
  }
}

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate the user.
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return errorResponse(
        'Please sign in to continue.',
        401
      );
    }

    // 2. Read and validate the payment reference.
    const body = await request.json();

    const reference =
      typeof body?.reference === 'string'
        ? body.reference.trim()
        : '';

    if (
      !reference ||
      reference.length < 6 ||
      reference.length > 42 ||
      !/^[a-zA-Z0-9-]+$/.test(reference)
    ) {
      return errorResponse('Invalid payment reference.');
    }

    // 3. Find the payment order belonging to this user.
    const { data: order, error: orderError } =
      await supabaseAdmin
        .from('payment_orders')
        .select(
          'id, user_id, reference, provider, provider_charge_id, amount, currency, status, paid_at, fulfilled_at'
        )
        .eq('reference', reference)
        .eq('user_id', user.id)
        .eq('provider', 'flutterwave')
        .maybeSingle();

    if (orderError) {
      console.error(
        'Payment order lookup failed:',
        orderError
      );

      return errorResponse(
        'Unable to retrieve your payment order.',
        500
      );
    }

    if (!order) {
      return errorResponse(
        'Payment order not found.',
        404
      );
    }

    // 4. If already successful, retry fulfilment if necessary.
    // The database fulfilment function is idempotent.
    if (order.status === 'succeeded') {
      const fulfilment = await fulfilVerifiedPayment(
        order.id,
        order.reference
      );

      return NextResponse.json({
        success: true,
        verified: true,
        message: fulfilment.success
          ? 'This payment has already been verified.'
          : 'Payment is verified. Product activation is being retried.',
        payment: {
          reference: order.reference,
          amount: order.amount,
          currency: order.currency,
          status: 'succeeded',
          paidAt: order.paid_at,
        },
        fulfilment: fulfilment.success
          ? {
              status: 'completed',
              data: fulfilment.result,
            }
          : {
              status: 'pending',
            },
      });
    }

    // Do not attempt to reactivate terminal unsuccessful orders.
    if (
      order.status === 'failed' ||
      order.status === 'cancelled' ||
      order.status === 'refunded'
    ) {
      return NextResponse.json({
        success: false,
        verified: false,
        message:
          order.status === 'refunded'
            ? 'This payment has been refunded.'
            : order.status === 'failed'
              ? 'This payment was unsuccessful.'
              : 'This payment was cancelled.',
        payment: {
          reference: order.reference,
          amount: order.amount,
          currency: order.currency,
          status: order.status,
        },
      });
    }

    if (!order.provider_charge_id) {
      return errorResponse(
        'The payment provider has not returned a charge ID yet. Please try again shortly.',
        409
      );
    }

    // 5. Retrieve the charge directly from Flutterwave V4.
    // IMPORTANT: flutterwaveRequest returns the full API response,
    // so the actual charge is inside response.data.
    const traceId = crypto.randomUUID();

    const chargeResponse =
      await flutterwaveRequest<FlutterwaveChargeResponse>(
        `/charges/${encodeURIComponent(order.provider_charge_id)}`,
        {
          method: 'GET',
          headers: {
            'X-Trace-Id': traceId,
          },
        }
      );

    const charge = chargeResponse?.data;

    if (
      !chargeResponse ||
      chargeResponse.status !== 'success' ||
      !charge ||
      !charge.id ||
      !charge.reference ||
      !isChargeStatus(charge.status)
    ) {
      console.error('Invalid Flutterwave charge response:', {
        reference: order.reference,
        providerChargeId: order.provider_charge_id,
        responseStatus: chargeResponse?.status,
        responseMessage: chargeResponse?.message,
        hasChargeData: Boolean(charge),
      });

      return errorResponse(
        'Flutterwave returned an incomplete or invalid payment response.',
        502
      );
    }

    const chargeStatus: ChargeStatus = charge.status;

    // 6. Verify charge identity and financial details.
    const identityMatches =
      String(charge.id) === String(order.provider_charge_id) &&
      charge.reference === order.reference;

    const financialDetailsMatch =
      amountsMatch(
        Number(order.amount),
        Number(charge.amount)
      ) &&
      charge.currency?.toUpperCase() ===
        order.currency?.toUpperCase();

    if (!identityMatches || !financialDetailsMatch) {
      console.error('Payment verification mismatch:', {
        reference: order.reference,
        expectedChargeId: order.provider_charge_id,
        receivedChargeId: charge.id,
        expectedAmount: order.amount,
        receivedAmount: charge.amount,
        expectedCurrency: order.currency,
        receivedCurrency: charge.currency,
        receivedReference: charge.reference,
      });

      return errorResponse(
        'Payment details could not be verified. Please contact support.',
        409
      );
    }

    // 7. A refunded charge must never grant access.
    if (charge.refunded) {
      const { error: refundUpdateError } =
        await supabaseAdmin
          .from('payment_orders')
          .update({
            status: 'refunded',
            provider_response: charge,
          })
          .eq('id', order.id)
          .eq('user_id', user.id)
          .eq('status', 'pending');

      if (refundUpdateError) {
        console.error(
          'Unable to record refunded charge:',
          refundUpdateError
        );
      }

      return NextResponse.json({
        success: false,
        verified: false,
        message: 'This payment has been refunded.',
        payment: {
          reference,
          status: 'refunded',
        },
      });
    }

    // 8. Map Flutterwave V4 statuses to our payment statuses.
    const statusMap: Record<ChargeStatus, string> = {
      succeeded: 'succeeded',
      pending: 'pending',
      failed: 'failed',
      voided: 'cancelled',
    };

    const newStatus = statusMap[chargeStatus];

    const updatePayload: Record<string, unknown> = {
      status: newStatus,
      provider_response: charge,
    };

    if (chargeStatus === 'succeeded') {
      updatePayload.paid_at = new Date().toISOString();
    }

    // 9. Update only the user's still-pending order.
    const { data: updatedOrder, error: updateError } =
      await supabaseAdmin
        .from('payment_orders')
        .update(updatePayload)
        .eq('id', order.id)
        .eq('user_id', user.id)
        .eq('status', 'pending')
        .select(
          'id, reference, amount, currency, status, paid_at'
        )
        .maybeSingle();

    if (updateError) {
      console.error(
        'Payment status update failed:',
        updateError
      );

      return errorResponse(
        'Payment was verified, but we could not update its record. Please retry.',
        500
      );
    }

    // 10. Handle concurrent verification requests.
    if (!updatedOrder) {
      const { data: latestOrder, error: latestError } =
        await supabaseAdmin
          .from('payment_orders')
          .select(
            'id, reference, amount, currency, status, paid_at'
          )
          .eq('id', order.id)
          .eq('user_id', user.id)
          .maybeSingle();

      if (latestError) {
        console.error(
          'Latest payment lookup failed:',
          latestError
        );

        return errorResponse(
          'Unable to confirm the latest payment status. Please retry.',
          500
        );
      }

      if (latestOrder?.status === 'succeeded') {
        const fulfilment = await fulfilVerifiedPayment(
          latestOrder.id,
          latestOrder.reference
        );

        return NextResponse.json({
          success: true,
          verified: true,
          message: fulfilment.success
            ? 'Payment successfully verified.'
            : 'Payment successfully verified. Product activation is being retried.',
          payment: latestOrder,
          fulfilment: fulfilment.success
            ? {
                status: 'completed',
                data: fulfilment.result,
              }
            : {
                status: 'pending',
              },
        });
      }

      return errorResponse(
        'Payment status changed while verification was in progress. Please retry.',
        409
      );
    }

    // 11. Return the appropriate response for non-successful charges.
    if (chargeStatus !== 'succeeded') {
      return NextResponse.json({
        success: false,
        verified: false,
        message:
          chargeStatus === 'pending'
            ? 'Your payment is still processing.'
            : chargeStatus === 'failed'
              ? 'Your payment was unsuccessful.'
              : 'This payment was cancelled.',
        payment: updatedOrder,
      });
    }

    // 12. Fulfil the successfully verified payment.
    const fulfilment = await fulfilVerifiedPayment(
      updatedOrder.id,
      updatedOrder.reference
    );

    return NextResponse.json({
      success: true,
      verified: true,
      message: fulfilment.success
        ? 'Payment successfully verified and your purchase has been activated.'
        : 'Payment successfully verified. Your purchase activation is being retried.',
      payment: updatedOrder,
      fulfilment: fulfilment.success
        ? {
            status: 'completed',
            data: fulfilment.result,
          }
        : {
            status: 'pending',
          },
    });
  } catch (error) {
    console.error('Payment verification error:', error);

    return NextResponse.json(
      {
        success: false,
        message:
          'Unable to verify payment at this time. Please try again.',
      },
      { status: 500 }
    );
  }
}
