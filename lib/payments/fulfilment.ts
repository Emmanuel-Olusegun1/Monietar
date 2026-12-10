
import 'server-only';

import { supabaseAdmin } from '@/lib/supabase/admin';

type FulfilmentResult = {
  success: boolean;
  alreadyFulfilled?: boolean;
  paymentOrderId?: string;
  productType?: string;
  entitlement?: string;
};

export async function fulfilPaymentOrder(
  paymentOrderId: string
): Promise<FulfilmentResult> {
  const { data, error } = await supabaseAdmin.rpc(
    'fulfill_payment_order',
    {
      p_payment_order_id: paymentOrderId,
    }
  );

  if (error) {
    console.error('Payment fulfilment failed:', {
      paymentOrderId,
      message: error.message,
    });

    throw new Error('Payment was verified, but fulfilment failed.');
  }

  if (!data?.success) {
    throw new Error('Payment fulfilment did not complete.');
  }

  return data as FulfilmentResult;
}
