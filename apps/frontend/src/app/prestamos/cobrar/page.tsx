import { Suspense } from 'react';
import { RegisterLoanPaymentPage } from '@/components/loans/register-loan-payment-page';
import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';

export default function Page() {
  return (
    <Suspense
      fallback={
        <PagePanelSkeleton variant="form" tone="collection" label="Cargando pantalla de cobros" />
      }
    >
      <RegisterLoanPaymentPage />
    </Suspense>
  );
}
