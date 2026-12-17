import { Suspense } from 'react';
import { NewLoanPage } from '@/components/loans/new-loan-page';
import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';

export default function NuevoPrestamoPage() {
  return (
    <Suspense fallback={<PagePanelSkeleton variant="form" tone="client" label="Cargando formulario de préstamo" />}>
      <NewLoanPage />
    </Suspense>
  );
}
