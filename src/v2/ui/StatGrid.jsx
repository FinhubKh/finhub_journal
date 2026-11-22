/** Two-column label/value grid. items: [{ label, value, hint?, tone? }] */
export default function StatGrid({ items }) {
  return (
    <dl className="v2-statgrid">
      {items.map(({ label, value, hint, tone = 'neutral' }) => (
        <div key={label} className="v2-stat" data-tone={tone}>
          <dt className="v2-stat__label">{label}</dt>
          <dd className="v2-stat__value num">{value}</dd>
          {hint ? <dd className="v2-stat__hint">{hint}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
