/** Headline number tile. tone: 'good' | 'bad' | 'neutral'; size: 'lg' | 'sm'. */
export default function Kpi({ label, value, hint, tone = 'neutral', size = 'lg' }) {
  return (
    <div className={`v2-glass v2-kpi v2-kpi--${size}`} data-tone={tone}>
      <span className="v2-kpi__label">{label}</span>
      <span className="v2-kpi__value num">{value}</span>
      {hint ? <span className="v2-kpi__hint">{hint}</span> : null}
    </div>
  );
}
