export default function GlobalLoading() {
  return (
    <div className="mx-auto max-w-[1440px] space-y-4 px-4 py-6 lg:px-6" aria-busy="true">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          <div className="h-[320px] animate-pulse rounded-[20px] border border-border-soft bg-card" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="h-[116px] animate-pulse rounded-[20px] border border-border-soft bg-card" />
            <div className="h-[116px] animate-pulse rounded-[20px] border border-border-soft bg-card" />
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="h-[240px] animate-pulse rounded-[20px] border border-border-soft bg-card" />
            <div className="h-[240px] animate-pulse rounded-[20px] border border-border-soft bg-card" />
            <div className="h-[240px] animate-pulse rounded-[20px] border border-border-soft bg-card" />
          </div>
        </div>
        <div className="space-y-4 xl:col-span-4">
          <div className="h-[340px] animate-pulse rounded-[20px] border border-border-soft bg-card" />
          <div className="h-[340px] animate-pulse rounded-[20px] border border-border-soft bg-card" />
        </div>
      </div>
    </div>
  );
}
