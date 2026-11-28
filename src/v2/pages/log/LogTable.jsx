import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import Table from '../../ui/Table';

const COLUMNS = [
  { label: 'Date' },
  { label: 'Symbol' },
  { label: 'Side' },
  { label: 'Lot', num: true },
  { label: 'Open', num: true },
  { label: 'Close', num: true },
  { label: 'Opened' },
  { label: 'Closed' },
  { label: 'Account' },
  { label: 'Result' },
  { label: 'R', num: true },
  { label: 'PnL', num: true },
  { label: 'Session' },
  { label: 'Notes' },
  { label: 'Actions', num: true, hidden: true },
];

/** items: [{ trade, view }] where view = tradeRowView(trade). */
export default function LogTable({ items, onOpen, onDelete }) {
  return (
    <Table label="Trade history" minWidth={1280}>
      <thead>
        <tr>
          {COLUMNS.map((c) => (
            <th key={c.label} className={c.num ? 'is-num' : undefined} aria-label={c.hidden ? c.label : undefined}>
              {c.hidden ? null : c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {items.map(({ trade, view }) => {
          const open = view.clickable ? () => onOpen(trade) : undefined;
          return (
            <tr
              key={view.id}
              className="lg-row"
              data-result={trade.result}
              data-cash={view.isCashflow ? 'true' : undefined}
              data-clickable={view.clickable ? 'true' : undefined}
              tabIndex={view.clickable ? 0 : undefined}
              onClick={open}
              onKeyDown={open ? (e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  open();
                }
              } : undefined}
            >
              <td className="lg-strong">{view.date}</td>
              <td className="lg-strong">{view.symbol}</td>
              <td className="lg-side">{view.side}</td>
              <td className="is-num">{view.lot}</td>
              <td className="is-num">{view.open}</td>
              <td className="is-num">{view.close}</td>
              <td>{view.openedAt}</td>
              <td>{view.closedAt}</td>
              <td><span className="lg-clip">{view.account}</span></td>
              <td><Badge tone={view.resultTone}>{view.resultLabel}</Badge></td>
              <td className="is-num lg-tone" data-tone={view.rTone}>{view.r}</td>
              <td className="is-num lg-tone" data-tone={view.pnlTone}>{view.pnl}</td>
              <td>{view.session}</td>
              <td><span className="lg-notes" title={view.notes}>{view.notes}</span></td>
              <td className="is-num">
                {view.deletable ? (
                  <Button
                    variant="danger"
                    className="lg-del"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(view.id);
                    }}
                  >
                    Delete
                  </Button>
                ) : null}
              </td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
