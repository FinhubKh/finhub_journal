const ITEMS = [
  { tone: 'win', label: 'Profit' },
  { tone: 'loss', label: 'Loss' },
  { tone: 'be', label: 'Break-even' },
  { tone: 'none', label: 'No trades' },
];

export default function Legend({ showManual }) {
  return (
    <div className="cal-legend">
      {ITEMS.map((item) => (
        <span key={item.tone} className="cal-legend__item">
          <span className="cal-legend__dot" data-tone={item.tone} aria-hidden="true" />
          {item.label}
        </span>
      ))}
      <span className="cal-legend__item">
        <span className="cal-legend__dot" data-weekend aria-hidden="true" />
        Weekend
      </span>
      {showManual ? (
        <span className="cal-legend__item">
          <span className="cal-m" aria-hidden="true">M</span>
          Manual PnL
        </span>
      ) : null}
    </div>
  );
}
