import { LuTrash2 } from 'react-icons/lu';
import { backtestRowView } from '../../../lib/backtestView';
import { fmtPnlStrict } from '../../../lib/format';
import Badge from '../../ui/Badge';
import { IconButton } from '../../ui/IconButton';
import Table from '../../ui/Table';

/** rows: strategies ranked by net PnL (useBacktests().ranked). */
export default function RankingTable({ rows, onOpen, onDelete }) {
  return (
    <section className="v2-glass bt-rank">
      <Table label="Strategy ranking" minWidth={880}>
        <thead>
          <tr>
            <th>Rank</th>
            <th>Strategy</th>
            <th>Symbol &amp; range</th>
            <th className="is-num">Win rate</th>
            <th className="is-num">Profit factor</th>
            <th className="is-num">Trades</th>
            <th className="is-num">Net profit</th>
            <th className="is-num" aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const v = backtestRowView(row);
            const open = () => onOpen(v.id);
            return (
              <tr
                key={v.id}
                data-clickable="true"
                tabIndex={0}
                onClick={open}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    open();
                  }
                }}
              >
                <td className="bt-rank__n">#{i + 1}</td>
                <td className="bt-strong">{v.name}</td>
                <td>
                  {v.hasUpload ? (
                    <span className="bt-rank__sym">
                      <Badge>{v.symbol}</Badge>
                      <span className="v2-dim">{v.range}</span>
                    </span>
                  ) : (
                    <Badge tone="warn">Awaiting report</Badge>
                  )}
                </td>
                <td className="is-num">
                  {v.hasUpload ? (
                    <>
                      <span className="bt-tone" data-tone={v.winRateTone}>{v.winRate}%</span>
                      <span className="bt-rank__sub">{v.record}</span>
                    </>
                  ) : '—'}
                </td>
                <td className="is-num">
                  <span className="bt-tone" data-tone={v.hasUpload ? v.pfTone : 'neutral'}>{v.hasUpload ? v.pf : '—'}</span>
                </td>
                <td className="is-num">{v.hasUpload ? v.trades : '—'}</td>
                <td className="is-num">
                  <span className="bt-tone" data-tone={v.hasUpload ? v.pnlTone : 'neutral'}>
                    {v.hasUpload ? fmtPnlStrict(v.pnl, v.currency, { group: true }) : '—'}
                  </span>
                </td>
                <td className="is-num">
                  <IconButton
                    className="bt-danger"
                    label={`Delete ${v.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(row);
                    }}
                  >
                    <LuTrash2 aria-hidden="true" />
                  </IconButton>
                </td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </section>
  );
}
