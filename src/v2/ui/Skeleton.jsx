export default function Skeleton({ height = 96, className = '' }) {
  return <div className={`v2-skel ${className}`} style={{ height }} aria-hidden="true" />;
}
