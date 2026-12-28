export default function DashboardLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full min-h-[60vh] flex flex-col gap-5 py-4 animate-in fade-in duration-150"
    >
      {/* Thanh tiêu đề + vòng tròn tải nhanh */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className="w-6 h-6 rounded-full border-2 border-stone-200 dark:border-slate-700 animate-spin shrink-0"
            style={{ borderTopColor: 'var(--h2-theme-primary, #9a3412)' }}
            aria-hidden="true"
          />
          <div className="space-y-1.5">
            <div className="h-4 w-44 rounded-md bg-stone-200/80 dark:bg-slate-800 animate-pulse" />
            <div className="h-3 w-28 rounded-md bg-stone-200/60 dark:bg-slate-800/70 animate-pulse" />
          </div>
        </div>
        <div className="h-9 w-28 rounded-lg bg-stone-200/70 dark:bg-slate-800 animate-pulse hidden sm:block" />
      </div>

      {/* Khung thẻ thống kê skeleton */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-24 rounded-xl bg-white dark:bg-slate-900 border border-stone-200/70 dark:border-slate-800 p-4 flex flex-col justify-between"
          >
            <div className="h-3 w-20 rounded bg-stone-200/70 dark:bg-slate-800 animate-pulse" />
            <div className="h-6 w-28 rounded bg-stone-200/90 dark:bg-slate-700/80 animate-pulse" />
          </div>
        ))}
      </div>

      {/* Khung nội dung chính skeleton */}
      <div className="flex-1 rounded-xl bg-white dark:bg-slate-900 border border-stone-200/70 dark:border-slate-800 p-4 sm:p-6 space-y-3">
        <div className="h-4 w-1/3 rounded bg-stone-200/80 dark:bg-slate-800 animate-pulse" />
        <div className="h-10 w-full rounded-lg bg-stone-100 dark:bg-slate-800/60 animate-pulse" />
        <div className="h-10 w-full rounded-lg bg-stone-100 dark:bg-slate-800/60 animate-pulse" />
        <div className="h-10 w-5/6 rounded-lg bg-stone-100 dark:bg-slate-800/60 animate-pulse" />
      </div>

      <span className="sr-only">Đang tải nội dung chức năng…</span>
    </div>
  );
}
