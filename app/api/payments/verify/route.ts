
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
  customer_id?: string;
  refunded?: boolean;
  settled?: boolean;
  created_datetime?: string;
};

type FlutterwaveChargeResponse = {
  status: string;
  message?: string;
  data: FlutterwaveCharge;
};

type FlutterwaveChargeListResponse = {
  status: string;
  message?: string;
  data: FlutterwaveCharge[];
  meta?: {
    page_info?: {
      total?: number;
      current_page?: number;
      total_pages?: number;
    };
  };
};

type PaymentOrder = {
  id: string;
  user_id: string;
  reference: string;
  provider: string;
  provider_charge_id: string | null;
  amount: number | string;
  currency: string;
  status: string;
  paid_at: string | null;
  fulfilled_at: string | null;
  metadata: Record<string, unknown> | null;
  provider_response: Record<string, any> | null;
};

function errorResponse(message: string, status = 400) {
  return NextResponse.json(
    { success: false, verified: false, message },
    { status }
  );
}

function amountsMatch(expected: number, received: number): boolean {
  if (!Number.isFinite(expected) || !Number.isFinite(received)) {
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

function pendingResponse(
  order: PaymentOrder,
  message = 'Your transfer has not been confirmed yet. Please check again shortly.'
) {
  return NextResponse.json({
    success: false,
    verified: false,
    message,
    payment: {
      reference: order.reference,
      amount: order.amount,
      currency: order.currency,
      status: 'pending',
    },
  });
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
      return errorResponse('Please sign in to continue.', 401);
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
    const { data: orderData, error: orderError } =
      await supabaseAdmin
        .from('payment_orders')
        .select(
          `
            id,
            user_id,
            reference,
            provider,
            provider_charge_id,
            amount,
            currency,
            status,
            paid_at,
            fulfilled_at,
            metadata,
            provider_response
          `
        )
        .eq('reference', reference)
        .eq('user_id', user.id)
        .eq('provider', 'flutterwave')
        .maybeSingle();

    if (orderError) {
      console.error('Payment order lookup failed:', orderError);

      return errorResponse(
        'Unable to retrieve your payment order.',
        500
      );
    }

    if (!orderData) {
      return errorResponse('Payment order not found.', 404);
    }

    const order = orderData as PaymentOrder;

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

    // Do not reactivate terminal unsuccessful orders.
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

    let chargeId = order.provider_charge_id;
    let listedCharge: FlutterwaveCharge | null = null;
    let expectedCustomerId: string | null = null;

    // 5. Handle bank transfers that do not have a charge ID yet.
    //
    // Flutterwave creates a virtual account before the incoming
    // transfer becomes a charge. Therefore, provider_charge_id
    // being null at initialization is expected for this flow.
    if (!chargeId) {
      const metadata = order.metadata ?? {};
      const providerResponse = order.provider_response ?? {};

      const isBankTransfer =
        metadata.payment_method === 'bank_transfer' ||
        providerResponse.payment_flow === 'virtual_account';

      if (!isBankTransfer) {
        return errorResponse(
          'The payment provider has not returned a charge ID yet. Please try again shortly.',
          409
        );
      }

      const virtualAccountId =
        providerResponse.virtual_account?.data?.id;

      expectedCustomerId =
        typeof providerResponse.customer_id === 'string'
          ? providerResponse.customer_id
          : typeof providerResponse.virtual_account?.data?.customer_id ===
              'string'
            ? providerResponse.virtual_account.data.customer_id
            : null;

      const virtualAccountReference =
        providerResponse.virtual_account?.data?.reference;

      const transferReference =
        providerResponse.bank_transfer?.reference;

      // Do not query or verify against an unrelated virtual account.
      if (
        typeof virtualAccountId !== 'string' ||
        !virtualAccountId.startsWith('van_') ||
        virtualAccountReference !== order.reference ||
        transferReference !== order.reference
      ) {
        console.error('Invalid saved virtual account details:', {
          reference: order.reference,
          virtualAccountId,
          virtualAccountReference,
          transferReference,
        });

        return errorResponse(
          'The saved bank transfer details could not be validated. Please contact support.',
          409
        );
      }

      if (!expectedCustomerId) {
        console.error('Missing Flutterwave customer ID:', {
          reference: order.reference,
        });

        return errorResponse(
          'The saved bank transfer customer details could not be validated. Please contact support.',
          409
        );
      }

      // 6. Ask Flutterwave for charges belonging to this exact
      // virtual account and payment reference.
      const params = new URLSearchParams({
        virtual_account_id: virtualAccountId,
        reference: order.reference,
        page: '1',
        size: '20',
      });

      const traceId = crypto.randomUUID();

      const chargeListResponse =
        await flutterwaveRequest<FlutterwaveChargeListResponse>(
          `/charges?${params.toString()}`,
          {
            method: 'GET',
            headers: {
              'X-Trace-Id': traceId,
            },
          }
        );

      if (
        !chargeListResponse ||
        chargeListResponse.status !== 'success' ||
        !Array.isArray(chargeListResponse.data)
      ) {
        console.error('Invalid Flutterwave charge list response:', {
          reference: order.reference,
          virtualAccountId,
          responseStatus: chargeListResponse?.status,
          responseMessage: chargeListResponse?.message,
        });

        return errorResponse(
          'Unable to check your bank transfer with Flutterwave right now. Please try again shortly.',
          502
        );
      }

      // Match the exact Monietar reference. Never fulfil using
      // another charge from the same virtual account.
      listedCharge =
        chargeListResponse.data.find(
          (item) =>
            item &&
            item.reference === order.reference &&
            typeof item.id === 'string' &&
            item.id.length > 0
        ) ?? null;

      // No matching incoming transfer yet. Leave the order pending.
      if (!listedCharge) {
        return pendingResponse(order);
      }

      chargeId = listedCharge.id;
    }

    // 7. Retrieve the individual charge directly from Flutterwave.
    const traceId = crypto.randomUUID();

    const chargeResponse =
      await flutterwaveRequest<FlutterwaveChargeResponse>(
        `/charges/${encodeURIComponent(chargeId)}`,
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
        providerChargeId: chargeId,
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

    // 8. Verify charge identity and financial details.
    const identityMatches =
      String(charge.id) === String(chargeId) &&
      charge.reference === order.reference;

    const financialDetailsMatch =
      amountsMatch(
        Number(order.amount),
        Number(charge.amount)
      ) &&
      charge.currency?.toUpperCase() ===
        order.currency?.toUpperCase();

    // For virtual-account transfers, verify the Flutterwave
    // customer ID against the customer saved at initialization.
    const customerMatches =
      !expectedCustomerId ||
      charge.customer_id === expectedCustomerId;

    // The list result and retrieved charge must also agree.
    const listedChargeMatches =
      !listedCharge ||
      (
        listedCharge.id === charge.id &&
        listedCharge.reference === charge.reference &&
        amountsMatch(
          Number(listedCharge.amount),
          Number(charge.amount)
        ) &&
        listedCharge.currency?.toUpperCase() ===
          charge.currency?.toUpperCase()
      );

    if (
      !identityMatches ||
      !financialDetailsMatch ||
      !customerMatches ||
      !listedChargeMatches
    ) {
      console.error('Payment verification mismatch:', {
        reference: order.reference,
        expectedChargeId: chargeId,
        receivedChargeId: charge.id,
        expectedAmount: order.amount,
        receivedAmount: charge.amount,
        expectedCurrency: order.currency,
        receivedCurrency: charge.currency,
        expectedCustomerId,
        receivedCustomerId: charge.customer_id,
        receivedReference: charge.reference,
        listedChargeMatches,
      });

      return errorResponse(
        'Payment details could not be verified. Please contact support.',
        409
      );
    }

    // 9. A refunded charge must never grant access.
    if (charge.refunded) {
      const { error: refundUpdateError } =
        await supabaseAdmin
          .from('payment_orders')
          .update({
            status: 'refunded',
            provider_charge_id: charge.id,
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
          reference: order.reference,
          status: 'refunded',
        },
      });
    }

    // 10. Map Flutterwave V4 statuses to our payment statuses.
    const statusMap: Record<ChargeStatus, string> = {
      succeeded: 'succeeded',
      pending: 'pending',
      failed: 'failed',
      voided: 'cancelled',
    };

    const newStatus = statusMap[chargeStatus];

    const updatePayload: Record<string, unknown> = {
      status: newStatus,
      provider_charge_id: charge.id,
      provider_response: charge,
    };

    if (chargeStatus === 'succeeded') {
      updatePayload.paid_at = new Date().toISOString();
    }

    // 11. Update only the user's still-pending order.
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

    // 12. Handle concurrent verification requests.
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

    // 13. Handle charges that have not succeeded.
    if (chargeStatus !== 'succeeded') {
      return NextResponse.json({
        success: false,
        verified: false,
        message:
          chargeStatus === 'pending'
            ? 'Your transfer has been received but is still processing.'
            : chargeStatus === 'failed'
              ? 'Your payment was unsuccessful.'
              : 'This payment was cancelled.',
        payment: updatedOrder,
      });
    }

    // 14. Fulfil only the successfully verified payment.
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
        verified: false,
        message:
          'Unable to verify payment at this time. Please try again.',
      },
      { status: 500 }
    );
  }
}
