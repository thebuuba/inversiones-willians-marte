import { Suspense } from 'react';
import { RegisterInvestorPaymentPage } from '@/components/investors/register-investor-payment-page';
import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';

export default function Page() {
  return (
    <Suspense
      fallback={
        <PagePanelSkeleton variant="form" tone="investor" label="Cargando pago a inversionista" />
      }
    >
      <RegisterInvestorPaymentPage />
    </Suspense>
  );
}
