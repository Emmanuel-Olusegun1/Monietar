import { Suspense } from 'react';
import PaymentResultContent from './PaymentResultContent';

export default function PaymentResultPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <p className="text-sm text-gray-500">
            Loading payment status...
          </p>
        </div>
      }
    >
      <PaymentResultContent />
    </Suspense>
  );
}