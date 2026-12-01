export function DirectorySkeleton({ cards = 6 }: { cards?: number }) {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-8 animate-pulse">
      <div className="space-y-3 border-b border-[#E5E4DF] pb-6">
        <div className="h-4 w-32 bg-[#E5E4DF] rounded" />
        <div className="h-9 w-72 bg-[#E5E4DF] rounded" />
        <div className="h-4 w-96 max-w-full bg-[#E5E4DF]/70 rounded" />
      </div>

      <div className="h-12 bg-white border border-[#E5E4DF] rounded-[6px]" />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {Array.from({ length: cards }).map((_, i) => (
          <div
            key={i}
            className="bg-white border border-[#E5E4DF] rounded-[6px] p-5 space-y-4 h-72"
          >
            <div className="h-32 -mx-5 -mt-5 bg-[#E5E4DF]/60 rounded-t-[6px]" />
            <div className="flex gap-2">
              <div className="h-5 w-16 bg-[#E5E4DF] rounded" />
              <div className="h-5 w-12 bg-[#E5E4DF]/70 rounded" />
            </div>
            <div className="h-5 w-4/5 bg-[#E5E4DF] rounded" />
            <div className="h-4 w-full bg-[#E5E4DF]/60 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8 animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E4DF] pb-6">
        <div className="space-y-2.5">
          <div className="h-4 w-36 bg-[#E5E4DF] rounded" />
          <div className="h-8 w-64 bg-[#E5E4DF] rounded" />
          <div className="h-3.5 w-80 max-w-full bg-[#E5E4DF]/70 rounded" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-28 bg-[#E5E4DF] rounded-[4px]" />
          <div className="h-9 w-32 bg-[#E5E4DF] rounded-[4px]" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-3"
          >
            <div className="h-3 w-24 bg-[#E5E4DF] rounded" />
            <div className="h-8 w-16 bg-[#E5E4DF] rounded" />
            <div className="h-3 w-32 bg-[#E5E4DF]/70 rounded" />
          </div>
        ))}
      </div>

      <div className="bg-white border border-[#E5E4DF] rounded-[6px] h-72" />
    </div>
  );
}

export function DetailPageSkeleton() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8 animate-pulse">
      <div className="h-4 w-32 bg-[#E5E4DF] rounded" />
      <div className="h-56 bg-[#E5E4DF]/70 rounded-[8px]" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        <div className="md:col-span-2 space-y-4">
          <div className="h-8 w-3/4 bg-[#E5E4DF] rounded" />
          <div className="h-4 w-full bg-[#E5E4DF]/70 rounded" />
          <div className="h-4 w-5/6 bg-[#E5E4DF]/70 rounded" />
          <div className="h-36 bg-white border border-[#E5E4DF] rounded-[6px]" />
        </div>
        <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 h-64 space-y-4">
          <div className="h-6 w-24 bg-[#E5E4DF] rounded" />
          <div className="h-4 w-full bg-[#E5E4DF]/70 rounded" />
          <div className="h-11 w-full bg-[#E5E4DF] rounded-[4px]" />
        </div>
      </div>
    </div>
  );
}
