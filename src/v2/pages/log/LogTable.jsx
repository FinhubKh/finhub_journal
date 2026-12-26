import { LuTrash2 } from 'react-icons/lu';
import Badge from '../../ui/Badge';
import { IconButton } from '../../ui/IconButton';
import Table from '../../ui/Table';

const COLUMNS = [
  { key: 'when', label: 'When' },
  { key: 'symbol', label: 'Symbol' },
  { key: 'order', label: 'Order' },
  { key: 'lot', label: 'Lot', num: true },
  { key: 'prices', label: 'Prices', num: true },
  { key: 'account', label: 'Account' },
  { key: 'result', label: 'Result' },
  { key: 'r', label: 'R', num: true },
  { key: 'pnl', label: 'PnL', num: true },
  { key: 'session', label: 'Session' },
  { key: 'notes', label: 'Notes' },
  { key: 'actions', label: 'Actions', num: true, hidden: true },
];

/** items: [{ trade, view }] where view = tradeRowView(trade). */
export default function LogTable({ items, onOpen, onDelete }) {
  return (
    <Table label="Trade history">
      <thead>
        <tr>
          {COLUMNS.map((c) => (
            <th
              key={c.key}
              className={c.num ? 'is-num' : undefined}
              data-col={c.key}
              aria-label={c.hidden ? c.label : undefined}
            >
              {c.hidden ? null : c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {items.map(({ trade, view }) => {
          const open = view.clickable ? () => onOpen(trade) : undefined;
          const sideTone = view.side === 'BUY' ? 'good' : view.side === 'SELL' ? 'bad' : 'neutral';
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
              <td data-col="when">
                <div className="lg-stack">
                  <span className="lg-strong">
                    <span className="lg-date-full">{view.date}</span>
                    <span className="lg-date-short">{view.dateCompact}</span>
                  </span>
                  <span className="lg-meta">{view.isCashflow ? 'Cashflow' : view.closedAt}</span>
                </div>
              </td>
              <td data-col="symbol">
                <span className="lg-strong lg-symbol">{view.symbol}</span>
              </td>
              <td data-col="order">
                {view.isCashflow ? (
                  <span className="lg-meta">Transfer</span>
                ) : (
                  <span className="lg-side" data-tone={sideTone}>{view.side}</span>
                )}
              </td>
              <td className="is-num" data-col="lot">{view.lot}</td>
              <td className="is-num" data-col="prices">
                {view.isCashflow ? '—' : (
                  <div className="lg-stack lg-stack--end">
                    <span className="lg-prices">
                      <span>{view.open}</span>
                      <span className="lg-prices__arrow" aria-hidden="true">→</span>
                      <span>{view.close}</span>
                    </span>
                  </div>
                )}
              </td>
              <td data-col="account"><span className="lg-clip">{view.account}</span></td>
              <td data-col="result">
                <Badge tone={view.resultTone}>
                  <span className="lg-res-full">{view.resultLabel}</span>
                  <span className="lg-res-short">{view.resultShort}</span>
                </Badge>
              </td>
              <td className="is-num lg-tone" data-col="r" data-tone={view.rTone}>{view.r}</td>
              <td className="is-num lg-pnl lg-tone" data-col="pnl" data-tone={view.pnlTone} title={view.pnl}>{view.pnl}</td>
              <td data-col="session"><span className="lg-session">{view.session}</span></td>
              <td data-col="notes"><span className="lg-notes" title={view.notes === '—' ? undefined : view.notes}>{view.notes}</span></td>
              <td className="is-num lg-actions" data-col="actions">
                {view.deletable && onDelete ? (
                  <IconButton
                    className="lg-del"
                    label="Delete trade"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(view.id);
                    }}
                  >
                    <LuTrash2 aria-hidden="true" />
                  </IconButton>
                ) : null}
              </td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
