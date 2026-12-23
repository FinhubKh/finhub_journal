import { fmtLot, fmtPnlStrict, fmtTradeR } from '../../../lib/format';
import { resultTone } from '../../../lib/tradeLogView';
import Badge from '../../ui/Badge';
import Table from '../../ui/Table';

const PLACEHOLDER_ROWS = [0, 1, 2, 3];

/**
 * Trades table for the share page. `placeholder` renders 4 fake, data-free rows
 * (for the blurred guest teaser) instead of `trades`.
 */
export default function ShareTradesTable({ label = 'Trades', trades = [], denomination, avgLoss = 0, showLot = true, showSession = true, placeholder = false }) {
  return (
    <Table label={label} minWidth={640}>
      <thead>
        <tr>
          <th>Date</th>
          <th>Symbol</th>
          <th>Side</th>
          {showLot ? <th className="is-num">Lot</th> : null}
          <th>Result</th>
          <th className="is-num">R</th>
          <th className="is-num">PnL</th>
          {showSession ? <th>Session</th> : null}
        </tr>
      </thead>
      <tbody>
        {placeholder
          ? PLACEHOLDER_ROWS.map((i) => (
            <tr key={`ph-${i}`}>
              <td>2026-01-0{i + 1}</td>
              <td>••••</td>
              <td className="sh-cap">long</td>
              {showLot ? <td className="is-num">—</td> : null}
              <td><Badge tone="good">win</Badge></td>
              <td className="is-num">—</td>
              <td className="is-num">••••</td>
              {showSession ? <td className="sh-cap">london</td> : null}
            </tr>
          ))
          : trades.map((t) => (
            <tr key={t.id}>
              <td>{t.date}</td>
              <td>{t.symbol || '—'}</td>
              <td className="sh-cap">{t.direction || '—'}</td>
              {showLot ? <td className="is-num">{fmtLot(t.lot_size)}</td> : null}
              <td><Badge tone={resultTone(t.result)}>{t.result}</Badge></td>
              <td className="is-num">{fmtTradeR(t, avgLoss)}</td>
              <td className="is-num">
                <span className="sh-tone" data-tone={Number(t.pnl_usd) >= 0 ? 'good' : 'bad'}>{fmtPnlStrict(t.pnl_usd, denomination, { group: true })}</span>
              </td>
              {showSession ? <td className="sh-cap">{t.session || '—'}</td> : null}
            </tr>
          ))}
      </tbody>
    </Table>
  );
}
