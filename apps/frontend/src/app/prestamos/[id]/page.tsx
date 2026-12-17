import { Suspense } from 'react';
import { LoanDetailPage } from '@/components/loans/loan-detail-page';
import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<PagePanelSkeleton variant="detail" tone="client" label="Cargando préstamo" />}>
      <LoanDetailPage loanId={id} />
    </Suspense>
  );
}
