import Skeleton from '../../ui/Skeleton';

export default function OverviewSkeleton() {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading your overview…</span>
      <div className="ov-kpis">
        <Skeleton />
        <Skeleton />
        <Skeleton />
        <Skeleton />
        <Skeleton />
        <Skeleton />
      </div>
      <div className="ov-row" style={{ marginTop: 12 }}>
        <Skeleton height={340} />
        <Skeleton height={340} />
      </div>
    </div>
  );
}
