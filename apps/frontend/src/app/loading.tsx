'use client';

import { usePathname } from 'next/navigation';
import { PagePanelSkeleton, resolveRouteSkeleton } from '@/components/ui/polymet-skeleton';

export default function GlobalLoading() {
  const pathname = usePathname();
  const routeSkeleton = resolveRouteSkeleton(pathname);

  return (
    <PagePanelSkeleton
      variant={routeSkeleton.variant}
      tone={routeSkeleton.tone}
      label={routeSkeleton.label}
    />
  );
}
