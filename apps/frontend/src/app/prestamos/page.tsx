import { Suspense } from 'react';
import { LoansPage } from '@/components/loans/loans-page';
import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';

export default function PrestamosPage() {
  return (
    <Suspense fallback={<PagePanelSkeleton variant="directory" tone="client" label="Cargando préstamos" />}>
      <LoansPage />
    </Suspense>
  );
}
