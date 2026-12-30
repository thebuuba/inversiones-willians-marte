import { Suspense } from 'react';
import { InvestorPayInterestPage } from '@/components/investors/investor-pay-interest-page';
import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  return (
    <Suspense
      fallback={
        <PagePanelSkeleton
          variant="form"
          tone="investor"
          label="Cargando pago de intereses"
        />
      }
    >
      <InvestorPayInterestPage investorId={id} />
    </Suspense>
  );
}
