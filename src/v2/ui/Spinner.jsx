export default function Spinner() {
  return (
    <div className="v2-spin-wrap">
      <span className="v2-spin" aria-hidden="true" />
      <span className="sr-only">Loading</span>
    </div>
  );
}
