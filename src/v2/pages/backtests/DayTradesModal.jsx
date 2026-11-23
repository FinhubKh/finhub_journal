import { fmtLot, fmtPnlStrict } from '../../../lib/format';
import { countLabel, resultTone } from '../../../lib/tradeLogView';
import Badge from '../../ui/Badge';
import Modal from '../../ui/Modal';
import Table from '../../ui/Table';

function dateLabel(date) {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

/** trades: already filtered to the day and sorted (tradesForDay). */
export default function DayTradesModal({ open, date, pnl = 0, trades, denomination, onClose }) {
  return (
    <Modal open={open} onClose={onClose} title="Trading log" size="lg">
      {open ? (
        <>
          <p className="bt-day__sum">
            {dateLabel(date)}
            {' · '}
            {countLabel(trades.length, 'trade')}
            {' · '}
            <span className="bt-tone" data-tone={pnl >= 0 ? 'good' : 'bad'}>{fmtPnlStrict(pnl, denomination)}</span>
          </p>
          {trades.length === 0 ? (
            <p className="v2-empty">No trade details for this day. Re-upload the MT5 report to store the trading log.</p>
          ) : (
            <Table label="Trades" minWidth={640}>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Symbol</th>
                  <th>Side</th>
                  <th className="is-num">Lot</th>
                  <th>Result</th>
                  <th className="is-num">PnL</th>
                  <th>Session</th>
                </tr>
              </thead>
              <tbody>
                {trades.map((t, i) => (
                  <tr key={`${t.deal || i}-${t.time || i}`}>
                    <td>{t.time || '—'}</td>
                    <td>{t.symbol || '—'}</td>
                    <td className="bt-cap">{t.direction || '—'}</td>
                    <td className="is-num">{fmtLot(t.volume)}</td>
                    <td><Badge tone={resultTone(t.result)}>{t.result}</Badge></td>
                    <td className="is-num">
                      <span className="bt-tone" data-tone={Number(t.pnl_usd) >= 0 ? 'good' : 'bad'}>
                        {fmtPnlStrict(t.pnl_usd, denomination)}
                      </span>
                    </td>
                    <td className="bt-cap">{t.session || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </>
      ) : null}
    </Modal>
  );
}
